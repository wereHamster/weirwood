use std::{
    collections::{BTreeMap, HashMap},
    time::Duration,
};

use anyhow::Context;
use async_snmp::{Auth, AuthProtocol, Client, Oid, PrivProtocol, UsmConfig, Value};

use crate::{config, exposition::Sample};

/// A scalar object, collected with a single GET per scrape.
struct Scalar {
    metric: &'static str,
    oid: &'static [u32],
}

/// A conceptual table, collected by walking each listed column. Every sample
/// carries the row index under `index` and the values of the `labels` columns.
struct Table {
    index: &'static str,
    labels: &'static [(&'static str, &'static [u32])],
    metrics: &'static [(&'static str, &'static [u32])],
}

const SYS_DESCR: &[u32] = &[1, 3, 6, 1, 2, 1, 1, 1, 0];
const SYS_NAME: &[u32] = &[1, 3, 6, 1, 2, 1, 1, 5, 0];

const SCALARS: &[Scalar] = &[
    Scalar {
        metric: "sysUpTime",
        oid: &[1, 3, 6, 1, 2, 1, 1, 3, 0],
    },
    Scalar {
        metric: "hrSystemUptime",
        oid: &[1, 3, 6, 1, 2, 1, 25, 1, 1, 0],
    },
    Scalar {
        metric: "memTotalReal",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 4, 5, 0],
    },
    Scalar {
        metric: "memAvailReal",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 4, 6, 0],
    },
    Scalar {
        metric: "memBuffer",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 4, 14, 0],
    },
    Scalar {
        metric: "memCached",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 4, 15, 0],
    },
    Scalar {
        metric: "ssCpuRawUser",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 50, 0],
    },
    Scalar {
        metric: "ssCpuRawNice",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 51, 0],
    },
    Scalar {
        metric: "ssCpuRawSystem",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 52, 0],
    },
    Scalar {
        metric: "ssCpuRawIdle",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 53, 0],
    },
    Scalar {
        metric: "ssCpuRawWait",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 54, 0],
    },
    Scalar {
        metric: "ssCpuRawInterrupt",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 56, 0],
    },
    Scalar {
        metric: "ssCpuRawSoftIRQ",
        oid: &[1, 3, 6, 1, 4, 1, 2021, 11, 61, 0],
    },
];

const TABLES: &[Table] = &[
    Table {
        index: "ifIndex",
        labels: &[
            ("ifName", &[1, 3, 6, 1, 2, 1, 31, 1, 1, 1, 1]),
            ("ifDescr", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 2]),
            ("ifAlias", &[1, 3, 6, 1, 2, 1, 31, 1, 1, 1, 18]),
        ],
        metrics: &[
            ("ifType", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 3]),
            ("ifAdminStatus", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 7]),
            ("ifOperStatus", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 8]),
            ("ifHighSpeed", &[1, 3, 6, 1, 2, 1, 31, 1, 1, 1, 15]),
            ("ifHCInOctets", &[1, 3, 6, 1, 2, 1, 31, 1, 1, 1, 6]),
            ("ifHCOutOctets", &[1, 3, 6, 1, 2, 1, 31, 1, 1, 1, 10]),
            ("ifInDiscards", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 13]),
            ("ifInErrors", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 14]),
            ("ifOutDiscards", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 19]),
            ("ifOutErrors", &[1, 3, 6, 1, 2, 1, 2, 2, 1, 20]),
        ],
    },
    Table {
        index: "hrDeviceIndex",
        labels: &[],
        metrics: &[("hrProcessorLoad", &[1, 3, 6, 1, 2, 1, 25, 3, 3, 1, 2])],
    },
    Table {
        index: "hrStorageIndex",
        labels: &[("hrStorageDescr", &[1, 3, 6, 1, 2, 1, 25, 2, 3, 1, 3])],
        metrics: &[
            (
                "hrStorageAllocationUnits",
                &[1, 3, 6, 1, 2, 1, 25, 2, 3, 1, 4],
            ),
            ("hrStorageSize", &[1, 3, 6, 1, 2, 1, 25, 2, 3, 1, 5]),
            ("hrStorageUsed", &[1, 3, 6, 1, 2, 1, 25, 2, 3, 1, 6]),
        ],
    },
    Table {
        index: "laIndex",
        labels: &[("laNames", &[1, 3, 6, 1, 4, 1, 2021, 10, 1, 2])],
        metrics: &[("laLoadInt", &[1, 3, 6, 1, 4, 1, 2021, 10, 1, 5])],
    },
];

