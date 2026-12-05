import * as stylex from "@stylexjs/stylex";
import { bisector } from "d3-array";
import { scaleLinear, scaleTime } from "d3-scale";
import { area, line } from "d3-shape";
import * as React from "react";

import type { Chart, Sample } from "./api";
import { formatTimeTick, timeFormat } from "./format";
import { chartColors, colors } from "./tokens.stylex";
import { useElementSize } from "./useElementSize";
import { useSettledState } from "./useSettledState";

const height = 200;
const margin = { top: 12, right: 72, bottom: 24, left: 56 };

type Point = [ts: number, value: number | null];

const bisectTs = bisector((sample: Sample) => sample[0]);

export interface LineChartProps {
  label: string;
  chart: Chart;
  color: "blue" | "peach";
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
}

export function LineChart(props: LineChartProps) {
  const { label, chart, color, formatValue, formatTick } = props;

  const [ref, size] = useElementSize<HTMLDivElement>();
  const settledState = useSettledState({ busy: false, settling: size === undefined });
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);

  const { points } = chart;
  const width = size?.width ?? 0;

  const x = scaleTime()
    .domain([chart.from * 1000, chart.to * 1000])
    .range([margin.left, Math.max(margin.left, width - margin.right)]);
  const dataMax = Math.max(0, ...points.map(([, value]) => value));
  const y = scaleLinear()
    .domain([0, chart.max ?? (dataMax || 1)])
    .nice()
    .range([height - margin.bottom, margin.top]);

  const withGaps = React.useMemo(() => insertGaps(points, chart.step), [points, chart.step]);
  const lineData = line<Point>()
    .defined(([, value]) => value !== null)
    .x(([ts]) => x(ts * 1000))
    .y(([, value]) => y(value ?? 0))(withGaps);
  const areaData = area<Point>()
    .defined(([, value]) => value !== null)
    .x(([ts]) => x(ts * 1000))
    .y0(y(0))
    .y1(([, value]) => y(value ?? 0))(withGaps);

  const last = points.at(-1);
  const active = activeIndex === null ? undefined : points[activeIndex];

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ts = x.invert(event.clientX - rect.left).getTime() / 1000;
    setActiveIndex(points.length > 0 ? bisectTs.center(points, ts) : null);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (points.length === 0) {
      return;
    }
    const current = activeIndex ?? points.length - 1;
    const next =
      event.key === "ArrowLeft"
        ? Math.max(0, current - 1)
        : event.key === "ArrowRight"
          ? Math.min(points.length - 1, current + 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? points.length - 1
              : undefined;
    if (next !== undefined) {
      event.preventDefault();
      setActiveIndex(next);
    }
  }

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, points.length - 1)}
      aria-valuenow={activeIndex ?? Math.max(0, points.length - 1)}
      aria-valuetext={valueText(active ?? last, formatValue)}
      tabIndex={0}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setActiveIndex(null)}
      onFocus={() => setActiveIndex(points.length > 0 ? points.length - 1 : null)}
      onBlur={() => setActiveIndex(null)}
      onKeyDown={onKeyDown}
      {...stylex.props(styles.root)}
      {...settledState}
    >
      {size && (
        <svg width={width} height={height} aria-hidden="true" {...stylex.props(styles.svg)}>
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={y(tick)}
                y2={y(tick)}
                {...stylex.props(tick === 0 ? styles.baseline : styles.grid)}
              />
              <text x={margin.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" {...stylex.props(styles.tick)}>
                {formatTick(tick)}
              </text>
            </g>
          ))}
          {x.ticks(Math.max(2, Math.floor(width / 120))).map((tick) => (
            <text
              key={tick.getTime()}
              x={x(tick)}
              y={height - margin.bottom + 16}
              textAnchor="middle"
              {...stylex.props(styles.tick)}
            >
              {formatTimeTick(tick, chart.to - chart.from)}
            </text>
          ))}
          {areaData && <path d={areaData} {...stylex.props(styles.area, fillVariants[color])} />}
          {lineData && <path d={lineData} {...stylex.props(styles.line, strokeVariants[color])} />}
          {last && !active && (
            <>
              <circle cx={x(last[0] * 1000)} cy={y(last[1])} r={4} {...stylex.props(styles.dot, fillVariants[color])} />
              <text x={x(last[0] * 1000) + 10} y={y(last[1])} dy="0.32em" {...stylex.props(styles.endLabel)}>
                {formatValue(last[1])}
              </text>
            </>
          )}
          {active && (
            <>
              <line
                x1={x(active[0] * 1000)}
                x2={x(active[0] * 1000)}
                y1={margin.top}
                y2={height - margin.bottom}
                {...stylex.props(styles.crosshair)}
              />
              <circle
                cx={x(active[0] * 1000)}
                cy={y(active[1])}
                r={4}
                {...stylex.props(styles.dot, fillVariants[color])}
              />
            </>
          )}
        </svg>
      )}
      {size && active && (
        <div
          {...stylex.props(styles.tooltip)}
          style={{
            left: Math.min(x(active[0] * 1000) + 12, width - 180),
            top: margin.top,
          }}
        >
          <span {...stylex.props(styles.tooltipValue)}>
            <span {...stylex.props(styles.key, backgroundVariants[color])} />
            {formatValue(active[1])}
          </span>
          <span {...stylex.props(styles.tooltipTime)}>{timeFormat.format(active[0] * 1000)}</span>
        </div>
      )}
    </div>
  );
}

