use serde::Serialize;
use sqlx::SqlitePool;
use uuid::Uuid;

#[derive(Serialize)]
pub struct Chart {
    from: i64,
    to: i64,
    step: i64,
    max: Option<f64>,
    points: Vec<(i64, f64)>,
}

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

    fn chart(&self, max: Option<f64>, points: Vec<(i64, f64)>) -> Chart {
        Chart {
            from: self.from,
            to: self.to,
            step: self.step,
            max,
            points,
        }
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

/// CPU utilization in percent, from the share of non-idle time across all CPUs
/// between consecutive scrapes.
pub async fn cpu(pool: &SqlitePool, target_id: Uuid, window: &Window) -> anyhow::Result<Chart> {
    let rows: Vec<(i64, f64, f64)> = sqlx::query_as(
        "WITH s AS (
           SELECT id, json_extract(attributes, '$.mode') = 'idle' AS idle
           FROM series
           WHERE target_id = ? AND metric = 'node_cpu_seconds_total'
         )
         SELECT sa.ts, SUM(CASE WHEN s.idle THEN sa.value ELSE 0 END), SUM(sa.value)
         FROM s JOIN samples sa ON sa.series_id = s.id
         WHERE sa.ts BETWEEN ? AND ?
         GROUP BY sa.ts
         ORDER BY sa.ts",
    )
    .bind(target_id.as_bytes().as_slice())
    .bind(window.from)
    .bind(window.to)
    .fetch_all(pool)
    .await?;

    let rates = rows.windows(2).filter_map(|pair| {
        let [(_, idle0, total0), (ts, idle1, total1)] = pair else {
            return None;
        };
        let total = total1 - total0;
        let idle = idle1 - idle0;
        (total > 0.0 && idle >= 0.0)
            .then(|| (*ts, (100.0 * (1.0 - idle / total)).clamp(0.0, 100.0)))
    });

    Ok(window.chart(Some(100.0), window.bucket(rates)))
}

/// Memory in use in bytes, i.e. total memory minus memory available to new processes.
pub async fn memory(pool: &SqlitePool, target_id: Uuid, window: &Window) -> anyhow::Result<Chart> {
    let rows: Vec<(i64, Option<f64>, Option<f64>)> = sqlx::query_as(
        "SELECT sa.ts,
           SUM(CASE WHEN s.metric = 'node_memory_MemTotal_bytes' THEN sa.value END),
           SUM(CASE WHEN s.metric = 'node_memory_MemAvailable_bytes' THEN sa.value END)
         FROM series s JOIN samples sa ON sa.series_id = s.id
         WHERE s.target_id = ?
           AND s.metric IN ('node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes')
           AND sa.ts BETWEEN ? AND ?
         GROUP BY sa.ts
         ORDER BY sa.ts",
    )
    .bind(target_id.as_bytes().as_slice())
    .bind(window.from)
    .bind(window.to)
    .fetch_all(pool)
    .await?;

    let max = rows.iter().rev().find_map(|(_, total, _)| *total);
    let used = rows
        .into_iter()
        .filter_map(|(ts, total, available)| Some((ts, total? - available?)));

    Ok(window.chart(max, window.bucket(used)))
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
}
