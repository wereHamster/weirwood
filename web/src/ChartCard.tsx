import * as stylex from "@stylexjs/stylex";
import type { UseQueryResult } from "@tanstack/react-query";
import * as React from "react";

import { timeFormat } from "./format";
import { LineChart, type LineChartProps } from "./LineChart";
import type { ChartData } from "./metrics";
import { backgroundVariants } from "./seriesColors";
import { colors, fonts } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";

export interface ChartCardProps<T extends ChartData> extends Pick<LineChartProps, "formatValue" | "formatTick"> {
  title: string;
  description?: (chart: T) => React.ReactNode;
  query: UseQueryResult<T>;
}

export function ChartCard<T extends ChartData>(props: ChartCardProps<T>) {
  const { title, description, query, formatValue, formatTick } = props;

  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });
  const chart = query.data;
  const hasData = chart?.series.some((s) => s.points.length > 0) ?? false;

  return (
    <section {...stylex.props(styles.root)} {...settledState}>
      <header {...stylex.props(styles.header)}>
        <h3 {...stylex.props(styles.title)}>{title}</h3>
        {chart && description && <p {...stylex.props(styles.description)}>{description(chart)}</p>}
      </header>
      {chart && chart.series.length > 1 && (
        <ul {...stylex.props(styles.legend)}>
          {chart.series.map((s) => (
            <li key={s.key} {...stylex.props(styles.legendItem)}>
              <span {...stylex.props(styles.key, backgroundVariants[s.color])} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div {...stylex.props(styles.body, query.isPlaceholderData && styles.stale)}>
        {query.isPending && <div {...stylex.props(styles.placeholder)}>Loading…</div>}
        {query.isError && !chart && (
          <div {...stylex.props(styles.placeholder, styles.error)}>{query.error.message}</div>
        )}
        {chart && !hasData && <div {...stylex.props(styles.placeholder)}>No data in this time range</div>}
        {chart && hasData && (
          <LineChart label={title} chart={chart} formatValue={formatValue} formatTick={formatTick} />
        )}
      </div>
      {chart && hasData && <DataTable chart={chart} formatValue={formatValue} />}
    </section>
  );
}

export interface DataTableProps {
  chart: ChartData;
  formatValue: (value: number) => string;
}

function DataTable(props: DataTableProps) {
  const { chart, formatValue } = props;
  const [open, setOpen] = React.useState(false);

  const rows = React.useMemo(() => {
    if (!open) {
      return [];
    }
    const lookups = chart.series.map((s) => new Map(s.points));
    const timestamps = [...new Set(chart.series.flatMap((s) => s.points.map(([ts]) => ts)))].sort((a, b) => b - a);
    return timestamps.map((ts) => ({ ts, values: lookups.map((lookup) => lookup.get(ts)) }));
  }, [chart, open]);

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} {...stylex.props(styles.details)}>
      <summary {...stylex.props(styles.summary)}>Data table</summary>
      {open && (
        <div {...stylex.props(styles.tableScroll)}>
          <table {...stylex.props(styles.table)}>
            <thead>
              <tr>
                <th {...stylex.props(styles.cell)}>Time</th>
                {chart.series.map((s) => (
                  <th key={s.key} {...stylex.props(styles.cell, styles.numeric)}>
                    {chart.series.length > 1 ? s.label : "Value"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ ts, values }) => (
                <tr key={ts}>
                  <td {...stylex.props(styles.cell)}>{timeFormat.format(ts * 1000)}</td>
                  {values.map((value, i) => (
                    <td key={chart.series[i]?.key} {...stylex.props(styles.cell, styles.numeric)}>
                      {value === undefined ? "–" : formatValue(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: 0,
    paddingBlock: 16,
    paddingInline: 16,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  header: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    flexWrap: "wrap",
  },
  title: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
  },
  description: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 13,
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
  key: {
    display: "inline-block",
    width: 12,
    height: 2,
    borderRadius: 1,
  },
  body: {
    minHeight: 200,
    transitionProperty: "opacity",
    transitionDuration: "150ms",
  },
  stale: {
    opacity: 0.5,
  },
  placeholder: {
    display: "grid",
    placeItems: "center",
    height: 200,
    color: colors.textMuted,
    fontSize: 14,
  },
  error: {
    color: colors.danger,
  },
  details: {
    fontSize: 13,
  },
  summary: {
    color: colors.textMuted,
    cursor: "pointer",
  },
  tableScroll: {
    maxHeight: 320,
    overflow: "auto",
    marginTop: 8,
  },
  table: {
    borderCollapse: "collapse",
    fontFamily: fonts.mono,
    fontSize: 12,
  },
  cell: {
    paddingBlock: 2,
    paddingInline: 12,
    textAlign: "left",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  numeric: {
    textAlign: "right",
  },
});
