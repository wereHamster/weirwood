import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import * as React from "react";

import type { QueryResult } from "./api";
import { ChartCard } from "./ChartCard";
import {
  deviceCpuChart,
  deviceCpuLoadQuery,
  deviceCpuRawQuery,
  deviceInfo,
  deviceInfoQuery,
  deviceMemoryChart,
  deviceMemoryQuery,
  portReceiveQuery,
  portStatusQuery,
  ports,
  portTrafficChart,
  portTransmitQuery,
} from "./deviceMetrics";
import { formatBitRate, formatDuration, formatGiB, formatPercent, formatPercentTick } from "./format";
import { PortTable } from "./PortTable";
import { metricQuery, type TimeWindow } from "./queries";
import { ChartGrid, Section } from "./Section";
import { colors } from "./tokens.stylex";

const snapshot = { window: { lastSeconds: 300 }, points: 1 } as const;

export interface NetworkDeviceOverviewProps {
  targetId: string;
  window: TimeWindow;
}

export function NetworkDeviceOverview(props: NetworkDeviceOverviewProps) {
  const { targetId, window } = props;

  const info = useQuery({ ...metricQuery(targetId, deviceInfoQuery, snapshot), select: deviceInfo });

  const load = useQuery(metricQuery(targetId, deviceCpuLoadQuery, { window }));
  const selectCpu = React.useCallback((raw: QueryResult) => deviceCpuChart(raw, load.data), [load.data]);
  const cpu = useQuery({
    ...metricQuery(targetId, deviceCpuRawQuery, { window }),
    select: selectCpu,
    enabled: !load.isPending,
  });
  const memory = useQuery({ ...metricQuery(targetId, deviceMemoryQuery, { window }), select: deviceMemoryChart });

  const portList = useQuery({ ...metricQuery(targetId, portStatusQuery, snapshot), select: ports });
  const selectTraffic = React.useCallback(
    (result: QueryResult) => portTrafficChart(result, portList.data),
    [portList.data],
  );
  const received = useQuery({
    ...metricQuery(targetId, portReceiveQuery, { window }),
    select: selectTraffic,
    enabled: !portList.isPending,
  });
  const transmitted = useQuery({
    ...metricQuery(targetId, portTransmitQuery, { window }),
    select: selectTraffic,
    enabled: !portList.isPending,
  });

  const { description, uptimeSeconds } = info.data ?? { description: null, uptimeSeconds: null };

  return (
    <>
      {(description || uptimeSeconds !== null) && (
        <p {...stylex.props(styles.info)}>
          {description}
          {description && uptimeSeconds !== null && " · "}
          {uptimeSeconds !== null && `up ${formatDuration(uptimeSeconds)}`}
        </p>
      )}
      <ChartGrid>
        <ChartCard title="CPU utilization" query={cpu} formatValue={formatPercent} formatTick={formatPercentTick} />
        <ChartCard
          title="Memory used"
          description={(chart) => (chart.max === null ? null : `of ${formatGiB(chart.max)}`)}
          query={memory}
          formatValue={formatGiB}
          formatTick={formatGiB}
        />
      </ChartGrid>
      <Section title="Ports">
        <ChartGrid>
          <ChartCard title="Received" query={received} formatValue={formatBitRate} formatTick={formatBitRate} />
          <ChartCard title="Transmitted" query={transmitted} formatValue={formatBitRate} formatTick={formatBitRate} />
        </ChartGrid>
        <PortTable query={portList} received={received.data} transmitted={transmitted.data} />
      </Section>
    </>
  );
}

const styles = stylex.create({
  info: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 14,
  },
});
