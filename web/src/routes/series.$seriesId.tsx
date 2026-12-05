import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { QueryState } from "../QueryState";
import { samplesQuery } from "../queries";
import { colors, fonts } from "../tokens.stylex";

export const Route = createFileRoute("/series/$seriesId")({
  component: SeriesPage,
});

const timeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "short", timeStyle: "medium" });

function SeriesPage() {
  const { seriesId } = Route.useParams();
  const query = useQuery(samplesQuery(Number(seriesId)));

  return (
    <>
      <h1>Samples</h1>
      <p {...stylex.props(styles.caption)}>Last hour, newest first</p>
      <QueryState
        query={query}
        render={(samples) => (
          <table {...stylex.props(styles.table)}>
            <thead>
              <tr>
                <th {...stylex.props(styles.cell)}>Time</th>
                <th {...stylex.props(styles.cell, styles.numeric)}>Value</th>
              </tr>
            </thead>
            <tbody>
              {samples.toReversed().map(([ts, value]) => (
                <tr key={ts}>
                  <td {...stylex.props(styles.cell)}>{timeFormat.format(ts * 1000)}</td>
                  <td {...stylex.props(styles.cell, styles.numeric)}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      />
    </>
  );
}

const styles = stylex.create({
  caption: {
    color: colors.textMuted,
    fontSize: 14,
  },
  table: {
    borderCollapse: "collapse",
    fontFamily: fonts.mono,
    fontSize: 13,
  },
  cell: {
    paddingBlock: 4,
    paddingInline: 12,
    textAlign: "left",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  numeric: {
    textAlign: "right",
  },
});
