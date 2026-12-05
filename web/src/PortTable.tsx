import * as stylex from "@stylexjs/stylex";
import type { UseQueryResult } from "@tanstack/react-query";

import type { Port } from "./deviceMetrics";
import { formatBitRate } from "./format";
import type { ChartData } from "./metrics";
import { chartColors, colors, fonts } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";

export interface PortTableProps {
  query: UseQueryResult<Port[]>;
  received?: ChartData;
  transmitted?: ChartData;
}

export function PortTable(props: PortTableProps) {
  const { query, received, transmitted } = props;

  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });
  const current = (chart: ChartData | undefined, port: Port) =>
    chart?.series.find((s) => s.key === port.index)?.points.at(-1)?.[1];

  return (
    <section {...stylex.props(styles.root)} {...settledState}>
      <h3 {...stylex.props(styles.title)}>Ports</h3>
      {query.isPending && <p {...stylex.props(styles.message)}>Loading…</p>}
      {query.isError && !query.data && <p {...stylex.props(styles.message, styles.error)}>{query.error.message}</p>}
      {query.data?.length === 0 && <p {...stylex.props(styles.message)}>No physical ports reported</p>}
      {query.data && query.data.length > 0 && (
        <div {...stylex.props(styles.scroll)}>
          <table {...stylex.props(styles.table)}>
            <thead>
              <tr>
                <th {...stylex.props(styles.cell)}>Port</th>
                <th {...stylex.props(styles.cell)}>Status</th>
                <th {...stylex.props(styles.cell, styles.numeric)}>Link</th>
                <th {...stylex.props(styles.cell, styles.numeric)}>Received</th>
                <th {...stylex.props(styles.cell, styles.numeric)}>Transmitted</th>
              </tr>
            </thead>
            <tbody>
              {query.data.map((port) => {
                const rx = current(received, port);
                const tx = current(transmitted, port);
                return (
                  <tr key={port.index}>
                    <td {...stylex.props(styles.cell)}>
                      <span {...stylex.props(styles.label)}>{port.label}</span>
                      {port.label !== port.name && <span {...stylex.props(styles.name)}>{port.name}</span>}
                    </td>
                    <td {...stylex.props(styles.cell)}>
                      <span {...stylex.props(styles.status)}>
                        <span aria-hidden="true" {...stylex.props(styles.dot, port.up ? styles.up : styles.down)} />
                        {port.up ? "Up" : "Down"}
                      </span>
                    </td>
                    <td {...stylex.props(styles.cell, styles.numeric)}>
                      {port.up && port.speedMbps !== null ? formatBitRate(port.speedMbps * 1e6) : "–"}
                    </td>
                    <td {...stylex.props(styles.cell, styles.numeric)}>{rx === undefined ? "–" : formatBitRate(rx)}</td>
                    <td {...stylex.props(styles.cell, styles.numeric)}>{tx === undefined ? "–" : formatBitRate(tx)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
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
  title: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
  },
  message: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 14,
  },
  error: {
    color: colors.danger,
  },
  scroll: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  cell: {
    paddingBlock: 8,
    paddingInline: 8,
    textAlign: "left",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  numeric: {
    textAlign: "right",
  },
  label: {
    fontWeight: 600,
  },
  name: {
    marginInlineStart: 8,
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 12,
  },
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
  },
  up: {
    backgroundColor: chartColors.green,
  },
  down: {
    backgroundColor: chartColors.baseline,
  },
});
