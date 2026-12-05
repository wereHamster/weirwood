import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import * as React from "react";

import type { QueryResult, Target } from "./api";
import {
  deviceCpuChart,
  deviceCpuLoadQuery,
  deviceCpuRawQuery,
  deviceMemoryChart,
  deviceMemoryQuery,
  portStatusQuery,
  ports,
} from "./deviceMetrics";
import { cpuChart, cpuQuery, memoryChart, memoryQuery } from "./metrics";
import { metricQuery } from "./queries";
import type { RangeKey } from "./ranges";
import {
  diskUtilization,
  diskUtilizationQuery,
  fromCapacityChart,
  fromPercentChart,
  hostLinkRateQuery,
  hostLinkSpeedQuery,
  hostLinkUtilization,
  linkSpeeds,
  portRateQuery,
  portUtilization,
  type Utilization,
} from "./utilization";
import { vmActive, vmActiveQuery } from "./vmMetrics";

export const bucketCount = 60;

export type StripKind = "cpu" | "memory" | "disk" | "link" | "state";

export interface Strip {
  kind: StripKind;
  label: string;
  query: UseQueryResult<Utilization>;
}

const snapshot = { window: { lastSeconds: 300 }, points: 1 } as const;

const selectHostCpu = (result: QueryResult) => fromPercentChart(cpuChart(result));
const selectHostMemory = (result: QueryResult) => fromCapacityChart(memoryChart(result));
const selectDeviceMemory = (result: QueryResult) => fromCapacityChart(deviceMemoryChart(result));

function useCpuAndMemory(targetId: string, range: RangeKey, network: boolean) {
  const options = { window: { range }, points: bucketCount };

  const load = useQuery({ ...metricQuery(targetId, deviceCpuLoadQuery, options), enabled: network });
  const selectDeviceCpu = React.useCallback(
    (raw: QueryResult) => fromPercentChart(deviceCpuChart(raw, load.data)),
    [load.data],
  );
  const cpu = useQuery({
    ...metricQuery(targetId, network ? deviceCpuRawQuery : cpuQuery, options),
    select: network ? selectDeviceCpu : selectHostCpu,
    enabled: !network || !load.isPending,
  });
  const memory = useQuery({
    ...metricQuery(targetId, network ? deviceMemoryQuery : memoryQuery, options),
    select: network ? selectDeviceMemory : selectHostMemory,
  });

  return { cpu, memory };
}

export function useHostStrips(targetId: string, range: RangeKey): Strip[] {
  const options = { window: { range }, points: bucketCount };
  const { cpu, memory } = useCpuAndMemory(targetId, range, false);

  const disk = useQuery({ ...metricQuery(targetId, diskUtilizationQuery, options), select: diskUtilization });
  const speeds = useQuery({ ...metricQuery(targetId, hostLinkSpeedQuery, snapshot), select: linkSpeeds });
  const selectLink = React.useCallback(
    (result: QueryResult) => hostLinkUtilization(result, speeds.data),
    [speeds.data],
  );
  const link = useQuery({
    ...metricQuery(targetId, hostLinkRateQuery, options),
    select: selectLink,
    enabled: !speeds.isPending,
  });

  return [
    { kind: "cpu", label: "CPU", query: cpu },
    { kind: "memory", label: "Memory", query: memory },
    { kind: "disk", label: "Disk", query: disk },
    { kind: "link", label: "Network", query: link },
  ];
}

export function useDeviceStrips(targetId: string, range: RangeKey): Strip[] {
  const options = { window: { range }, points: bucketCount };
  const { cpu, memory } = useCpuAndMemory(targetId, range, true);

  const portList = useQuery({ ...metricQuery(targetId, portStatusQuery, snapshot), select: ports });
  const selectPorts = React.useCallback(
    (result: QueryResult) => portUtilization(result, portList.data),
    [portList.data],
  );
  const link = useQuery({
    ...metricQuery(targetId, portRateQuery, options),
    select: selectPorts,
    enabled: !portList.isPending,
  });

  return [
    { kind: "cpu", label: "CPU", query: cpu },
    { kind: "memory", label: "Memory", query: memory },
    { kind: "link", label: "Ports", query: link },
  ];
}

export function useVmStrips(target: Target, host: Target | undefined, range: RangeKey): Strip[] {
  const state = useQuery({
    ...metricQuery(host?.id ?? "", vmActiveQuery(target), { window: { range }, points: bucketCount }),
    select: vmActive,
    enabled: host !== undefined,
  });

  return [{ kind: "state", label: "State", query: state }];
}
