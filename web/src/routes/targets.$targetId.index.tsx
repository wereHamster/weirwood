import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { ChartCard } from "../ChartCard";
import { formatBytes, formatPercent, formatPercentTick } from "../format";
import { chartQuery, targetsQuery } from "../queries";
import { defaultRange } from "../ranges";
import { TimeRange } from "../TimeRange";
import { colors } from "../tokens.stylex";

export const Route = createFileRoute("/targets/$targetId/")({
  component: TargetPage,
});

function TargetPage() {
  const { targetId } = Route.useParams();
  const { range = defaultRange } = Route.useSearch();

  const target = useQuery({ ...targetsQuery, select: (targets) => targets.find((t) => t.id === targetId) });
  const cpu = useQuery(chartQuery(targetId, "cpu", range));
  const memory = useQuery(chartQuery(targetId, "memory", range));

  return (
    <div {...stylex.props(styles.root)}>
      <header {...stylex.props(styles.header)}>
        <div>
          <h1 {...stylex.props(styles.title)}>{target.data?.name ?? " "}</h1>
          <p {...stylex.props(styles.meta)}>
            {target.data?.kind}
            {" · "}
            <Link to="/targets/$targetId/series" params={{ targetId }} {...stylex.props(styles.link)}>
              All series
            </Link>
          </p>
        </div>
      </header>
      <TimeRange value={range} />
      <div {...stylex.props(styles.charts)}>
        <ChartCard
          title="CPU utilization"
          description={() => "Average across all cores"}
          query={cpu}
          color="blue"
          formatValue={formatPercent}
          formatTick={formatPercentTick}
        />
        <ChartCard
          title="Memory used"
          description={(chart) => (chart.max === null ? null : `of ${formatBytes(chart.max)}`)}
          query={memory}
          color="peach"
          formatValue={formatBytes}
          formatTick={formatBytes}
        />
      </div>
    </div>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    maxWidth: 1200,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-end",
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
  charts: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 1100px)": "repeat(2, minmax(0, 1fr))" },
    gap: 16,
  },
});
