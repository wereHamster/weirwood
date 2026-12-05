import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import * as React from "react";

import type { Series } from "../api";
import { QueryState } from "../QueryState";
import { seriesQuery } from "../queries";
import { colors, fonts } from "../tokens.stylex";

export const Route = createFileRoute("/targets/$targetId/series")({
  component: SeriesPage,
});

function SeriesPage() {
  const { targetId } = Route.useParams();
  const query = useQuery(seriesQuery(targetId));
  const [filter, setFilter] = React.useState("");
  const deferredFilter = React.useDeferredValue(filter);

  return (
    <>
      <h1>Series</h1>
      <input
        type="search"
        placeholder="Filter by metric"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        {...stylex.props(styles.filter)}
      />
      <QueryState query={query} render={(series) => <SeriesList series={series} filter={deferredFilter} />} />
    </>
  );
}

export interface SeriesListProps {
  series: Series[];
  filter: string;
}

function SeriesList(props: SeriesListProps) {
  const { series, filter } = props;

  const visible = React.useMemo(() => series.filter((s) => s.metric.includes(filter)), [series, filter]);

  return (
    <>
      <p {...stylex.props(styles.count)}>
        {visible.length} of {series.length} series
      </p>
      <ul {...stylex.props(styles.list)}>
        {visible.map((s) => (
          <li key={s.id}>
            <Link to="/series/$seriesId" params={{ seriesId: String(s.id) }} {...stylex.props(styles.link)}>
              {s.metric}
              {formatAttributes(s.attributes)}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function formatAttributes(attributes: Record<string, string>): string {
  const entries = Object.entries(attributes);
  if (entries.length === 0) {
    return "";
  }
  return `{${entries.map(([key, value]) => `${key}="${value}"`).join(", ")}}`;
}

const styles = stylex.create({
  filter: {
    width: "100%",
    maxWidth: 480,
    paddingBlock: 8,
    paddingInline: 12,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 6,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 14,
  },
  count: {
    color: colors.textMuted,
    fontSize: 14,
  },
  list: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    fontFamily: fonts.mono,
    fontSize: 13,
    lineHeight: 1.7,
  },
  link: {
    color: colors.text,
    textDecoration: { default: "none", ":hover": "underline" },
  },
});
