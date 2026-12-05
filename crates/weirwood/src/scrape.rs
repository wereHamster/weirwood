use std::time::{Duration, SystemTime, UNIX_EPOCH};

use sqlx::SqlitePool;
use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{config, db, exposition};

pub async fn run(
    pool: SqlitePool,
    client: reqwest::Client,
    target: config::Target,
    target_id: Uuid,
    interval: Duration,
    shutdown: CancellationToken,
) {
    let mut ticker = tokio::time::interval(interval);
    ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);

    loop {
        tokio::select! {
            _ = shutdown.cancelled() => return,
            _ = ticker.tick() => {}
        }

        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock is before the unix epoch")
            .as_secs() as i64;

        let mut samples = match fetch(&client, &target.url).await {
            Ok(body) => exposition::parse(&body),
            Err(err) => {
                tracing::warn!(target = %target.name, error = %err, "scrape failed");
                Vec::new()
            }
        };
        samples.push(exposition::Sample {
            metric: "up".to_owned(),
            labels: Default::default(),
            value: if samples.is_empty() { 0.0 } else { 1.0 },
        });

        if let Err(err) = db::insert_samples(&pool, target_id, ts, &samples).await {
            tracing::error!(target = %target.name, error = %err, "failed to store samples");
        } else {
            tracing::debug!(target = %target.name, samples = samples.len(), "scraped");
        }
    }
}

async fn fetch(client: &reqwest::Client, url: &str) -> reqwest::Result<String> {
    client
        .get(url)
        .send()
        .await?
        .error_for_status()?
        .text()
        .await
}
