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
    url: Option<String>,
    snmp: Option<Snmp>,
    #[serde(default)]
    pub attributes: BTreeMap<String, String>,
    #[serde(default)]
    pub ephemeral: bool,
}

pub enum Source<'a> {
    Prometheus { url: &'a str },
    Snmp(&'a Snmp),
}

impl Target {
    pub fn source(&self) -> Source<'_> {
        match (&self.url, &self.snmp) {
            (Some(url), _) => Source::Prometheus { url },
            (None, Some(snmp)) => Source::Snmp(snmp),
            (None, None) => unreachable!("validated in Config::load"),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Snmp {
    /// `host` or `host:port`; the port defaults to 161.
    pub address: String,
    #[serde(flatten)]
    pub auth: SnmpAuth,
}

#[derive(Clone, Deserialize)]
#[serde(tag = "version")]
pub enum SnmpAuth {
    #[serde(rename = "2c")]
    V2c { community: String },
    /// USM with SHA-1 authentication and AES-128 privacy, as UniFi devices use.
    #[serde(rename = "3")]
    V3 {
        username: String,
        auth_password: String,
        priv_password: String,
    },
}

impl std::fmt::Debug for SnmpAuth {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::V2c { .. } => f.write_str("V2c { .. }"),
            Self::V3 { username, .. } => f
                .debug_struct("V3")
                .field("username", username)
                .finish_non_exhaustive(),
        }
    }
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

        let mut names = std::collections::HashSet::new();
        for target in &config.targets {
            anyhow::ensure!(
                names.insert(&target.name),
                "target `{}` is defined more than once",
                target.name
            );
            anyhow::ensure!(
                target.url.is_some() != target.snmp.is_some(),
                "target `{}` must set exactly one of `url` or `snmp`",
                target.name
            );
        }
        Ok(config)
    }
}
