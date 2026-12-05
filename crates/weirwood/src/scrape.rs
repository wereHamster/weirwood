use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    db::{self, Database},
    exposition, snmp,
};

pub enum Source {
    Prometheus {
        client: reqwest::Client,
        url: String,
    },
    Snmp(snmp::Scraper),
}

impl Source {
    async fn collect(&self) -> anyhow::Result<Vec<exposition::Sample>> {
        match self {
            Self::Prometheus { client, url } => {
                let body = client
                    .get(url)
                    .send()
                    .await?
                    .error_for_status()?
                    .text()
                    .await?;
                Ok(exposition::parse(&body))
            }
            Self::Snmp(scraper) => scraper.collect().await,
        }
    }
}

pub struct Job {
    pub name: String,
    pub target_id: Uuid,
    pub source: Source,
}

pub async fn run(
    db: Database,
    job: Job,
    interval: Duration,
    timeout: Duration,
    shutdown: CancellationToken,
) {
    let mut series_ids = db::SeriesIds::default();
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

        let result = match tokio::time::timeout(timeout, job.source.collect()).await {
            Ok(result) => result,
            Err(_) => Err(anyhow::anyhow!("timed out after {timeout:?}")),
        };
        let mut samples = match result {
            Ok(samples) => samples,
            Err(err) => {
                tracing::warn!(target = %job.name, error = %format!("{err:#}"), "scrape failed");
                Vec::new()
            }
        };
        let up = !samples.is_empty();
        samples.push(exposition::Sample {
            metric: "up".to_owned(),
            labels: Default::default(),
            value: if up { 1.0 } else { 0.0 },
        });

        if let Err(err) =
            db::insert_samples(&db, job.target_id, ts, &samples, &mut series_ids).await
        {
            series_ids.clear();
            tracing::error!(target = %job.name, error = %err, "failed to store samples");
        } else {
            tracing::debug!(target = %job.name, samples = samples.len(), "scraped");
        }
    }
}
