use std::{collections::HashMap, path::Path, sync::Arc, time::Duration};

use anyhow::Context;
use serde::Serialize;
use tokio::sync::{Mutex, MutexGuard};
use turso::{Builder, Connection, Row, Rows, transaction::TransactionBehavior};
use uuid::Uuid;

use crate::{config, exposition::Sample};

const SCHEMA: &str = include_str!("../schema.sql");

const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Clone)]
pub struct Database {
    db: turso::Database,
    /// Serializes this process's writers. turso's busy handler polls for the lock instead of
    /// queueing, so concurrent scrapers would otherwise starve each other into busy errors.
    write: Arc<Mutex<()>>,
}

impl Database {
    /// Opens the database at `path`. A missing or empty database is created from the schema.
    pub async fn open(path: &Path) -> anyhow::Result<Self> {
        let path = path
            .to_str()
            .with_context(|| format!("{} is not valid UTF-8", path.display()))?;
        let db = Self {
            db: Builder::new_local(path).build().await?,
            write: Arc::default(),
        };
        let conn = db.connect().await?;
        let tables: i64 = conn
            .query("SELECT count(*) FROM sqlite_schema", ())
            .await?
            .next()
            .await?
            .context("count(*) returned no row")?
            .get(0)?;
        if tables == 0 {
            conn.execute_batch(SCHEMA).await?;
        }
        Ok(db)
    }

    pub async fn connect(&self) -> anyhow::Result<Connection> {
        let conn = self.db.connect()?;
        conn.busy_timeout(BUSY_TIMEOUT)?;
        conn.execute("PRAGMA foreign_keys = ON", ()).await?;
        Ok(conn)
    }

    /// Connects for writing. Hold the guard until the connection's writes are committed.
    pub async fn connect_writer(&self) -> anyhow::Result<(MutexGuard<'_, ()>, Connection)> {
        let guard = self.write.lock().await;
        Ok((guard, self.connect().await?))
    }
}

pub async fn collect<T>(
    mut rows: Rows,
    mut f: impl FnMut(&Row) -> anyhow::Result<T>,
) -> anyhow::Result<Vec<T>> {
    let mut items = Vec::new();
    while let Some(row) = rows.next().await? {
        items.push(f(&row)?);
    }
    Ok(items)
}

pub fn target_id(name: &str) -> Uuid {
    Uuid::new_v5(&Uuid::NAMESPACE_DNS, name.as_bytes())
}

