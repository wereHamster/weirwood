import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { Link, useMatchRoute } from "@tanstack/react-router";

import type { Target } from "./api";
import { targetsQuery } from "./queries";
import { colors } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";

const sections = [
  { title: "Network", kinds: ["network"] },
  { title: "Physical hosts", kinds: ["host"] },
  { title: "Virtual machines", kinds: ["vm", "microvm"] },
];

const knownKinds = new Set(sections.flatMap((section) => section.kinds));

export function Sidebar() {
  const query = useQuery(targetsQuery);
  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });

  const targets = query.data ?? [];
  const other = targets.filter((target) => !knownKinds.has(target.kind));

  return (
    <nav aria-label="Targets" {...stylex.props(styles.root)} {...settledState}>
      <Link to="/" search={true} {...stylex.props(styles.brand)}>
        weirwood
      </Link>
      {query.isError && <p {...stylex.props(styles.error)}>Could not load targets.</p>}
      {sections.map((section) => (
        <SidebarSection
          key={section.title}
          title={section.title}
          targets={targets.filter((target) => section.kinds.includes(target.kind))}
          loading={query.isPending}
        />
      ))}
      {other.length > 0 && <SidebarSection title="Other" targets={other} loading={false} />}
    </nav>
  );
}

export interface SidebarSectionProps {
  title: string;
  targets: Target[];
  loading: boolean;
}

function SidebarSection(props: SidebarSectionProps) {
  const { title, targets, loading } = props;
  const matchRoute = useMatchRoute();

  return (
    <section {...stylex.props(styles.section)}>
      <h2 {...stylex.props(styles.heading)}>{title}</h2>
      {!loading && targets.length === 0 && <p {...stylex.props(styles.empty)}>None yet</p>}
      <ul {...stylex.props(styles.list)}>
        {targets.map((target) => {
          const active = Boolean(
            matchRoute({ to: "/targets/$targetId", params: { targetId: target.id }, fuzzy: true }),
          );
          return (
            <li key={target.id}>
              <Link
                to="/targets/$targetId"
                params={{ targetId: target.id }}
                search={true}
                aria-current={active ? "page" : undefined}
                {...stylex.props(styles.link, active && styles.active)}
              >
                {target.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
    paddingBlock: 16,
    paddingInline: 12,
    backgroundColor: colors.surface,
    borderRightWidth: { default: 0, "@media (min-width: 768px)": 1 },
    borderBottomWidth: { default: 1, "@media (min-width: 768px)": 0 },
    borderStyle: "solid",
    borderColor: colors.border,
  },
  brand: {
    paddingInline: 8,
    color: colors.text,
    fontWeight: 600,
    fontSize: 18,
    textDecoration: "none",
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  heading: {
    margin: 0,
    paddingInline: 8,
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  },
  list: {
    listStyle: "none",
    padding: 0,
    margin: 0,
  },
  link: {
    display: "block",
    paddingBlock: 6,
    paddingInline: 8,
    borderRadius: 6,
    color: colors.text,
    fontSize: 14,
    textDecoration: "none",
    backgroundColor: { default: "transparent", ":hover": colors.hover },
  },
  active: {
    fontWeight: 600,
    backgroundColor: { default: colors.selected, ":hover": colors.selected },
  },
  empty: {
    margin: 0,
    paddingInline: 8,
    color: colors.textMuted,
    fontSize: 14,
  },
  error: {
    margin: 0,
    paddingInline: 8,
    color: colors.danger,
    fontSize: 14,
  },
});
