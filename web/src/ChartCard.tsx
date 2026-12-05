import * as stylex from "@stylexjs/stylex";
import type { UseQueryResult } from "@tanstack/react-query";
import * as React from "react";

import type { Chart } from "./api";
import { timeFormat } from "./format";
import { LineChart, type LineChartProps } from "./LineChart";
import { colors, fonts } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";

export interface ChartCardProps extends Pick<LineChartProps, "color" | "formatValue" | "formatTick"> {
  title: string;
  description?: (chart: Chart) => React.ReactNode;
  query: UseQueryResult<Chart>;
}

export function ChartCard(props: ChartCardProps) {
  const { title, description, query, ...chartProps } = props;

  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });
  const chart = query.data;

  return (
    <section {...stylex.props(styles.root)} {...settledState}>
      <header {...stylex.props(styles.header)}>
        <h2 {...stylex.props(styles.title)}>{title}</h2>
        {chart && description && <p {...stylex.props(styles.description)}>{description(chart)}</p>}
      </header>
      <div {...stylex.props(styles.body, query.isPlaceholderData && styles.stale)}>
        {query.isPending && <div {...stylex.props(styles.placeholder)}>Loading…</div>}
        {query.isError && !chart && (
          <div {...stylex.props(styles.placeholder, styles.error)}>{query.error.message}</div>
        )}
        {chart && chart.points.length === 0 && (
          <div {...stylex.props(styles.placeholder)}>No data in this time range</div>
        )}
        {chart && chart.points.length > 0 && <LineChart label={title} chart={chart} {...chartProps} />}
      </div>
      {chart && chart.points.length > 0 && <DataTable chart={chart} formatValue={chartProps.formatValue} />}
    </section>
  );
}

export interface DataTableProps {
  chart: Chart;
  formatValue: (value: number) => string;
}

function DataTable(props: DataTableProps) {
  const { chart, formatValue } = props;
  const [open, setOpen] = React.useState(false);

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} {...stylex.props(styles.details)}>
      <summary {...stylex.props(styles.summary)}>Data table</summary>
      {open && (
        <table {...stylex.props(styles.table)}>
          <thead>
            <tr>
              <th {...stylex.props(styles.cell)}>Time</th>
              <th {...stylex.props(styles.cell, styles.numeric)}>Value</th>
            </tr>
          </thead>
          <tbody>
            {chart.points.toReversed().map(([ts, value]) => (
              <tr key={ts}>
                <td {...stylex.props(styles.cell)}>{timeFormat.format(ts * 1000)}</td>
                <td {...stylex.props(styles.cell, styles.numeric)}>{formatValue(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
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
  table: {
    marginTop: 8,
    borderCollapse: "collapse",
    fontFamily: fonts.mono,
    fontSize: 12,
  },
  cell: {
    paddingBlock: 2,
    paddingInline: 12,
    textAlign: "left",
    fontVariantNumeric: "tabular-nums",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  numeric: {
    textAlign: "right",
  },
});
