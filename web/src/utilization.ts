import type { QueryResult, Sample } from "./api";
import type { Port } from "./deviceMetrics";
import { type ChartData, filesystemQuery } from "./metrics";
import type { MetricQuery } from "./queries";

/**
 * Utilization as a ratio between 0 and 1 per bucket.
 */
export interface Utilization {
  from: number;
  to: number;
  step: number;
  points: Sample[];
}

function windowOf(result: { from: number; to: number; step: number }) {
  return { from: result.from, to: result.to, step: result.step };
}

export function fromPercentChart(chart: ChartData): Utilization {
  return { ...windowOf(chart), points: (chart.series[0]?.points ?? []).map(([ts, value]) => [ts, value / 100]) };
}

export function fromCapacityChart(chart: ChartData): Utilization {
  const max = chart.max;
  const points = chart.series[0]?.points ?? [];
  return { ...windowOf(chart), points: max ? points.map(([ts, value]) => [ts, value / max]) : [] };
}

function maxPerTimestamp(series: Sample[][]): Sample[] {
  const max = new Map<number, number>();
  for (const points of series) {
    for (const [ts, value] of points) {
      max.set(ts, Math.max(max.get(ts) ?? 0, value));
    }
  }
  return [...max].sort((a, b) => a[0] - b[0]);
}

export const diskUtilizationQuery: MetricQuery = filesystemQuery;

/**
 * The fullest filesystem in each bucket.
 */
export function diskUtilization(result: QueryResult): Utilization {
  const byMount = new Map<string, { size: Map<number, number>; available: Map<number, number> }>();
  for (const series of result.series) {
    const mountpoint = series.labels.mountpoint ?? "";
    const entry = byMount.get(mountpoint) ?? { size: new Map(), available: new Map() };
    const target = series.labels.__name__ === "node_filesystem_size_bytes" ? entry.size : entry.available;
    for (const [ts, value] of series.points) {
      target.set(ts, value);
    }
    byMount.set(mountpoint, entry);
  }

  const ratios = [...byMount.values()].map(({ size, available }) =>
    [...size].flatMap(([ts, total]): Sample[] => {
      const free = available.get(ts);
      return free === undefined || total <= 0 ? [] : [[ts, (total - free) / total]];
    }),
  );
  return { ...windowOf(result), points: maxPerTimestamp(ratios) };
}

const physicalInterfaces = "en.*|eth.*|wl.*";

export const hostLinkRateQuery: MetricQuery = {
  selector: `{__name__=~"node_network_(receive|transmit)_bytes_total", device=~"${physicalInterfaces}"}`,
  rate: true,
};

export const hostLinkSpeedQuery: MetricQuery = {
  selector: `node_network_speed_bytes{device=~"${physicalInterfaces}"}`,
};

export function linkSpeeds(result: QueryResult): Map<string, number> {
  return new Map(
    result.series.flatMap((s): [string, number][] => {
      const speed = s.points.at(-1)?.[1];
      return speed !== undefined && speed > 0 ? [[s.labels.device ?? "", speed]] : [];
    }),
  );
}

/**
 * The busiest direction of the busiest interface in each bucket, relative to its
 * negotiated link speed. Interfaces without a known speed are ignored.
 */
export function hostLinkUtilization(rates: QueryResult, speeds: Map<string, number> | undefined): Utilization {
  const series = rates.series.flatMap((s) => {
    const speed = speeds?.get(s.labels.device ?? "");
    return speed ? [s.points.map(([ts, rate]): Sample => [ts, rate / speed])] : [];
  });
  return { ...windowOf(rates), points: maxPerTimestamp(series) };
}

export const portRateQuery: MetricQuery = {
  selector: '{__name__=~"ifHC(In|Out)Octets"}',
  rate: true,
};

export function portUtilization(rates: QueryResult, ports: Port[] | undefined): Utilization {
  const speeds = new Map(
    (ports ?? []).flatMap((port): [string, number][] =>
      port.up && port.speedMbps ? [[port.index, (port.speedMbps * 1e6) / 8]] : [],
    ),
  );
  const series = rates.series.flatMap((s) => {
    const speed = speeds.get(s.labels.ifIndex ?? "");
    return speed ? [s.points.map(([ts, rate]): Sample => [ts, rate / speed])] : [];
  });
  return { ...windowOf(rates), points: maxPerTimestamp(series) };
}

export const upQuery: MetricQuery = { selector: "up" };

export function isUp(result: QueryResult): boolean | null {
  const value = result.series[0]?.points.at(-1)?.[1];
  return value === undefined ? null : value >= 1;
}
