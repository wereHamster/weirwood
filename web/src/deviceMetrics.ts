import type { QueryResult, Sample } from "./api";
import type { ChartData, ChartSeries } from "./metrics";
import type { MetricQuery } from "./queries";
import { seriesColors } from "./seriesColors";

function latest(result: QueryResult, name: string) {
  return result.series.find((s) => s.labels.__name__ === name);
}

export const deviceInfoQuery: MetricQuery = {
  selector: '{__name__=~"sysInfo|sysUpTime|hrSystemUptime"}',
};

export interface DeviceInfo {
  description: string | null;
  uptimeSeconds: number | null;
}

export function deviceInfo(result: QueryResult): DeviceInfo {
  const ticks = (latest(result, "hrSystemUptime") ?? latest(result, "sysUpTime"))?.points.at(-1)?.[1];
  return {
    description: latest(result, "sysInfo")?.labels.sysDescr ?? null,
    uptimeSeconds: ticks === undefined ? null : ticks / 100,
  };
}

export const deviceCpuRawQuery: MetricQuery = {
  selector: '{__name__=~"ssCpuRaw(User|Nice|System|Idle|Wait)"}',
  rate: true,
  agg: "sum",
  by: ["__name__"],
};

export const deviceCpuLoadQuery: MetricQuery = {
  selector: "hrProcessorLoad",
  agg: "avg",
};

/**
 * Prefers the UCD-SNMP tick counters and falls back to HOST-RESOURCES processor load,
 * since devices implement either or both. On Linux, net-snmp already includes interrupt
 * and softirq time in `ssCpuRawSystem`, so those counters are left out of the total.
 */
export function deviceCpuChart(raw: QueryResult, load: QueryResult | undefined): ChartData {
  const window = { from: raw.from, to: raw.to, step: raw.step };

  const total = new Map<number, number>();
  for (const series of raw.series) {
    for (const [ts, value] of series.points) {
      total.set(ts, (total.get(ts) ?? 0) + value);
    }
  }
  const idle = new Map(latest(raw, "ssCpuRawIdle")?.points ?? []);

  let points: Sample[] = [...total]
    .flatMap(([ts, sum]): Sample[] => {
      const idleValue = idle.get(ts);
      return idleValue === undefined || sum <= 0 ? [] : [[ts, Math.min(100, Math.max(0, 100 * (1 - idleValue / sum)))]];
    })
    .sort((a, b) => a[0] - b[0]);

  if (points.length === 0 && load) {
    points = load.series[0]?.points ?? [];
  }

  return { ...window, max: 100, series: [{ key: "cpu", label: "CPU", color: "blue", points }] };
}

export const deviceMemoryQuery: MetricQuery = {
  selector: '{__name__=~"mem(TotalReal|AvailReal)"}',
  agg: "sum",
  by: ["__name__"],
};

const kibibytesPerGibibyte = 1024 ** 2;

export function deviceMemoryChart(result: QueryResult): ChartData {
  const total = latest(result, "memTotalReal")?.points ?? [];
  const available = new Map(latest(result, "memAvailReal")?.points ?? []);

  const points = total.flatMap(([ts, value]): Sample[] => {
    const free = available.get(ts);
    return free === undefined ? [] : [[ts, (value - free) / kibibytesPerGibibyte]];
  });
  const lastTotal = total.at(-1)?.[1];

  return {
    from: result.from,
    to: result.to,
    step: result.step,
    max: lastTotal === undefined ? null : lastTotal / kibibytesPerGibibyte,
    series: [{ key: "memory", label: "Memory", color: "peach", points }],
  };
}

export const portStatusQuery: MetricQuery = {
  selector: '{__name__=~"ifOperStatus|ifHighSpeed|ifType"}',
};

export interface Port {
  index: string;
  name: string;
  label: string;
  up: boolean;
  speedMbps: number | null;
}

const ethernetCsmacd = 6;
const virtualInterface = /[.:]|^(lo|br|bond|switch|dummy|gre|erspan|mld|veth|ip6|sit|teql)|ap\d+$/;

/**
 * Linux-based devices list bridges, VLAN sub-interfaces, tunnels and per-SSID
 * interfaces alongside their physical ports; only Ethernet ports and Wi-Fi radios are kept.
 */
function isPhysicalPort(name: string, type: number | undefined): boolean {
  return /^wifi\d+$/.test(name) || (type === ethernetCsmacd && !virtualInterface.test(name));
}

export function ports(result: QueryResult): Port[] {
  const byIndex = new Map<string, { labels: Record<string, string>; values: Record<string, number> }>();
  for (const series of result.series) {
    const index = series.labels.ifIndex;
    const value = series.points.at(-1)?.[1];
    if (index === undefined || value === undefined) {
      continue;
    }
    const entry = byIndex.get(index) ?? { labels: series.labels, values: {} };
    entry.values[series.labels.__name__ ?? ""] = value;
    byIndex.set(index, entry);
  }

  return [...byIndex]
    .flatMap(([index, { labels, values }]): Port[] => {
      const name = labels.ifName || labels.ifDescr || index;
      if (!isPhysicalPort(name, values.ifType)) {
        return [];
      }
      const alias = labels.ifAlias ?? "";
      const speed = values.ifHighSpeed;
      return [
        {
          index,
          name,
          label: alias !== "" && alias !== name ? alias : name,
          up: values.ifOperStatus === 1,
          speedMbps: speed === undefined || speed === 0 ? null : speed,
        },
      ];
    })
    .sort((a, b) => Number(a.index) - Number(b.index));
}

export const portReceiveQuery: MetricQuery = { selector: "ifHCInOctets", rate: true };
export const portTransmitQuery: MetricQuery = { selector: "ifHCOutOctets", rate: true };

/**
 * Traffic of physical ports that are up, keyed by `ifIndex`. Ports without
 * traffic in the window are left out.
 */
export function portTrafficChart(result: QueryResult, portList: Port[] | undefined): ChartData {
  const upPorts = (portList ?? []).filter((port) => port.up);
  const series = upPorts.flatMap((port, i): ChartSeries[] => {
    const points = result.series.find((s) => s.labels.ifIndex === port.index)?.points ?? [];
    if (!points.some(([, value]) => value > 0)) {
      return [];
    }
    return [
      {
        key: port.index,
        label: port.label,
        color: seriesColors[i % seriesColors.length] ?? "blue",
        points: points.map(([ts, bytes]) => [ts, bytes * 8]),
      },
    ];
  });

  return { from: result.from, to: result.to, step: result.step, max: null, series };
}
