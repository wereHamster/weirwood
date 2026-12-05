use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;

use crate::db::{self, Database};

const INTERVAL: Duration = Duration::from_secs(60 * 60);

/// Bounds how long a single delete holds the write lock, so that scrapes are not delayed by much.
const BATCH: i64 = 10_000;

/// Hourly deletes samples older than `period`, then the series left without samples.
pub async fn run(db: Database, period: Duration, shutdown: CancellationToken) {
    let mut ticker = tokio::time::interval(INTERVAL);
    ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);

    loop {
        tokio::select! {
            _ = shutdown.cancelled() => return,
            _ = ticker.tick() => {}
        }
        if let Err(err) = trim(&db, period, &shutdown).await {
            tracing::error!(error = %format!("{err:#}"), "failed to delete expired samples");
        }
    }
}

async fn trim(db: &Database, period: Duration, shutdown: &CancellationToken) -> anyhow::Result<()> {
    let before = (SystemTime::now() - period)
        .duration_since(UNIX_EPOCH)?
        .as_secs() as i64;

    let mut samples = 0;
    loop {
        if shutdown.is_cancelled() {
            return Ok(());
        }
        let deleted = db::delete_samples_before(db, before, BATCH).await?;
        samples += deleted;
        if deleted < BATCH as u64 {
            break;
        }
        tokio::task::yield_now().await;
    }
    let series = db::delete_series_without_samples(db).await?;

    if samples > 0 || series > 0 {
        tracing::info!(samples, series, before, "deleted expired samples");
    }
    Ok(())
}
