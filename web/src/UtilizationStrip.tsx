import * as stylex from "@stylexjs/stylex";

import { formatRatio, timeFormat } from "./format";
import { chartColors, colors, statusColors } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";
import type { Strip, StripKind } from "./useUtilization";
import type { Utilization } from "./utilization";

export type Level = "none" | "idle" | "normal" | "high" | "over";

export const highRatio = 0.6;
export const overRatio = 0.8;
export const idleRatio = 0.1;

const levelLabels: Record<Level, string> = {
  none: "No data",
  idle: `Idle, below ${formatRatio(idleRatio)}`,
  normal: "Normal",
  high: `High, ${formatRatio(highRatio)}–${formatRatio(overRatio)}`,
  over: `Over ${formatRatio(overRatio)}`,
};

const stateLabels: Record<Level, string> = {
  none: "No data",
  idle: "Running",
  normal: "Running",
  high: "Partly down",
  over: "Down",
};

function labelOf(level: Level, kind: StripKind): string {
  return (kind === "state" ? stateLabels : levelLabels)[level];
}

/**
 * For `state`, the ratio is the share of the bucket in which the unit was active.
 */
function levelOf(ratio: number | undefined, kind: StripKind): Level {
  if (ratio === undefined) {
    return "none";
  }
  if (kind === "state") {
    return ratio >= 0.999 ? "normal" : ratio > 0 ? "high" : "over";
  }
  const flagIdle = kind === "cpu" || kind === "memory";
  if (ratio >= overRatio) {
    return "over";
  }
  if (ratio >= highRatio) {
    return "high";
  }
  return flagIdle && ratio < idleRatio ? "idle" : "normal";
}

interface Run {
  level: Level;
  start: number;
  count: number;
  peak: number | undefined;
}

/**
 * Splits the window into buckets of `step` seconds and merges neighbouring
 * buckets that share a level.
 */
function runsOf(utilization: Utilization, kind: StripKind): Run[] {
  const { from, to, step, points } = utilization;
  const count = Math.max(1, Math.round((to - from) / step));
  const values = new Map(points.map(([ts, value]) => [Math.round((ts - from) / step), value]));

  const runs: Run[] = [];
  for (let i = 0; i < count; i++) {
    const value = values.get(i);
    const level = levelOf(value, kind);
    const last = runs.at(-1);
    if (last && last.level === level) {
      last.count++;
      last.peak = value === undefined ? last.peak : Math.max(last.peak ?? 0, value);
    } else {
      runs.push({ level, start: from + i * step, count: 1, peak: value });
    }
  }
  return runs;
}

const shortTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

export interface UtilizationStripProps {
  strip: Strip;
}

export function UtilizationStrip(props: UtilizationStripProps) {
  const { strip } = props;
  const { query } = strip;

  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });
  const utilization = query.data;
  const runs = utilization ? runsOf(utilization, strip.kind) : [];
  const latest = utilization?.points.at(-1)?.[1];
  const latestLevel = levelOf(latest, strip.kind);

  return (
    <div {...stylex.props(styles.root)} {...settledState}>
      <span {...stylex.props(styles.label)}>{strip.label}</span>
      <div
        role="img"
        aria-label={`${strip.label}: ${
          runs
            .filter((run) => run.level === "over" || run.level === "high")
            .map((run) => `${labelOf(run.level, strip.kind)} from ${shortTime.format(run.start * 1000)}`)
            .join(", ") || (strip.kind === "state" ? "running throughout" : "no high utilization")
        }`}
        {...stylex.props(styles.bar, query.isPlaceholderData && styles.stale)}
      >
        {utilization &&
          runs.map((run) => (
            <div
              key={run.start}
              title={`${labelOf(run.level, strip.kind)} · ${timeFormat.format(run.start * 1000)} – ${timeFormat.format(
                (run.start + run.count * utilization.step) * 1000,
              )}${run.peak === undefined || strip.kind === "state" ? "" : ` · peak ${formatRatio(run.peak)}`}`}
              style={{ flexGrow: run.count }}
              {...stylex.props(styles.run, levelVariants[run.level])}
            />
          ))}
      </div>
      <span {...stylex.props(styles.value)}>
        {latest === undefined ? (
          "–"
        ) : (
          <>
            {(latestLevel === "over" || latestLevel === "high") && (
              <span aria-hidden="true" {...stylex.props(styles.icon, iconVariants[latestLevel])}>
                ▲
              </span>
            )}
            {strip.kind === "state" ? (latest >= 0.999 ? "Up" : "Down") : formatRatio(latest)}
          </>
        )}
      </span>
    </div>
  );
}

export function UtilizationLegend() {
  return (
    <ul {...stylex.props(styles.legend)}>
      {(["over", "high", "normal", "idle"] as const).map((level) => (
        <li key={level} {...stylex.props(styles.legendItem)}>
          <span {...stylex.props(styles.swatch, levelVariants[level])} />
          {levelLabels[level]}
        </li>
      ))}
    </ul>
  );
}

const styles = stylex.create({
  root: {
    display: "grid",
    gridTemplateColumns: "56px minmax(0, 1fr) 48px",
    alignItems: "center",
    columnGap: 12,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
  },
  bar: {
    display: "flex",
    gap: 2,
    height: 10,
    transitionProperty: "opacity",
    transitionDuration: "150ms",
  },
  stale: {
    opacity: 0.5,
  },
  run: {
    flexBasis: 0,
    minWidth: 2,
    borderRadius: 2,
  },
  value: {
    display: "inline-flex",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 4,
    color: colors.text,
    fontSize: 12,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  },
  icon: {
    fontSize: 9,
  },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    margin: 0,
    padding: 0,
    listStyle: "none",
    color: colors.textMuted,
    fontSize: 12,
  },
  legendItem: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  swatch: {
    width: 16,
    height: 10,
    borderRadius: 2,
  },
});

const levelVariants = stylex.create({
  none: { alignSelf: "center", height: 2, backgroundColor: chartColors.grid },
  idle: { backgroundColor: chartColors.baseline },
  normal: { backgroundColor: chartColors.green },
  high: { backgroundColor: statusColors.warning },
  over: { backgroundColor: statusColors.critical },
});

const iconVariants = stylex.create({
  high: { color: statusColors.warning },
  over: { color: statusColors.critical },
});
