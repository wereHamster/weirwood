use std::collections::BTreeMap;

#[derive(Debug, PartialEq)]
pub struct Sample {
    pub metric: String,
    pub labels: BTreeMap<String, String>,
    pub value: f64,
}

/// Parses the Prometheus text exposition format into flat samples.
///
/// Comment and metadata lines are skipped, as are malformed lines and NaN values.
pub fn parse(text: &str) -> Vec<Sample> {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .filter_map(parse_line)
        .filter(|sample| !sample.value.is_nan())
        .collect()
}

fn parse_line(line: &str) -> Option<Sample> {
    let name_end = line.find(|c: char| c == '{' || c.is_whitespace())?;
    let (metric, mut rest) = line.split_at(name_end);

    let mut labels = BTreeMap::new();
    if let Some(after_brace) = rest.strip_prefix('{') {
        rest = parse_labels(after_brace, &mut labels)?;
    }

    let value = rest.split_whitespace().next()?.parse().ok()?;

    Some(Sample {
        metric: metric.to_owned(),
        labels,
        value,
    })
}

fn parse_labels<'a>(mut input: &'a str, labels: &mut BTreeMap<String, String>) -> Option<&'a str> {
    loop {
        input = input.trim_start();
        if let Some(rest) = input.strip_prefix('}') {
            return Some(rest);
        }

        let (key, rest) = input.split_once('=')?;
        let rest = rest.trim_start().strip_prefix('"')?;

        let mut value = String::new();
        let mut chars = rest.char_indices();
        let end = loop {
            match chars.next()? {
                (i, '"') => break i,
                (_, '\\') => match chars.next()?.1 {
                    'n' => value.push('\n'),
                    c => value.push(c),
                },
                (_, c) => value.push(c),
            }
        };

        labels.insert(key.trim().to_owned(), value);

        input = rest[end + 1..].trim_start();
        input = input.strip_prefix(',').unwrap_or(input);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_samples() {
        let text = r##"
# HELP node_load1 1m load average.
# TYPE node_load1 gauge
node_load1 0.25
node_network_receive_bytes_total{device="eth0"} 1.234e+06
node_filesystem_avail_bytes{device="/dev/sda1",mountpoint="/"} 42 1700000000000
node_uname_info{release="6.1",version="#1 SMP \"quoted\" \\ end",} 1
go_gc_duration_seconds{quantile="0.5"} NaN
http_request_duration_seconds_bucket{le="+Inf"} 7
"##;

        let samples = parse(text);
        assert_eq!(samples.len(), 5);

        assert_eq!(samples[0].metric, "node_load1");
        assert!(samples[0].labels.is_empty());
        assert_eq!(samples[0].value, 0.25);

        assert_eq!(samples[1].labels["device"], "eth0");
        assert_eq!(samples[1].value, 1_234_000.0);

        assert_eq!(samples[2].labels["mountpoint"], "/");
        assert_eq!(samples[2].value, 42.0);

        assert_eq!(samples[3].labels["version"], r##"#1 SMP "quoted" \ end"##);

        assert_eq!(samples[4].labels["le"], "+Inf");
    }
}