pub struct Scraper {
    client: Client,
}

impl Scraper {
    pub async fn connect(config: &config::Snmp, timeout: Duration) -> anyhow::Result<Self> {
        let auth: Auth = match &config.auth {
            config::SnmpAuth::V2c { community } => Auth::v2c(community.as_str()),
            config::SnmpAuth::V3 {
                username,
                auth_password,
                priv_password,
            } => UsmConfig::new(username.clone())
                .auth_priv(
                    AuthProtocol::Sha1,
                    auth_password,
                    PrivProtocol::Aes128,
                    priv_password,
                )
                .context("invalid SNMPv3 credentials")?
                .into(),
        };

        let client = Client::builder(config.address.as_str(), auth)
            .request_timeout(timeout)
            .connect()
            .await
            .with_context(|| format!("failed to set up SNMP client for {}", config.address))?;

        Ok(Self { client })
    }

    /// Objects the agent does not implement are skipped, so a device that lacks
    /// e.g. the UCD-SNMP-MIB still yields its IF-MIB samples.
    pub async fn collect(&self) -> anyhow::Result<Vec<Sample>> {
        let mut samples = self.scalars().await?;
        for table in TABLES {
            samples.extend(self.table(table).await?);
        }
        Ok(samples)
    }

    async fn scalars(&self) -> anyhow::Result<Vec<Sample>> {
        let oids: Vec<Oid> = [SYS_DESCR, SYS_NAME]
            .into_iter()
            .chain(SCALARS.iter().map(|scalar| scalar.oid))
            .map(Oid::from_slice)
            .collect();
        let response = self.client.get_many(&oids).await?;
        let values: HashMap<&[u32], &Value> = response
            .varbinds
            .iter()
            .map(|varbind| (varbind.oid.arcs(), &varbind.value))
            .collect();

        let mut samples: Vec<Sample> = SCALARS
            .iter()
            .filter_map(|scalar| {
                let value = values.get(scalar.oid)?.as_f64()?;
                Some(Sample {
                    metric: scalar.metric.to_owned(),
                    labels: BTreeMap::new(),
                    value,
                })
            })
            .collect();

        let info: BTreeMap<String, String> = [("sysDescr", SYS_DESCR), ("sysName", SYS_NAME)]
            .into_iter()
            .filter_map(|(label, oid)| Some((label.to_owned(), text(values.get(oid)?)?)))
            .collect();
        if !info.is_empty() {
            samples.push(Sample {
                metric: "sysInfo".to_owned(),
                labels: info,
                value: 1.0,
            });
        }

        Ok(samples)
    }

    async fn table(&self, table: &Table) -> anyhow::Result<Vec<Sample>> {
        let mut rows: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
        for (label, column) in table.labels {
            for (index, value) in self.walk(column).await? {
                if let Some(text) = text(&value) {
                    rows.entry(index)
                        .or_default()
                        .insert((*label).to_owned(), text);
                }
            }
        }

        let mut samples = Vec::new();
        for (metric, column) in table.metrics {
            for (index, value) in self.walk(column).await? {
                let Some(value) = value.as_f64() else {
                    continue;
                };
                let mut labels = rows.get(&index).cloned().unwrap_or_default();
                labels.insert(table.index.to_owned(), index);
                samples.push(Sample {
                    metric: (*metric).to_owned(),
                    labels,
                    value,
                });
            }
        }
        Ok(samples)
    }

