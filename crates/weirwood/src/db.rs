use std::{path::Path, str::FromStr};

use serde::Serialize;
use sqlx::{
    Row, SqlitePool,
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

pub async fn insert_samples(
    pool: &SqlitePool,
    target_id: Uuid,
    ts: i64,
    samples: &[Sample],
) -> anyhow::Result<()> {
    let mut tx = pool.begin().await?;
    for sample in samples {
        let series_id: i64 = sqlx::query_scalar(
            "INSERT INTO series (target_id, metric, attributes) VALUES (?, ?, ?)
             ON CONFLICT (target_id, metric, attributes) DO UPDATE SET metric = excluded.metric
             RETURNING id",
        )
        .bind(target_id.as_bytes().as_slice())
        .bind(&sample.metric)
        .bind(serde_json::to_string(&sample.labels)?)
        .fetch_one(&mut *tx)
        .await?;

        sqlx::query(
            "INSERT INTO samples (series_id, ts, value) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
        )
        .bind(series_id)
        .bind(ts)
        .bind(sample.value)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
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
