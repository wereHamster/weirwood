use std::{collections::HashMap, path::Path, str::FromStr};

use serde::Serialize;
use sqlx::{
    QueryBuilder, Row, Sqlite, SqlitePool,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
};
use uuid::Uuid;

use crate::{config, exposition::Sample};

pub async fn connect(path: &Path) -> anyhow::Result<SqlitePool> {
    let options = SqliteConnectOptions::from_str(&format!("sqlite://{}", path.display()))?
        .create_if_missing(false)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .foreign_keys(true);

    Ok(SqlitePoolOptions::new().connect_with(options).await?)
}

pub fn target_id(name: &str) -> Uuid {
    Uuid::new_v5(&Uuid::NAMESPACE_DNS, name.as_bytes())
}

pub async fn upsert_target(pool: &SqlitePool, target: &config::Target) -> anyhow::Result<Uuid> {
    let id = target_id(&target.name);
    sqlx::query(
        "INSERT INTO targets (id, kind, name, attributes, ephemeral) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           kind = excluded.kind,
           name = excluded.name,
           attributes = excluded.attributes,
           ephemeral = excluded.ephemeral",
    )
    .bind(id.as_bytes().as_slice())
    .bind(&target.kind)
    .bind(&target.name)
    .bind(serde_json::to_string(&target.resource_attributes())?)
    .bind(target.ephemeral)
    .execute(pool)
    .await?;
    Ok(id)
}

/// Three bound parameters per row keeps a batch well below SQLite's limit of 32766.
const SAMPLE_BATCH_ROWS: usize = 1000;

/// Ids of a target's series, keyed by metric and canonical attribute JSON.
#[derive(Default)]
pub struct SeriesIds(HashMap<(String, String), i64>);

impl SeriesIds {
    /// Must be called when an insert fails, because cached ids may refer to series that were deleted since.
    pub fn clear(&mut self) {
        self.0.clear();
    }
}

pub async fn insert_samples(
    pool: &SqlitePool,
    target_id: Uuid,
    ts: i64,
    samples: &[Sample],
    series_ids: &mut SeriesIds,
) -> anyhow::Result<()> {
    let mut tx = pool.begin().await?;

    let mut new_series = Vec::new();
    let mut rows = Vec::with_capacity(samples.len());
    for sample in samples {
        let key = (
            sample.metric.clone(),
            serde_json::to_string(&sample.labels)?,
        );
        let series_id = match series_ids.0.get(&key) {
            Some(&id) => id,
            None => {
                let id: i64 = sqlx::query_scalar(
                    "INSERT INTO series (target_id, metric, attributes) VALUES (?, ?, ?)
                     ON CONFLICT (target_id, metric, attributes) DO UPDATE SET metric = excluded.metric
                     RETURNING id",
                )
                .bind(target_id.as_bytes().as_slice())
                .bind(&key.0)
                .bind(&key.1)
                .fetch_one(&mut *tx)
                .await?;
                new_series.push((key, id));
                id
            }
        };
        rows.push((series_id, sample.value));
    }

    for batch in rows.chunks(SAMPLE_BATCH_ROWS) {
        let mut query = QueryBuilder::<Sqlite>::new("INSERT INTO samples (series_id, ts, value) ");
        query.push_values(batch, |mut row, &(series_id, value)| {
            row.push_bind(series_id).push_bind(ts).push_bind(value);
        });
        query.push(" ON CONFLICT DO NOTHING");
        query.build().execute(&mut *tx).await?;
    }

    tx.commit().await?;
    series_ids.0.extend(new_series);
    Ok(())
}

#[derive(Serialize)]
pub struct TargetRow {
    id: Uuid,
    kind: String,
    name: String,
    attributes: serde_json::Value,
    ephemeral: bool,
}

pub async fn list_targets(pool: &SqlitePool) -> anyhow::Result<Vec<TargetRow>> {
    sqlx::query("SELECT id, kind, name, attributes, ephemeral FROM targets ORDER BY name")
        .fetch_all(pool)
        .await?
        .into_iter()
        .map(|row| {
            Ok(TargetRow {
                id: Uuid::from_slice(row.get("id"))?,
                kind: row.get("kind"),
                name: row.get("name"),
                attributes: serde_json::from_str(row.get("attributes"))?,
                ephemeral: row.get("ephemeral"),
            })
        })
        .collect()
}

#[derive(Serialize)]
pub struct SeriesRow {
    id: i64,
    metric: String,
    attributes: serde_json::Value,
}

pub async fn list_series(pool: &SqlitePool, target_id: Uuid) -> anyhow::Result<Vec<SeriesRow>> {
    sqlx::query(
        "SELECT id, metric, attributes FROM series WHERE target_id = ? ORDER BY metric, attributes",
    )
    .bind(target_id.as_bytes().as_slice())
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        Ok(SeriesRow {
            id: row.get("id"),
            metric: row.get("metric"),
            attributes: serde_json::from_str(row.get("attributes"))?,
        })
    })
    .collect()
}

pub async fn list_samples(
    pool: &SqlitePool,
    series_id: i64,
    from: i64,
    to: i64,
) -> anyhow::Result<Vec<(i64, f64)>> {
    Ok(sqlx::query_as(
        "SELECT ts, value FROM samples WHERE series_id = ? AND ts BETWEEN ? AND ? ORDER BY ts",
    )
    .bind(series_id)
    .bind(from)
    .bind(to)
    .fetch_all(pool)
    .await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn memory_pool() -> SqlitePool {
        let options = SqliteConnectOptions::from_str("sqlite::memory:")
            .unwrap()
            .foreign_keys(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .unwrap();
        sqlx::raw_sql(include_str!("../schema.sql"))
            .execute(&pool)
            .await
            .unwrap();
        pool
    }

    async fn count(pool: &SqlitePool, query: &'static str) -> i64 {
        sqlx::query_scalar(query).fetch_one(pool).await.unwrap()
    }

    fn samples(n: usize) -> Vec<Sample> {
        (0..n)
            .map(|i| Sample {
                metric: "node_test".to_owned(),
                labels: [("i".to_owned(), i.to_string())].into(),
                value: i as f64,
            })
            .collect()
    }

    #[tokio::test]
    async fn caches_series_and_batches_samples() {
        let pool = memory_pool().await;
        let target = target_id("host");
        sqlx::query("INSERT INTO targets (id, kind, name) VALUES (?, 'host', 'host')")
            .bind(target.as_bytes().as_slice())
            .execute(&pool)
            .await
            .unwrap();

        let samples = samples(2500);
        let mut series_ids = SeriesIds::default();
        insert_samples(&pool, target, 100, &samples, &mut series_ids)
            .await
            .unwrap();
        insert_samples(&pool, target, 115, &samples, &mut series_ids)
            .await
            .unwrap();

        assert_eq!(series_ids.0.len(), 2500);
        assert_eq!(count(&pool, "SELECT count(*) FROM series").await, 2500);
        assert_eq!(count(&pool, "SELECT count(*) FROM samples").await, 5000);

        sqlx::query("DELETE FROM series")
            .execute(&pool)
            .await
            .unwrap();
        assert!(
            insert_samples(&pool, target, 130, &samples, &mut series_ids)
                .await
                .is_err()
        );
        series_ids.clear();
        insert_samples(&pool, target, 145, &samples, &mut series_ids)
            .await
            .unwrap();
        assert_eq!(count(&pool, "SELECT count(*) FROM samples").await, 2500);
    }
}
