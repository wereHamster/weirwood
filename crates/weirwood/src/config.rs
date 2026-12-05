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
    pub retention: Retention,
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

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Retention {
    days: u64,
}

impl Retention {
    /// How long samples are kept.
    pub fn period(&self) -> Duration {
        Duration::from_secs(self.days * 24 * 60 * 60)
    }
}

impl Default for Retention {
    fn default() -> Self {
        Self { days: 100 }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    pub name: String,
    pub kind: String,
    url: Option<String>,
    snmp: Option<Snmp>,
    /// Name of the target this one runs on. A target with a host need not be
    /// scraped itself; its host-side metrics come from the host.
    pub host: Option<String>,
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
    pub fn source(&self) -> Option<Source<'_>> {
        match (&self.url, &self.snmp) {
            (Some(url), _) => Some(Source::Prometheus { url }),
            (None, Some(snmp)) => Some(Source::Snmp(snmp)),
            (None, None) => None,
        }
    }

    /// Configured attributes, plus the host as the OpenTelemetry `host.name` attribute.
    pub fn resource_attributes(&self) -> BTreeMap<String, String> {
        let mut attributes = self.attributes.clone();
        if let Some(host) = &self.host {
            attributes.insert("host.name".to_owned(), host.clone());
        }
        attributes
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
        config.validate()?;
        Ok(config)
    }

    fn validate(&self) -> anyhow::Result<()> {
        let config = self;
        anyhow::ensure!(
            config.scrape.interval_secs > 0,
            "scrape.interval_secs must be positive"
        );
        anyhow::ensure!(
            config.scrape.timeout_secs > 0
                && config.scrape.timeout_secs <= config.scrape.interval_secs,
            "scrape.timeout_secs must be positive and not exceed scrape.interval_secs"
        );

        anyhow::ensure!(config.retention.days > 0, "retention.days must be positive");

        let mut names = std::collections::HashSet::new();
        for target in &config.targets {
            anyhow::ensure!(
                names.insert(&target.name),
                "target `{}` is defined more than once",
                target.name
            );
            anyhow::ensure!(
                !(target.url.is_some() && target.snmp.is_some()),
                "target `{}` must not set both `url` and `snmp`",
                target.name
            );
            anyhow::ensure!(
                target.url.is_some() || target.snmp.is_some() || target.host.is_some(),
                "target `{}` must set `url`, `snmp`, or `host`",
                target.name
            );
        }
        for target in &config.targets {
            if let Some(host) = &target.host {
                let host_target = config.targets.iter().find(|t| &t.name == host);
                anyhow::ensure!(
                    host_target.is_some_and(|t| t.host.is_none()),
                    "target `{}` names `{host}` as its host, which must be another target without a host",
                    target.name
                );
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn validate(targets: &str) -> anyhow::Result<()> {
        let config: Config = toml::from_str(&format!(
            "database = \"db\"\nlisten = \"127.0.0.1:0\"\n{targets}"
        ))?;
        config.validate()
    }

    const HOST: &str =
        "[[targets]]\nname = \"host\"\nkind = \"host\"\nurl = \"http://host:9100/metrics\"\n";

    #[test]
    fn accepts_a_target_that_only_names_its_host() {
        let vm = "[[targets]]\nname = \"vm\"\nkind = \"microvm\"\nhost = \"host\"\n";
        validate(&format!("{HOST}{vm}")).unwrap();
    }

    #[test]
    fn rejects_an_unknown_host() {
        let vm = "[[targets]]\nname = \"vm\"\nkind = \"microvm\"\nhost = \"missing\"\n";
        assert!(validate(&format!("{HOST}{vm}")).is_err());
    }

    #[test]
    fn rejects_a_target_without_url_snmp_or_host() {
        assert!(validate("[[targets]]\nname = \"vm\"\nkind = \"microvm\"\n").is_err());
    }
}
