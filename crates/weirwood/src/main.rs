mod api;
mod config;
mod db;
mod exposition;
mod query;
mod retention;
mod scrape;
mod selector;
mod snmp;
mod web;

use std::{path::PathBuf, time::Duration};

use anyhow::Context;
use tokio::{net::TcpListener, task::JoinSet};
use tokio_util::sync::CancellationToken;
use tracing_subscriber::EnvFilter;

/// Bounds a single SNMP request; a scrape issues several and is bounded as a whole by `scrape.timeout_secs`.
const SNMP_REQUEST_TIMEOUT: Duration = Duration::from_secs(2);

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let config_path: PathBuf = std::env::args_os()
        .nth(1)
        .context("usage: weirwood <config.toml>")?
        .into();
    let config = config::Config::load(&config_path)
        .with_context(|| format!("failed to load {}", config_path.display()))?;

    let db = db::Database::open(&config.database)
        .await
        .with_context(|| format!("failed to open {}", config.database.display()))?;

    let client = reqwest::Client::builder()
        .timeout(config.scrape.timeout())
        .build()?;

    let shutdown = CancellationToken::new();
    let mut tasks = JoinSet::new();
    for target in &config.targets {
        let target_id = db::upsert_target(&db, target).await?;
        let source = match target.source() {
            None => continue,
            Some(config::Source::Prometheus { url }) => scrape::Source::Prometheus {
                client: client.clone(),
                url: url.to_owned(),
            },
            Some(config::Source::Snmp(snmp)) => scrape::Source::Snmp(
                snmp::Scraper::connect(snmp, SNMP_REQUEST_TIMEOUT.min(config.scrape.timeout()))
                    .await
                    .with_context(|| format!("target `{}`", target.name))?,
            ),
        };
        let job = scrape::Job {
            name: target.name.clone(),
            target_id,
            source,
        };
        tasks.spawn(scrape::run(
            db.clone(),
            job,
            config.scrape.interval(),
            config.scrape.timeout(),
            shutdown.clone(),
        ));
    }

    let scraped = tasks.len();
    tasks.spawn(retention::run(
        db.clone(),
        config.retention.period(),
        shutdown.clone(),
    ));

    let listener = TcpListener::bind(config.listen).await?;
    tracing::info!(listen = %config.listen, targets = scraped, "weirwood started");

    axum::serve(listener, api::router(db, config.scrape.interval()))
        .with_graceful_shutdown({
            let shutdown = shutdown.clone();
            async move {
                shutdown_signal().await;
                shutdown.cancel();
            }
        })
        .await?;

    tasks.join_all().await;
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = tokio::signal::ctrl_c();

    #[cfg(unix)]
    {
        let mut sigterm = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler");
        tokio::select! {
            _ = ctrl_c => {}
            _ = sigterm.recv() => {}
        }
    }

    #[cfg(not(unix))]
    ctrl_c.await.ok();
}
