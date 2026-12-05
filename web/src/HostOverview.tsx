import { useQuery } from "@tanstack/react-query";
import * as React from "react";

import type { QueryResult } from "./api";
import { ChartCard } from "./ChartCard";
import { DiskUsage } from "./DiskUsage";
import { formatBitRate, formatGiB, formatPercent, formatPercentTick, formatRatio } from "./format";
import {
  cpuChart,
  cpuQuery,
  devicesWithCarrier,
  filesystemQuery,
  filesystems,
  memoryChart,
  memoryQuery,
  type NetworkChartData,
  networkCarrierQuery,
  networkChart,
  networkReceiveQuery,
  networkTransmitQuery,
} from "./metrics";
import { metricQuery, type TimeWindow } from "./queries";
import { ChartGrid, Section } from "./Section";

export interface HostOverviewProps {
  targetId: string;
  window: TimeWindow;
}

export function HostOverview(props: HostOverviewProps) {
  const { targetId, window } = props;

  const cpu = useQuery({ ...metricQuery(targetId, cpuQuery, { window }), select: cpuChart });
  const memory = useQuery({ ...metricQuery(targetId, memoryQuery, { window }), select: memoryChart });
  const carrier = useQuery({
    ...metricQuery(targetId, networkCarrierQuery, { window: { lastSeconds: 300 }, points: 1 }),
    select: devicesWithCarrier,
  });
  const selectNetwork = React.useCallback((result: QueryResult) => networkChart(result, carrier.data), [carrier.data]);
  const received = useQuery({
    ...metricQuery(targetId, networkReceiveQuery, { window }),
    select: selectNetwork,
    enabled: !carrier.isPending,
  });
  const transmitted = useQuery({
    ...metricQuery(targetId, networkTransmitQuery, { window }),
    select: selectNetwork,
    enabled: !carrier.isPending,
  });
  const disks = useQuery({
    ...metricQuery(targetId, filesystemQuery, { window: { lastSeconds: 300 }, points: 1 }),
    select: filesystems,
  });

  return (
    <>
      <ChartGrid>
        <ChartCard
          title="CPU utilization"
          description={() => "Average across all cores"}
          query={cpu}
          formatValue={formatPercent}
          formatTick={formatPercentTick}
        />
        <ChartCard
          title="Memory used"
          description={(chart) => (chart.max === null ? null : `of ${formatGiB(chart.max)}`)}
          query={memory}
          formatValue={formatGiB}
          formatTick={formatGiB}
        />
      </ChartGrid>
      <Section title="Network">
        <ChartGrid>
          <ChartCard
            title="Received"
            description={tailscaleDescription}
            query={received}
            formatValue={formatBitRate}
            formatTick={formatBitRate}
          />
          <ChartCard
            title="Transmitted"
            description={tailscaleDescription}
            query={transmitted}
            formatValue={formatBitRate}
            formatTick={formatBitRate}
          />
        </ChartGrid>
      </Section>
      <Section title="Disk">
        <DiskUsage query={disks} />
      </Section>
    </>
  );
}

function tailscaleDescription(chart: NetworkChartData) {
  return chart.tailscaleShare === null ? null : `Tailscale: ${formatRatio(chart.tailscaleShare)} of physical traffic`;
}
