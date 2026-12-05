import type { QueryResult, Target } from "./api";
import type { ChartData } from "./metrics";
import type { MetricQuery } from "./queries";
import type { Utilization } from "./utilization";

/**
 * microvm.nix runs each VM as `microvm@<name>.service` and names its tap interface `microvm-<name>`.
 */
export function vmUnit(target: Target): string {
  return `microvm@${target.name}.service`;
}

export function vmInterface(target: Target): string {
  return `microvm-${target.name}`;
}

function quote(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function vmHost(target: Target, targets: Target[]): Target | undefined {
  const hostName = target.attributes["host.name"];
  return targets.find((t) => t.name === hostName);
}

export function vmStateQuery(target: Target): MetricQuery {
  return { selector: `node_systemd_unit_state{name=${quote(vmUnit(target))}}` };
}

export function vmState(result: QueryResult): string | null {
  const active = result.series.find((s) => (s.points.at(-1)?.[1] ?? 0) >= 1);
  return active?.labels.state ?? null;
}

export function vmActiveQuery(target: Target): MetricQuery {
  return { selector: `node_systemd_unit_state{name=${quote(vmUnit(target))}, state="active"}` };
}

export function vmActive(result: QueryResult): Utilization {
  return {
    from: result.from,
    to: result.to,
    step: result.step,
    points: result.series[0]?.points ?? [],
  };
}

/**
 * The host transmits on the tap what the VM receives, and the other way around.
 */
export function vmTrafficQuery(target: Target): MetricQuery {
  return {
    selector: `{__name__=~"node_network_(receive|transmit)_bytes_total", device=${quote(vmInterface(target))}}`,
    rate: true,
  };
}

export function vmTrafficChart(result: QueryResult): ChartData {
  const points = (name: string) =>
    (result.series.find((s) => s.labels.__name__ === name)?.points ?? []).map(([ts, bytes]): [number, number] => [
      ts,
      bytes * 8,
    ]);

  return {
    from: result.from,
    to: result.to,
    step: result.step,
    max: null,
    series: [
      { key: "received", label: "Received", color: "blue", points: points("node_network_transmit_bytes_total") },
      { key: "transmitted", label: "Transmitted", color: "peach", points: points("node_network_receive_bytes_total") },
    ],
  };
}

export function guestReported(result: QueryResult): boolean {
  return result.series.some((s) => s.points.some(([, value]) => value >= 1));
}
