import type { QueryResult, Sample } from "./api";
import type { MetricQuery } from "./queries";
import { type SeriesColor, seriesColors } from "./seriesColors";

export interface ChartSeries {
  key: string;
  label: string;
  color: SeriesColor;
  points: Sample[];
}

export interface ChartData {
  from: number;
  to: number;
  step: number;
  max: number | null;
  series: ChartSeries[];
}

function byTimestamp(points: Sample[]): Map<number, number> {
  return new Map(points);
}

function seriesBy(result: QueryResult, label: string, value: string): Sample[] {
  return result.series.find((s) => s.labels[label] === value)?.points ?? [];
}

export const cpuQuery: MetricQuery = {
  selector: "node_cpu_seconds_total",
  rate: true,
  agg: "sum",
  by: ["mode"],
};

export function cpuChart(result: QueryResult): ChartData {
  const total = new Map<number, number>();
  for (const series of result.series) {
    for (const [ts, value] of series.points) {
      total.set(ts, (total.get(ts) ?? 0) + value);
    }
  }
  const idle = byTimestamp(seriesBy(result, "mode", "idle"));

  const points: Sample[] = [];
  for (const [ts, sum] of total) {
    const idleValue = idle.get(ts);
    if (idleValue !== undefined && sum > 0) {
      points.push([ts, Math.min(100, Math.max(0, 100 * (1 - idleValue / sum)))]);
    }
  }
  points.sort((a, b) => a[0] - b[0]);

  return { ...window(result), max: 100, series: [{ key: "cpu", label: "CPU", color: "blue", points }] };
}

export const memoryQuery: MetricQuery = {
  selector: '{__name__=~"node_memory_(MemTotal|MemAvailable)_bytes"}',
  agg: "sum",
  by: ["__name__"],
};

const gibibyte = 1024 ** 3;

export function memoryChart(result: QueryResult): ChartData {
  const total = seriesBy(result, "__name__", "node_memory_MemTotal_bytes");
  const available = byTimestamp(seriesBy(result, "__name__", "node_memory_MemAvailable_bytes"));

  const points: Sample[] = total.flatMap(([ts, value]): Sample[] => {
    const free = available.get(ts);
    return free === undefined ? [] : [[ts, (value - free) / gibibyte]];
  });

  const lastTotal = total.at(-1)?.[1];

  return {
    ...window(result),
    max: lastTotal === undefined ? null : lastTotal / gibibyte,
    series: [{ key: "memory", label: "Memory", color: "peach", points }],
  };
}

const interfacePattern = "en.*|eth.*|wl.*|tailscale.*";

function isTailscale(device: string): boolean {
  return device.startsWith("tailscale");
}

export const networkCarrierQuery: MetricQuery = {
  selector: `node_network_carrier{device=~"${interfacePattern}"}`,
};

/**
 * Undefined when the exporter does not report carrier state at all, e.g. without the netclass collector.
 */
export function devicesWithCarrier(result: QueryResult): string[] | undefined {
  if (result.series.length === 0) {
    return undefined;
  }
  return result.series
    .filter((s) => (s.points.at(-1)?.[1] ?? 0) >= 1)
    .map((s) => s.labels.device ?? "")
    .filter((device) => device !== "")
    .sort();
}

export const networkReceiveQuery: MetricQuery = {
  selector: `node_network_receive_bytes_total{device=~"${interfacePattern}"}`,
  rate: true,
  agg: "sum",
  by: ["device"],
};

export const networkTransmitQuery: MetricQuery = {
  ...networkReceiveQuery,
  selector: `node_network_transmit_bytes_total{device=~"${interfacePattern}"}`,
};

export interface NetworkChartData extends ChartData {
  /**
   * Traffic on Tailscale interfaces as a share of traffic on physical interfaces, over the whole window.
   */
  tailscaleShare: number | null;
}

const tailscaleColor: SeriesColor = "magenta";
const physicalColors = seriesColors.filter((color) => color !== tailscaleColor);

/**
 * Without `carrier`, interfaces that had no traffic in the window are hidden instead.
 */
