import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { targetsQuery } from "../queries";
import { defaultRange } from "../ranges";
import { TargetOverviewRow } from "../TargetOverviewRow";
import { TimeRange } from "../TimeRange";
import { groupTargets } from "../targetSections";
import { colors } from "../tokens.stylex";
import { UtilizationLegend } from "../UtilizationStrip";
import { useSettledState } from "../useSettledState";
import { bucketCount } from "../useUtilization";

export const Route = createFileRoute("/")({
  component: OverviewPage,
});

function OverviewPage() {
  const { range = defaultRange } = Route.useSearch();
  const targets = useQuery(targetsQuery);
  const settledState = useSettledState({ busy: targets.isPending, settling: targets.isFetching });

  const groups = groupTargets(targets.data ?? []).filter((group) => group.targets.length > 0);

  return (
    <div {...stylex.props(styles.root)} {...settledState}>
      <header>
        <h1 {...stylex.props(styles.title)}>Overview</h1>
        <p {...stylex.props(styles.meta)}>
          Average utilization per bucket, {bucketCount} buckets across the selected range
        </p>
      </header>
      <div {...stylex.props(styles.controls)}>
        <TimeRange value={range} />
        <UtilizationLegend />
      </div>
      {targets.isError && <p {...stylex.props(styles.error)}>Could not load targets.</p>}
      <div {...stylex.props(styles.columns)}>
        {groups.map((group) => (
          <section key={group.title} {...stylex.props(styles.section)}>
            <h2 {...stylex.props(styles.sectionTitle)}>{group.title}</h2>
            <ul {...stylex.props(styles.list)}>
              {group.targets.map((target) => (
                <TargetOverviewRow key={target.id} target={target} range={range} />
              ))}
            </ul>
          </section>
        ))}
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
  controls: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 16,
  },
  error: {
    color: colors.danger,
  },
  columns: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 1100px)": "repeat(2, minmax(0, 1fr))" },
    alignItems: "start",
    gap: 24,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  sectionTitle: {
    margin: 0,
    fontSize: 18,
    fontWeight: 600,
  },
  list: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
});
