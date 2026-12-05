use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use uuid::Uuid;

use crate::selector::{NAME_LABEL, Selector};

const MAX_SERIES: usize = 2000;

pub struct Window {
    pub from: i64,
    pub to: i64,
    pub step: i64,
}

impl Window {
    pub fn new(from: i64, to: i64, points: i64, min_step: i64) -> Self {
        let span = (to - from).max(1);
        let step = ((span + points - 1) / points.max(1)).max(min_step).max(1);
        Self { from, to, step }
    }

    fn bucket(&self, points: impl IntoIterator<Item = (i64, f64)>) -> Vec<(i64, f64)> {
        let mut buckets: Vec<(i64, f64, u32)> = Vec::new();
        for (ts, value) in points {
            let start = ts - (ts - self.from).rem_euclid(self.step);
            match buckets.last_mut() {
                Some((bucket, sum, n)) if *bucket == start => {
                    *sum += value;
                    *n += 1;
                }
                _ => buckets.push((start, value, 1)),
            }
        }
        buckets
            .into_iter()
            .map(|(ts, sum, n)| (ts, sum / f64::from(n)))
            .collect()
    }
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Aggregation {
    Sum,
    Avg,
    Min,
    Max,
}

pub struct Query {
    pub selector: Selector,
    pub rate: bool,
    pub aggregation: Option<(Aggregation, Vec<String>)>,
}

#[derive(Serialize)]
pub struct QueryResult {
    from: i64,
    to: i64,
    step: i64,
    series: Vec<Series>,
}

#[derive(Serialize)]
pub struct Series {
    labels: BTreeMap<String, String>,
    points: Vec<(i64, f64)>,
}

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("selector matches {0} series, more than the limit of {MAX_SERIES}")]
    TooManySeries(usize),
    #[error(transparent)]
    Database(#[from] sqlx::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
}

pub async fn run(
    pool: &SqlitePool,
    target_id: Uuid,
    query: &Query,
    window: &Window,
) -> Result<QueryResult, Error> {
    let candidates: Vec<(i64, String, String)> = match &query.selector.metric {
        Some(metric) => {
            sqlx::query_as(
                "SELECT id, metric, attributes FROM series WHERE target_id = ? AND metric = ?",
            )
            .bind(target_id.as_bytes().as_slice())
            .bind(metric)
            .fetch_all(pool)
            .await?
        }
        None => {
            sqlx::query_as("SELECT id, metric, attributes FROM series WHERE target_id = ?")
                .bind(target_id.as_bytes().as_slice())
                .fetch_all(pool)
                .await?
        }
    };

    let mut selected = HashMap::new();
    for (id, metric, attributes) in candidates {
        let mut labels: BTreeMap<String, String> = serde_json::from_str(&attributes)?;
        labels.insert(NAME_LABEL.to_owned(), metric);
        if query.selector.matches(&labels) {
            selected.insert(id, labels);
        }
    }
    if selected.len() > MAX_SERIES {
        return Err(Error::TooManySeries(selected.len()));
    }

    let ids = serde_json::to_string(&selected.keys().collect::<Vec<_>>())?;
    let rows: Vec<(i64, i64, f64)> = sqlx::query_as(
        "SELECT series_id, ts, value FROM samples
         WHERE series_id IN (SELECT value FROM json_each(?)) AND ts BETWEEN ? AND ?
         ORDER BY series_id, ts",
    )
    .bind(ids)
    .bind(window.from)
    .bind(window.to)
    .fetch_all(pool)
    .await?;

    let mut raw: HashMap<i64, Vec<(i64, f64)>> = HashMap::new();
    for (id, ts, value) in rows {
        raw.entry(id).or_default().push((ts, value));
    }

    let mut series: Vec<Series> = raw
        .into_iter()
        .filter_map(|(id, points)| {
            let points = if query.rate { rate(&points) } else { points };
            let points = window.bucket(points);
            let labels = selected.remove(&id)?;
            (!points.is_empty()).then_some(Series { labels, points })
        })
        .collect();

    if let Some((aggregation, by)) = &query.aggregation {
        series = aggregate(series, *aggregation, by);
    }

    series.sort_by(|a, b| a.labels.cmp(&b.labels));

    Ok(QueryResult {
        from: window.from,
        to: window.to,
        step: window.step,
        series,
    })
}

/// Per-second rate between consecutive samples of a counter. Intervals in which
/// the counter decreased (a reset) produce no point.
fn rate(points: &[(i64, f64)]) -> Vec<(i64, f64)> {
    points
        .windows(2)
        .filter_map(|pair| {
            let [(t0, v0), (t1, v1)] = pair else {
                return None;
            };
            (t1 > t0 && v1 >= v0).then(|| (*t1, (v1 - v0) / (t1 - t0) as f64))
        })
        .collect()
}

fn aggregate(series: Vec<Series>, aggregation: Aggregation, by: &[String]) -> Vec<Series> {
    let mut groups: BTreeMap<BTreeMap<String, String>, BTreeMap<i64, Vec<f64>>> = BTreeMap::new();
    for s in series {
        let key = by
            .iter()
            .filter_map(|label| {
                s.labels
                    .get(label)
                    .map(|value| (label.clone(), value.clone()))
            })
            .collect();
        let group = groups.entry(key).or_default();
        for (ts, value) in s.points {
            group.entry(ts).or_default().push(value);
        }
    }

    groups
        .into_iter()
        .map(|(labels, buckets)| Series {
            labels,
            points: buckets
                .into_iter()
                .map(|(ts, values)| {
                    let value = match aggregation {
                        Aggregation::Sum => values.iter().sum(),
                        Aggregation::Avg => values.iter().sum::<f64>() / values.len() as f64,
                        Aggregation::Min => values.iter().copied().fold(f64::INFINITY, f64::min),
                        Aggregation::Max => {
                            values.iter().copied().fold(f64::NEG_INFINITY, f64::max)
                        }
                    };
                    (ts, value)
                })
                .collect(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn step_is_at_least_the_scrape_interval() {
        assert_eq!(Window::new(0, 3600, 300, 15).step, 15);
        assert_eq!(Window::new(0, 86_400, 300, 15).step, 288);
    }

    #[test]
    fn buckets_average_values_aligned_to_from() {
        let window = Window::new(100, 200, 10, 10);
        let points = window.bucket([(100, 1.0), (105, 3.0), (112, 5.0), (131, 7.0)]);
        assert_eq!(points, vec![(100, 2.0), (110, 5.0), (130, 7.0)]);
    }

    #[test]
    fn rate_skips_counter_resets() {
        let points = rate(&[(0, 0.0), (10, 100.0), (20, 50.0), (30, 150.0)]);
        assert_eq!(points, vec![(10, 10.0), (30, 10.0)]);
    }

    #[test]
    fn aggregates_by_labels() {
        let series = |mode: &str, cpu: &str, value| Series {
            labels: [("mode", mode), ("cpu", cpu)]
                .into_iter()
                .map(|(k, v)| (k.to_owned(), v.to_owned()))
                .collect(),
            points: vec![(0, value)],
        };
        let result = aggregate(
            vec![
                series("idle", "0", 1.0),
                series("idle", "1", 2.0),
                series("user", "0", 4.0),
            ],
            Aggregation::Sum,
            &["mode".to_owned()],
        );
        let summary: Vec<_> = result
            .iter()
            .map(|s| (s.labels["mode"].as_str(), s.points[0].1))
            .collect();
        assert_eq!(summary, vec![("idle", 3.0), ("user", 4.0)]);
    }
}