export function networkChart(result: QueryResult, carrier?: string[]): NetworkChartData {
  const active = result.series
    .filter((s) => (carrier ? carrier.includes(s.labels.device ?? "") : s.points.some(([, value]) => value > 0)))
    .map((s) => ({ device: s.labels.device ?? "", points: s.points }))
    .sort((a, b) => Number(isTailscale(a.device)) - Number(isTailscale(b.device)) || a.device.localeCompare(b.device));

  let physicalIndex = 0;
  const series = active.map(({ device, points }): ChartSeries => {
    const color = isTailscale(device)
      ? tailscaleColor
      : (physicalColors[physicalIndex++ % physicalColors.length] ?? "blue");
    return { key: device, label: device, color, points: points.map(([ts, bytes]) => [ts, bytes * 8]) };
  });

  const volume = (s: ChartSeries) => s.points.reduce((sum, [, value]) => sum + value, 0);
  const physical = series.filter((s) => !isTailscale(s.key)).reduce((sum, s) => sum + volume(s), 0);
  const tailscale = series.filter((s) => isTailscale(s.key)).reduce((sum, s) => sum + volume(s), 0);

  return {
    ...window(result),
    max: null,
    series,
    tailscaleShare: physical > 0 ? tailscale / physical : null,
  };
}

export const filesystemQuery: MetricQuery = {
  selector: '{__name__=~"node_filesystem_(size|avail)_bytes", mountpoint!~"/(run|dev|sys|proc|nix/store)(/.*)?"}',
};

export interface Filesystem {
  key: string;
  mountpoint: string;
  otherMountpoints: string[];
  fstype: string;
  size: number;
  available: number;
  usedRatio: number;
}

export function filesystems(result: QueryResult): Filesystem[] {
  const byMount = new Map<string, { device: string; fstype: string; size?: number; available?: number }>();
  for (const series of result.series) {
    const { mountpoint = "", device = "", fstype = "", __name__: name } = series.labels;
    const value = series.points.at(-1)?.[1];
    const entry = byMount.get(mountpoint) ?? { device, fstype };
    if (name === "node_filesystem_size_bytes") {
      entry.size = value;
    } else {
      entry.available = value;
    }
    byMount.set(mountpoint, entry);
  }

  const byDevice = new Map<string, Filesystem>();
  for (const [mountpoint, { device, fstype, size, available }] of byMount) {
    if (size === undefined || available === undefined || size <= 0) {
      continue;
    }
    const key = fstype === "tmpfs" ? `tmpfs:${mountpoint}` : device;
    const existing = byDevice.get(key);
    if (existing) {
      const [primary, other] =
        mountpoint.length < existing.mountpoint.length
          ? [mountpoint, existing.mountpoint]
          : [existing.mountpoint, mountpoint];
      existing.mountpoint = primary;
      existing.otherMountpoints = [...existing.otherMountpoints, other].sort();
      continue;
    }
    byDevice.set(key, {
      key,
      mountpoint,
      otherMountpoints: [],
      fstype,
      size,
      available,
      usedRatio: (size - available) / size,
    });
  }

  return [...byDevice.values()].sort((a, b) => a.mountpoint.localeCompare(b.mountpoint));
}

function window(result: QueryResult) {
  return { from: result.from, to: result.to, step: result.step };
}

export const hostSpecsQuery: MetricQuery = {
  selector: '{__name__=~"node_cpu_seconds_total|node_memory_MemTotal_bytes", mode=~"idle|"}',
};

export interface HostSpecs {
  cpus: number | null;
  memoryGiB: number | null;
}

export function hostSpecs(result: QueryResult): HostSpecs {
  const cpus = result.series.filter((s) => s.labels.__name__ === "node_cpu_seconds_total").length;
  const memory = result.series.find((s) => s.labels.__name__ === "node_memory_MemTotal_bytes")?.points.at(-1)?.[1];
  return { cpus: cpus > 0 ? cpus : null, memoryGiB: memory === undefined ? null : memory / 2 ** 30 };
}
