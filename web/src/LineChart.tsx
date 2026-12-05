import * as stylex from "@stylexjs/stylex";
import { bisector } from "d3-array";
import { scaleLinear, scaleTime } from "d3-scale";
import { area, line } from "d3-shape";
import * as React from "react";

import type { Sample } from "./api";
import { formatTimeTick, timeFormat } from "./format";
import type { ChartData, ChartSeries } from "./metrics";
import { backgroundVariants, fillVariants, strokeVariants } from "./seriesColors";
import { chartColors, colors } from "./tokens.stylex";
import { useElementSize } from "./useElementSize";
import { useSettledState } from "./useSettledState";

const height = 200;
const margin = { top: 12, right: 72, bottom: 24, left: 64 };

type Point = [ts: number, value: number | null];

const bisectNumber = bisector((ts: number) => ts);

export interface LineChartProps {
  label: string;
  chart: ChartData;
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
}

export function LineChart(props: LineChartProps) {
  const { label, chart, formatValue, formatTick } = props;

  const [ref, size] = useElementSize<HTMLDivElement>();
  const settledState = useSettledState({ busy: false, settling: size === undefined });
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);

  const { series } = chart;
  const width = size?.width ?? 0;
  const single = series.length === 1 ? series[0] : undefined;

  const timestamps = React.useMemo(
    () => [...new Set(series.flatMap((s) => s.points.map(([ts]) => ts)))].sort((a, b) => a - b),
    [series],
  );
  const lookups = React.useMemo(() => series.map((s) => new Map(s.points)), [series]);

  const x = scaleTime()
    .domain([chart.from * 1000, chart.to * 1000])
    .range([margin.left, Math.max(margin.left, width - margin.right)]);
  const dataMax = Math.max(0, ...series.flatMap((s) => s.points.map(([, value]) => value)));
  const y = scaleLinear()
    .domain([0, chart.max ?? (dataMax || 1)])
    .range([height - margin.bottom, margin.top]);
  if (chart.max === null) {
    y.nice();
  }
  const capacity = chart.max;
  const yTicks =
    capacity === null ? y.ticks(4) : [...y.ticks(4).filter((tick) => y(tick) - y(capacity) > 16), capacity];

  const lineFor = line<Point>()
    .defined(([, value]) => value !== null)
    .x(([ts]) => x(ts * 1000))
    .y(([, value]) => y(value ?? 0));
  const areaFor = area<Point>()
    .defined(([, value]) => value !== null)
    .x(([ts]) => x(ts * 1000))
    .y0(y(0))
    .y1(([, value]) => y(value ?? 0));

  const activeTs = activeIndex === null ? undefined : timestamps[activeIndex];
  const lastTs = timestamps.at(-1);

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (timestamps.length === 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ts = x.invert(event.clientX - rect.left).getTime() / 1000;
    setActiveIndex(bisectNumber.center(timestamps, ts));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (timestamps.length === 0) {
      return;
    }
    const lastIndex = timestamps.length - 1;
    const current = activeIndex ?? lastIndex;
    const next =
      event.key === "ArrowLeft"
        ? Math.max(0, current - 1)
        : event.key === "ArrowRight"
          ? Math.min(lastIndex, current + 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? lastIndex
              : undefined;
    if (next !== undefined) {
      event.preventDefault();
      setActiveIndex(next);
    }
  }

  const readout = (ts: number) =>
    series.flatMap((s, i) => {
      const value = lookups[i]?.get(ts);
      return value === undefined ? [] : [{ series: s, value }];
    });

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, timestamps.length - 1)}
      aria-valuenow={activeIndex ?? Math.max(0, timestamps.length - 1)}
      aria-valuetext={valueText(activeTs ?? lastTs, readout, formatValue)}
      tabIndex={0}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setActiveIndex(null)}
      onFocus={() => setActiveIndex(timestamps.length > 0 ? timestamps.length - 1 : null)}
      onBlur={() => setActiveIndex(null)}
      onKeyDown={onKeyDown}
      {...stylex.props(styles.root)}
      {...settledState}
    >
      {size && (
        <svg width={width} height={height} aria-hidden="true" {...stylex.props(styles.svg)}>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={y(tick)}
                y2={y(tick)}
                {...stylex.props(tick === 0 || tick === capacity ? styles.baseline : styles.grid)}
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
          {series.map((s) => {
            const points = insertGaps(s.points, chart.step);
            const areaPath = single ? areaFor(points) : null;
            const linePath = lineFor(points);
            return (
              <g key={s.key}>
                {areaPath && <path d={areaPath} {...stylex.props(styles.area, fillVariants[s.color])} />}
                {linePath && <path d={linePath} {...stylex.props(styles.line, strokeVariants[s.color])} />}
              </g>
            );
          })}
          {single && activeTs === undefined && <EndMarker series={single} x={x} y={y} formatValue={formatValue} />}
          {activeTs !== undefined && (
            <>
              <line
                x1={x(activeTs * 1000)}
                x2={x(activeTs * 1000)}
                y1={margin.top}
                y2={height - margin.bottom}
                {...stylex.props(styles.crosshair)}
              />
              {readout(activeTs).map(({ series: s, value }) => (
                <circle
                  key={s.key}
                  cx={x(activeTs * 1000)}
                  cy={y(value)}
                  r={4}
                  {...stylex.props(styles.dot, fillVariants[s.color])}
                />
              ))}
            </>
          )}
        </svg>
      )}
      {size && activeTs !== undefined && (
        <div
          {...stylex.props(styles.tooltip)}
          style={{
            left: x(activeTs * 1000) + 196 > width ? x(activeTs * 1000) - 12 - 180 : x(activeTs * 1000) + 12,
            top: margin.top,
          }}
        >
          <span {...stylex.props(styles.tooltipTime)}>{timeFormat.format(activeTs * 1000)}</span>
          {readout(activeTs).map(({ series: s, value }) => (
            <span key={s.key} {...stylex.props(styles.tooltipRow)}>
              <span {...stylex.props(styles.key, backgroundVariants[s.color])} />
              <span {...stylex.props(styles.tooltipValue)}>{formatValue(value)}</span>
              {!single && <span {...stylex.props(styles.tooltipLabel)}>{s.label}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export interface EndMarkerProps {
  series: ChartSeries;
  x: (date: number) => number;
  y: (value: number) => number;
  formatValue: (value: number) => string;
}

function EndMarker(props: EndMarkerProps) {
  const { series, x, y, formatValue } = props;

  const last = series.points.at(-1);
  if (!last) {
    return null;
  }

  return (
    <>
      <circle cx={x(last[0] * 1000)} cy={y(last[1])} r={4} {...stylex.props(styles.dot, fillVariants[series.color])} />
      <text x={x(last[0] * 1000) + 10} y={y(last[1])} dy="0.32em" {...stylex.props(styles.endLabel)}>
        {formatValue(last[1])}
      </text>
    </>
  );
}

function valueText(
  ts: number | undefined,
  readout: (ts: number) => { series: ChartSeries; value: number }[],
  formatValue: (value: number) => string,
) {
  if (ts === undefined) {
    return "No data";
  }
  const values = readout(ts)
    .map(({ series, value }) => `${series.label} ${formatValue(value)}`)
    .join(", ");
  return `${values} at ${timeFormat.format(ts * 1000)}`;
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
    gap: 4,
    minWidth: 140,
    paddingBlock: 8,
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
  tooltipTime: {
    color: colors.textMuted,
    fontSize: 12,
  },
  tooltipRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  tooltipValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  },
  tooltipLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  key: {
    display: "inline-block",
    flexShrink: 0,
    width: 12,
    height: 2,
    borderRadius: 1,
  },
});
