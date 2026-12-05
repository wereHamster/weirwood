import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type * as React from "react";

import { ChartCard } from "../ChartCard";
import { DiskUsage } from "../DiskUsage";
import { formatBitRate, formatBytes, formatPercent, formatPercentTick, formatRatio } from "../format";
import {
  cpuChart,
  cpuQuery,
  filesystemQuery,
  filesystems,
  memoryChart,
  memoryQuery,
  type NetworkChartData,
  networkChart,
  networkReceiveQuery,
  networkTransmitQuery,
} from "../metrics";
import { metricQuery, targetsQuery } from "../queries";
import { defaultRange } from "../ranges";
import { TimeRange } from "../TimeRange";
import { colors } from "../tokens.stylex";

export const Route = createFileRoute("/targets/$targetId/")({
  component: TargetPage,
});

function TargetPage() {
  const { targetId } = Route.useParams();
  const { range = defaultRange } = Route.useSearch();
  const window = { range };

  const target = useQuery({ ...targetsQuery, select: (targets) => targets.find((t) => t.id === targetId) });
  const cpu = useQuery({ ...metricQuery(targetId, cpuQuery, { window }), select: cpuChart });
  const memory = useQuery({ ...metricQuery(targetId, memoryQuery, { window }), select: memoryChart });
  const received = useQuery({ ...metricQuery(targetId, networkReceiveQuery, { window }), select: networkChart });
  const transmitted = useQuery({ ...metricQuery(targetId, networkTransmitQuery, { window }), select: networkChart });
  const disks = useQuery({
    ...metricQuery(targetId, filesystemQuery, { window: { lastSeconds: 300 }, points: 1 }),
    select: filesystems,
  });

  return (
    <div {...stylex.props(styles.root)}>
      <header>
        <h1 {...stylex.props(styles.title)}>{target.data?.name ?? " "}</h1>
        <p {...stylex.props(styles.meta)}>
          {target.data?.kind}
          {" · "}
          <Link to="/targets/$targetId/series" params={{ targetId }} {...stylex.props(styles.link)}>
            All series
          </Link>
        </p>
      </header>
      <TimeRange value={range} />
      <div {...stylex.props(styles.grid)}>
        <ChartCard
          title="CPU utilization"
          description={() => "Average across all cores"}
          query={cpu}
          formatValue={formatPercent}
          formatTick={formatPercentTick}
        />
        <ChartCard
          title="Memory used"
          description={(chart) => (chart.max === null ? null : `of ${formatBytes(chart.max)}`)}
          query={memory}
          formatValue={formatBytes}
          formatTick={formatBytes}
        />
      </div>
      <Section title="Network">
        <div {...stylex.props(styles.grid)}>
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
        </div>
      </Section>
      <Section title="Disk">
        <DiskUsage query={disks} />
      </Section>
    </div>
  );
}

function tailscaleDescription(chart: NetworkChartData) {
  return chart.tailscaleShare === null ? null : `Tailscale: ${formatRatio(chart.tailscaleShare)} of physical traffic`;
}

export interface SectionProps {
  title: string;

  children?: React.ReactNode;
}

function Section(props: SectionProps) {
  const { title, children } = props;

  return (
    <section {...stylex.props(styles.section)}>
      <h2 {...stylex.props(styles.sectionTitle)}>{title}</h2>
      {children}
    </section>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    maxWidth: 1200,
  },
  title: {
    margin: 0,
    fontSize: 24,
    fontWeight: 600,
  },
  meta: {
    marginBlock: 4,
    color: colors.textMuted,
    fontSize: 14,
  },
  link: {
    color: colors.textMuted,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 1100px)": "repeat(2, minmax(0, 1fr))" },
    gap: 16,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    marginTop: 8,
  },
  sectionTitle: {
    margin: 0,
    fontSize: 18,
    fontWeight: 600,
  },
});