function valueText(sample: Sample | undefined, formatValue: (value: number) => string) {
  return sample ? `${formatValue(sample[1])} at ${timeFormat.format(sample[0] * 1000)}` : "No data";
}

function insertGaps(points: Sample[], step: number): Point[] {
  const result: Point[] = [];
  let previous: number | undefined;
  for (const [ts, value] of points) {
    if (previous !== undefined && ts - previous > 3 * step) {
      result.push([previous + step, null]);
    }
    result.push([ts, value]);
    previous = ts;
  }
  return result;
}

const styles = stylex.create({
  root: {
    position: "relative",
    height,
    borderRadius: 4,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
    outlineOffset: 4,
    outlineColor: colors.border,
  },
  svg: {
    position: "absolute",
    top: 0,
    left: 0,
    display: "block",
    overflow: "visible",
  },
  grid: {
    stroke: chartColors.grid,
    strokeWidth: 1,
  },
  baseline: {
    stroke: chartColors.baseline,
    strokeWidth: 1,
  },
  tick: {
    fill: colors.textMuted,
    fontSize: 11,
    fontVariantNumeric: "tabular-nums",
  },
  area: {
    fillOpacity: 0.08,
    stroke: "none",
  },
  line: {
    fill: "none",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  dot: {
    stroke: colors.surface,
    strokeWidth: 2,
  },
  endLabel: {
    fill: colors.text,
    fontSize: 12,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  },
  crosshair: {
    stroke: chartColors.crosshair,
    strokeWidth: 1,
  },
  tooltip: {
    position: "absolute",
    display: "flex",
    flexDirection: "column",
    gap: 2,
    paddingBlock: 6,
    paddingInline: 10,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 6,
    backgroundColor: colors.surface,
    boxShadow: "0 2px 8px rgb(0 0 0 / 0.08)",
    pointerEvents: "none",
    whiteSpace: "nowrap",
  },
  tooltipValue: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    color: colors.text,
    fontSize: 14,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  },
  tooltipTime: {
    color: colors.textMuted,
    fontSize: 12,
  },
  key: {
    display: "inline-block",
    width: 12,
    height: 2,
    borderRadius: 1,
  },
});

const strokeVariants = stylex.create({
  blue: { stroke: chartColors.blue },
  peach: { stroke: chartColors.peach },
});

const fillVariants = stylex.create({
  blue: { fill: chartColors.blue },
  peach: { fill: chartColors.peach },
});

const backgroundVariants = stylex.create({
  blue: { backgroundColor: chartColors.blue },
  peach: { backgroundColor: chartColors.peach },
});
