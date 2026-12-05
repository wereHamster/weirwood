import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type { Target } from "./api";
import { metricQuery, targetsQuery } from "./queries";
import type { RangeKey } from "./ranges";
import { colors, statusColors } from "./tokens.stylex";
import { UtilizationStrip } from "./UtilizationStrip";
import { useDeviceStrips, useHostStrips, useVmStrips } from "./useUtilization";
import { isUp, upQuery } from "./utilization";
import { vmHost } from "./vmMetrics";

export interface TargetOverviewRowProps {
  target: Target;
  range: RangeKey;
}

export function TargetOverviewRow(props: TargetOverviewRowProps) {
  const { target, range } = props;

  if (target.kind === "network") {
    return <DeviceRow target={target} range={range} />;
  }
  if (target.attributes["host.name"] !== undefined) {
    return <VmRow target={target} range={range} />;
  }
  return <HostRow target={target} range={range} />;
}

function HostRow(props: TargetOverviewRowProps) {
  const { target, range } = props;
  const strips = useHostStrips(target.id, range);
  return <Row target={target} strips={strips} />;
}

function DeviceRow(props: TargetOverviewRowProps) {
  const { target, range } = props;
  const strips = useDeviceStrips(target.id, range);
  return <Row target={target} strips={strips} />;
}

function VmRow(props: TargetOverviewRowProps) {
  const { target, range } = props;
  const targets = useQuery(targetsQuery);
  const host = vmHost(target, targets.data ?? []);
  const strips = useVmStrips(target, host, range);
  return <Row target={target} strips={strips} reportsUp={false} />;
}

export interface RowProps {
  target: Target;
  strips: ReturnType<typeof useHostStrips>;
  /**
   * Whether the target is scraped itself and therefore reports `up`.
   *
   * @defaultValue true
   */
  reportsUp?: boolean;
}

function Row(props: RowProps) {
  const { target, strips, reportsUp = true } = props;

  const up = useQuery({
    ...metricQuery(target.id, upQuery, { window: { lastSeconds: 120 }, points: 1 }),
    select: isUp,
    enabled: reportsUp,
  });

  return (
    <li {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.header)}>
        <Link to="/targets/$targetId" params={{ targetId: target.id }} search={true} {...stylex.props(styles.name)}>
          {target.name}
        </Link>
        {up.data === false && (
          <span {...stylex.props(styles.unreachable)}>
            <span aria-hidden="true" {...stylex.props(styles.icon)}>
              ●
            </span>
            Unreachable
          </span>
        )}
        {up.data === null && <span {...stylex.props(styles.stale)}>No recent data</span>}
      </div>
      <div {...stylex.props(styles.strips)}>
        {strips.map((strip) => (
          <UtilizationStrip key={strip.kind} strip={strip} />
        ))}
      </div>
    </li>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    paddingBlock: 12,
    paddingInline: 16,
    borderBottomWidth: { default: 1, ":last-child": 0 },
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  header: {
    display: "flex",
    gap: 8,
    alignItems: "baseline",
  },
  name: {
    color: colors.text,
    fontSize: 14,
    fontWeight: 600,
    textDecoration: { default: "none", ":hover": "underline" },
  },
  unreachable: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: colors.text,
    fontSize: 12,
  },
  stale: {
    color: colors.textMuted,
    fontSize: 12,
  },
  icon: {
    color: statusColors.critical,
    fontSize: 8,
  },
  strips: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
});
