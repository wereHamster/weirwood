import * as stylex from "@stylexjs/stylex";
import { createRootRoute, Outlet } from "@tanstack/react-router";

import { parseRange, type RangeKey } from "../ranges";
import { Sidebar } from "../Sidebar";
import { colors, fonts } from "../tokens.stylex";

interface RootSearch {
  range?: RangeKey;
}

export const Route = createRootRoute({
  validateSearch: (search: Record<string, unknown>): RootSearch => {
    const range = parseRange(search.range);
    return range ? { range } : {};
  },
  component: RootLayout,
});

function RootLayout() {
  return (
    <div {...stylex.props(styles.root)}>
      <Sidebar />
      <main {...stylex.props(styles.main)}>
        <Outlet />
      </main>
    </div>
  );
}

const styles = stylex.create({
  root: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 768px)": "240px minmax(0, 1fr)" },
    minHeight: "100vh",
    backgroundColor: colors.background,
    color: colors.text,
    fontFamily: fonts.sans,
  },
  main: {
    minWidth: 0,
    paddingBlock: 24,
    paddingInline: { default: 16, "@media (min-width: 768px)": 32 },
  },
});