pub async fn upsert_target(db: &Database, target: &config::Target) -> anyhow::Result<Uuid> {
    let id = target_id(&target.name);
    let (_guard, conn) = db.connect_writer().await?;
    conn.execute(
        "INSERT INTO target (id, kind, name, attributes, ephemeral) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               kind = excluded.kind,
               name = excluded.name,
               attributes = excluded.attributes,
               ephemeral = excluded.ephemeral",
        (
            id.as_bytes().as_slice(),
            target.kind.as_str(),
            target.name.as_str(),
            serde_json::to_string(&target.resource_attributes())?,
            target.ephemeral,
        ),
    )
    .await?;
    Ok(id)
}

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
    db: &Database,
    target_id: Uuid,
    ts: i64,
    samples: &[Sample],
    series_ids: &mut SeriesIds,
) -> anyhow::Result<()> {
    let (_guard, mut conn) = db.connect_writer().await?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .await?;
    let mut upsert_series = tx
        .prepare(
            "INSERT INTO series (target_id, metric, attributes) VALUES (?, ?, ?)
             ON CONFLICT (target_id, metric, attributes) DO UPDATE SET metric = excluded.metric
             RETURNING id",
        )
        .await?;
    let mut insert_sample = tx
        .prepare(
            "INSERT INTO sample (series_id, ts, value) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
        )
        .await?;

    let mut new_series = Vec::new();
    for sample in samples {
        let key = (
            sample.metric.clone(),
            serde_json::to_string(&sample.labels)?,
        );
        let series_id = match series_ids.0.get(&key) {
            Some(&id) => id,
            None => {
                let id: i64 = upsert_series
                    .query_row((
                        target_id.as_bytes().as_slice(),
                        key.0.as_str(),
                        key.1.as_str(),
                    ))
                    .await?
                    .get(0)?;
                new_series.push((key, id));
                id
            }
        };
        insert_sample.execute((series_id, ts, sample.value)).await?;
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

pub async fn list_targets(db: &Database) -> anyhow::Result<Vec<TargetRow>> {
    let rows = db
        .connect()
        .await?
        .query(
            "SELECT id, kind, name, attributes, ephemeral FROM target ORDER BY name",
            (),
        )
        .await?;
    collect(rows, |row| {
        Ok(TargetRow {
            id: Uuid::from_slice(&row.get::<Vec<u8>>(0)?)?,
            kind: row.get(1)?,
            name: row.get(2)?,
            attributes: serde_json::from_str(&row.get::<String>(3)?)?,
            ephemeral: row.get(4)?,
        })
    })
    .await
}

#[derive(Serialize)]
pub struct SeriesRow {
    id: i64,
    metric: String,
    attributes: serde_json::Value,
}

pub async fn list_series(db: &Database, target_id: Uuid) -> anyhow::Result<Vec<SeriesRow>> {
    let rows = db
        .connect()
        .await?
        .query(
            "SELECT id, metric, attributes FROM series WHERE target_id = ? ORDER BY metric, attributes",
            (target_id.as_bytes().as_slice(),),
        )
        .await?;
    collect(rows, |row| {
        Ok(SeriesRow {
            id: row.get(0)?,
            metric: row.get(1)?,
            attributes: serde_json::from_str(&row.get::<String>(2)?)?,
        })
    })
    .await
}

pub async fn list_samples(
    db: &Database,
    series_id: i64,
    from: i64,
    to: i64,
) -> anyhow::Result<Vec<(i64, f64)>> {
    let rows = db
        .connect()
        .await?
        .query(
            "SELECT ts, value FROM sample WHERE series_id = ? AND ts BETWEEN ? AND ? ORDER BY ts",
            (series_id, from, to),
        )
        .await?;
    collect(rows, |row| Ok((row.get(0)?, row.get(1)?))).await
}

/// Deletes up to `limit` samples older than `before`, returning how many were deleted.
pub async fn delete_samples_before(db: &Database, before: i64, limit: i64) -> anyhow::Result<u64> {
    let (_guard, conn) = db.connect_writer().await?;
    Ok(conn
        .execute(
            "DELETE FROM sample WHERE rowid IN (SELECT rowid FROM sample WHERE ts < ? LIMIT ?)",
            (before, limit),
        )
        .await?)
}

/// Deletes series without samples, returning how many were deleted.
pub async fn delete_series_without_samples(db: &Database) -> anyhow::Result<u64> {
    let (_guard, conn) = db.connect_writer().await?;
    Ok(conn
        .execute(
            "DELETE FROM series WHERE NOT EXISTS (SELECT 1 FROM sample WHERE series_id = series.id)",
            (),
        )
        .await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn deletes_expired_samples_and_their_series() {
        let db = Database::open(Path::new(":memory:")).await.unwrap();
        let target = target_id("host");
        db.connect()
            .await
            .unwrap()
            .execute(
                "INSERT INTO target (id, kind, name) VALUES (?, 'host', 'host')",
                (target.as_bytes().as_slice(),),
            )
            .await
            .unwrap();
        let mut series_ids = SeriesIds::default();
        insert_samples(&db, target, 100, &samples(10), &mut series_ids)
            .await
            .unwrap();
        insert_samples(&db, target, 200, &samples(3), &mut series_ids)
            .await
            .unwrap();

        assert_eq!(delete_samples_before(&db, 200, 4).await.unwrap(), 4);
        assert_eq!(delete_samples_before(&db, 200, 4).await.unwrap(), 4);
        assert_eq!(delete_samples_before(&db, 200, 4).await.unwrap(), 2);
        assert_eq!(delete_samples_before(&db, 200, 4).await.unwrap(), 0);
        assert_eq!(count(&db, "SELECT count(*) FROM sample").await, 3);

        assert_eq!(delete_series_without_samples(&db).await.unwrap(), 7);
        assert_eq!(count(&db, "SELECT count(*) FROM series").await, 3);
    }

    async fn count(db: &Database, query: &str) -> i64 {
        let conn = db.connect().await.unwrap();
        let mut rows = conn.query(query, ()).await.unwrap();
        rows.next().await.unwrap().unwrap().get(0).unwrap()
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
    async fn caches_series_and_inserts_samples() {
        let db = Database::open(Path::new(":memory:")).await.unwrap();
        let target = target_id("host");
        db.connect()
            .await
            .unwrap()
            .execute(
                "INSERT INTO target (id, kind, name) VALUES (?, 'host', 'host')",
                (target.as_bytes().as_slice(),),
            )
            .await
            .unwrap();

        let samples = samples(2500);
        let mut series_ids = SeriesIds::default();
        insert_samples(&db, target, 100, &samples, &mut series_ids)
            .await
            .unwrap();
        insert_samples(&db, target, 115, &samples, &mut series_ids)
            .await
            .unwrap();

        assert_eq!(series_ids.0.len(), 2500);
        assert_eq!(count(&db, "SELECT count(*) FROM series").await, 2500);
        assert_eq!(count(&db, "SELECT count(*) FROM sample").await, 5000);

        db.connect()
            .await
            .unwrap()
            .execute("DELETE FROM series", ())
            .await
            .unwrap();
        assert_eq!(count(&db, "SELECT count(*) FROM sample").await, 0);
        assert!(
            insert_samples(&db, target, 130, &samples, &mut series_ids)
                .await
                .is_err()
        );
        series_ids.clear();
        insert_samples(&db, target, 145, &samples, &mut series_ids)
            .await
            .unwrap();
        assert_eq!(count(&db, "SELECT count(*) FROM sample").await, 2500);
    }
}