    /// Returns each row of a column, keyed by its index (the OID suffix after the column).
    async fn walk(&self, column: &[u32]) -> anyhow::Result<Vec<(String, Value)>> {
        let column = Oid::from_slice(column);
        let varbinds = self.client.walk(column.clone())?.collect().await?;
        Ok(varbinds
            .into_iter()
            .filter_map(|varbind| {
                let index = varbind.oid.strip_prefix(&column)?;
                let index = index
                    .arcs()
                    .iter()
                    .map(u32::to_string)
                    .collect::<Vec<_>>()
                    .join(".");
                Some((index, varbind.value))
            })
            .collect())
    }
}

fn text(value: &Value) -> Option<String> {
    let bytes = value.as_bytes()?;
    let text = String::from_utf8_lossy(bytes);
    Some(text.trim_end_matches('\0').trim().to_owned())
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use async_snmp::{
        agent::Agent,
        handler::{BoxFuture, GetNextResult, GetResult, HandlerResult, MibHandler, RequestContext},
        oid,
        v3::{AuthoritativeEngine, generate_engine_id},
        varbind::VarBind,
    };
    use bytes::Bytes;

    use super::*;

    struct StaticMib(BTreeMap<Oid, Value>);

    impl MibHandler for StaticMib {
        fn get<'a>(
            &'a self,
            _ctx: &'a RequestContext,
            oid: &'a Oid,
        ) -> BoxFuture<'a, HandlerResult<GetResult>> {
            let result = self
                .0
                .get(oid)
                .map_or(GetResult::NoSuchObject, |v| GetResult::Value(v.clone()));
            Box::pin(async move { Ok(result) })
        }

        fn get_next<'a>(
            &'a self,
            _ctx: &'a RequestContext,
            oid: &'a Oid,
        ) -> BoxFuture<'a, HandlerResult<GetNextResult>> {
            let result = self
                .0
                .range(oid..)
                .find(|(k, _)| *k > oid)
                .map_or(GetNextResult::EndOfMibView, |(k, v)| {
                    GetNextResult::Value(VarBind::new(k.clone(), v.clone()))
                });
            Box::pin(async move { Ok(result) })
        }
    }

    fn switch_mib() -> BTreeMap<Oid, Value> {
        let text = |s: &str| Value::OctetString(Bytes::copy_from_slice(s.as_bytes()));
        let row = |column: &[u32], index: u32| {
            let mut arcs = column.to_vec();
            arcs.push(index);
            Oid::from_slice(&arcs)
        };
        let if_x = |column: u32| vec![1, 3, 6, 1, 2, 1, 31, 1, 1, 1, column];
        let if_t = |column: u32| vec![1, 3, 6, 1, 2, 1, 2, 2, 1, column];

        let mut mib = BTreeMap::from([
            (Oid::from_slice(SYS_DESCR), text("USW-Lite-8-PoE, 7.1.26")),
            (Oid::from_slice(SYS_NAME), text("switch")),
            (oid!(1, 3, 6, 1, 2, 1, 1, 3, 0), Value::TimeTicks(123_456)),
            (
                oid!(1, 3, 6, 1, 4, 1, 2021, 4, 5, 0),
                Value::Integer(512_000),
            ),
        ]);
        for (index, name, alias, octets, oper) in [
            (1, "eth0", "Uplink", 1_000_000_u64, 1),
            (2, "eth1", "", 0, 2),
        ] {
            mib.insert(row(&if_t(2), index), text(name));
            mib.insert(row(&if_t(3), index), Value::Integer(6));
            mib.insert(row(&if_t(8), index), Value::Integer(oper));
            mib.insert(row(&if_t(14), index), Value::Counter32(3));
            mib.insert(row(&if_x(1), index), text(name));
            mib.insert(row(&if_x(6), index), Value::Counter64(octets));
            mib.insert(row(&if_x(15), index), Value::Gauge32(1000));
            mib.insert(row(&if_x(18), index), text(alias));
        }
        mib
    }

    async fn start_agent() -> (Agent, String) {
        let agent = Agent::builder()
            .bind("127.0.0.1:0")
            .community(b"public")
            .usm_user("weirwood", |u| {
                u.auth_priv(
                    AuthProtocol::Sha1,
                    b"secret123",
                    PrivProtocol::Aes128,
                    b"secret123",
                )
            })
            .unwrap()
            .authoritative_engine(
                AuthoritativeEngine::install(generate_engine_id().unwrap(), |_| {
                    Ok::<(), std::convert::Infallible>(())
                })
                .unwrap(),
            )
            .handler(oid!(1, 3, 6), Arc::new(StaticMib(switch_mib())))
            .without_builtin_handlers()
            .allow_all_access()
            .build()
            .await
            .unwrap();
        let address = agent.local_addr().to_string();
        let runner = agent.clone();
        tokio::spawn(async move { runner.run().await });
        (agent, address)
    }

    fn find<'a>(samples: &'a [Sample], metric: &str, if_index: &str) -> Option<&'a Sample> {
        samples.iter().find(|s| {
            s.metric == metric && s.labels.get("ifIndex").map(String::as_str) == Some(if_index)
        })
    }

    async fn collect(address: String, auth: config::SnmpAuth) -> Vec<Sample> {
        let config = config::Snmp { address, auth };
        Scraper::connect(&config, Duration::from_secs(2))
            .await
            .unwrap()
            .collect()
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn collects_scalars_and_tables_over_v2c() {
        let (agent, address) = start_agent().await;
        let samples = collect(
            address,
            config::SnmpAuth::V2c {
                community: "public".to_owned(),
            },
        )
        .await;
        agent.cancel();

        let uptime = samples.iter().find(|s| s.metric == "sysUpTime").unwrap();
        assert_eq!(uptime.value, 123_456.0);

        let info = samples.iter().find(|s| s.metric == "sysInfo").unwrap();
        assert_eq!(info.labels["sysName"], "switch");

        let octets = find(&samples, "ifHCInOctets", "1").unwrap();
        assert_eq!(octets.value, 1_000_000.0);
        assert_eq!(octets.labels["ifName"], "eth0");
        assert_eq!(octets.labels["ifAlias"], "Uplink");

        assert_eq!(find(&samples, "ifOperStatus", "2").unwrap().value, 2.0);
        assert_eq!(find(&samples, "ifHighSpeed", "2").unwrap().value, 1000.0);

        assert!(
            samples
                .iter()
                .all(|s| !s.metric.starts_with("hr") && s.metric != "memAvailReal")
        );
    }

    #[tokio::test]
    async fn collects_over_v3_with_sha_and_aes() {
        let (agent, address) = start_agent().await;
        let samples = collect(
            address,
            config::SnmpAuth::V3 {
                username: "weirwood".to_owned(),
                auth_password: "secret123".to_owned(),
                priv_password: "secret123".to_owned(),
            },
        )
        .await;
        agent.cancel();

        assert_eq!(
            find(&samples, "ifHCInOctets", "1").unwrap().value,
            1_000_000.0
        );
    }

    #[tokio::test]
    async fn fails_with_wrong_v3_password() {
        let (agent, address) = start_agent().await;
        let config = config::Snmp {
            address,
            auth: config::SnmpAuth::V3 {
                username: "weirwood".to_owned(),
                auth_password: "wrong-password".to_owned(),
                priv_password: "wrong-password".to_owned(),
            },
        };
        let result = Scraper::connect(&config, Duration::from_millis(500))
            .await
            .unwrap()
            .collect()
            .await;
        agent.cancel();

        assert!(result.is_err());
    }
}
