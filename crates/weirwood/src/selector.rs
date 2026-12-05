use std::collections::BTreeMap;

use regex::Regex;

pub const NAME_LABEL: &str = "__name__";

#[derive(Debug)]
pub struct Selector {
    pub metric: Option<String>,
    matchers: Vec<Matcher>,
}

#[derive(Debug)]
struct Matcher {
    label: String,
    op: Op,
}

#[derive(Debug)]
enum Op {
    Eq(String),
    Ne(String),
    Re(Regex),
    Nre(Regex),
}

impl Selector {
    /// Label sets must include the metric name under [`NAME_LABEL`].
    /// A missing label matches as the empty string, as in Prometheus.
    pub fn matches(&self, labels: &BTreeMap<String, String>) -> bool {
        self.matchers.iter().all(|matcher| {
            let value = labels.get(&matcher.label).map_or("", String::as_str);
            match &matcher.op {
                Op::Eq(expected) => value == expected,
                Op::Ne(expected) => value != expected,
                Op::Re(regex) => regex.is_match(value),
                Op::Nre(regex) => !regex.is_match(value),
            }
        })
    }
}

impl std::str::FromStr for Selector {
    type Err = String;

    /// Parses a Prometheus series selector such as `metric{label="value",other=~"re.*"}`.
    fn from_str(input: &str) -> Result<Self, String> {
        let input = input.trim();
        let name_end = input.find('{').unwrap_or(input.len());
        let name = input[..name_end].trim();

        let mut matchers = Vec::new();
        if !name.is_empty() {
            if !is_valid_name(name) {
                return Err(format!("invalid metric name `{name}`"));
            }
            matchers.push(Matcher {
                label: NAME_LABEL.to_owned(),
                op: Op::Eq(name.to_owned()),
            });
        }

        let mut rest = &input[name_end..];
        if let Some(body) = rest.strip_prefix('{') {
            rest = body;
            loop {
                rest = rest.trim_start();
                if let Some(after) = rest.strip_prefix('}') {
                    rest = after;
                    break;
                }

                let label_end = rest
                    .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
                    .ok_or("unterminated selector")?;
                let label = &rest[..label_end];
                if label.is_empty() {
                    return Err("expected a label name".to_owned());
                }
                rest = rest[label_end..].trim_start();

                let (op, after) = ["=~", "!~", "!=", "="]
                    .iter()
                    .find_map(|op| rest.strip_prefix(op).map(|after| (*op, after)))
                    .ok_or_else(|| format!("expected an operator after `{label}`"))?;
                let (value, after) = parse_string(after.trim_start())?;
                rest = after.trim_start();

                let op = match op {
                    "=" => Op::Eq(value),
                    "!=" => Op::Ne(value),
                    "=~" => Op::Re(anchored(&value)?),
                    _ => Op::Nre(anchored(&value)?),
                };
                matchers.push(Matcher {
                    label: label.to_owned(),
                    op,
                });

                rest = rest.strip_prefix(',').unwrap_or(rest);
            }
        }

        if !rest.trim().is_empty() {
            return Err(format!("unexpected input `{}`", rest.trim()));
        }
        if matchers.is_empty() {
            return Err("selector must name a metric or contain a matcher".to_owned());
        }

        let metric = matchers
            .iter()
            .find_map(|m| match (&m.op, m.label == NAME_LABEL) {
                (Op::Eq(name), true) => Some(name.clone()),
                _ => None,
            });

        Ok(Self { metric, matchers })
    }
}

fn is_valid_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_' || c == ':')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == ':')
}

fn anchored(pattern: &str) -> Result<Regex, String> {
    Regex::new(&format!("^(?:{pattern})$")).map_err(|err| err.to_string())
}

fn parse_string(input: &str) -> Result<(String, &str), String> {
    let body = input.strip_prefix('"').ok_or("expected a quoted value")?;
    let mut value = String::new();
    let mut chars = body.char_indices();
    while let Some((i, c)) = chars.next() {
        match c {
            '"' => return Ok((value, &body[i + 1..])),
            '\\' => match chars.next().ok_or("unterminated string")?.1 {
                'n' => value.push('\n'),
                c => value.push(c),
            },
            c => value.push(c),
        }
    }
    Err("unterminated string".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn labels(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect()
    }

    #[test]
    fn matches_name_and_labels() {
        let selector: Selector =
            r#"node_network_receive_bytes_total{device=~"en.*|tailscale0", device!="eno3"}"#
                .parse()
                .unwrap();
        assert_eq!(
            selector.metric.as_deref(),
            Some("node_network_receive_bytes_total")
        );

        let series = |device| {
            labels(&[
                (NAME_LABEL, "node_network_receive_bytes_total"),
                ("device", device),
            ])
        };
        assert!(selector.matches(&series("enp1s0")));
        assert!(selector.matches(&series("tailscale0")));
        assert!(!selector.matches(&series("eno3")));
        assert!(!selector.matches(&series("microbr")));
        assert!(!selector.matches(&series("xenp1s0")));
    }

    #[test]
    fn selects_by_name_regex() {
        let selector: Selector = r#"{__name__=~"node_memory_(MemTotal|MemAvailable)_bytes"}"#
            .parse()
            .unwrap();
        assert_eq!(selector.metric, None);
        assert!(selector.matches(&labels(&[(NAME_LABEL, "node_memory_MemTotal_bytes")])));
        assert!(!selector.matches(&labels(&[(NAME_LABEL, "node_memory_Cached_bytes")])));
    }

    #[test]
    fn rejects_malformed_selectors() {
        for input in [
            "",
            "{}",
            "1metric",
            r#"m{a="b""#,
            r#"m{a~"b"}"#,
            r#"m{a=~"("}"#,
            "m} x",
        ] {
            assert!(input.parse::<Selector>().is_err(), "{input}");
        }
    }
}
