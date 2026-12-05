import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { QueryState } from "../QueryState";
import { targetsQuery } from "../queries";
import { colors } from "../tokens.stylex";

export const Route = createFileRoute("/")({
  component: TargetsPage,
});

function TargetsPage() {
  const query = useQuery(targetsQuery);

  return (
    <>
      <h1>Targets</h1>
      <QueryState
        query={query}
        render={(targets) => (
          <ul {...stylex.props(styles.list)}>
            {targets.map((target) => (
              <li key={target.id} {...stylex.props(styles.item)}>
                <Link to="/targets/$targetId" params={{ targetId: target.id }} {...stylex.props(styles.link)}>
                  {target.name}
                </Link>
                <span {...stylex.props(styles.kind)}>{target.kind}</span>
              </li>
            ))}
          </ul>
        )}
      />
    </>
  );
}

const styles = stylex.create({
  list: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  item: {
    display: "flex",
    gap: 12,
    alignItems: "baseline",
    paddingBlock: 12,
    paddingInline: 16,
    borderBottomWidth: { default: 1, ":last-child": 0 },
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  link: {
    color: colors.accent,
    fontWeight: 500,
  },
  kind: {
    color: colors.textMuted,
    fontSize: 14,
  },
});
