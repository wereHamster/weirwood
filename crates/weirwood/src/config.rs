use std::{collections::BTreeMap, net::SocketAddr, path::PathBuf, time::Duration};

use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    pub database: PathBuf,
    pub listen: SocketAddr,
    #[serde(default)]
    pub scrape: Scrape,
    #[serde(default)]
    pub targets: Vec<Target>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scrape {
    interval_secs: u64,
    timeout_secs: u64,
}

impl Scrape {
    pub fn interval(&self) -> Duration {
        Duration::from_secs(self.interval_secs)
    }

    pub fn timeout(&self) -> Duration {
        Duration::from_secs(self.timeout_secs)
    }
}

impl Default for Scrape {
    fn default() -> Self {
        Self {
            interval_secs: 15,
            timeout_secs: 10,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    pub name: String,
    pub kind: String,
    pub url: String,
    #[serde(default)]
    pub attributes: BTreeMap<String, String>,
    #[serde(default)]
    pub ephemeral: bool,
}

impl Config {
    pub fn load(path: &std::path::Path) -> anyhow::Result<Self> {
        let mut config: Self = toml::from_str(&std::fs::read_to_string(path)?)?;
        if let Some(dir) = path.parent() {
            config.database = dir.join(&config.database);
        }
        anyhow::ensure!(
            config.scrape.interval_secs > 0,
            "scrape.interval_secs must be positive"
        );
        anyhow::ensure!(
            config.scrape.timeout_secs > 0
                && config.scrape.timeout_secs <= config.scrape.interval_secs,
            "scrape.timeout_secs must be positive and not exceed scrape.interval_secs"
        );
        Ok(config)
    }
}
