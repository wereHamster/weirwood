import * as stylex from "@stylexjs/stylex";
import { createRootRoute, Link, Outlet } from "@tanstack/react-router";

import { colors, fonts } from "../tokens.stylex";

export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <div {...stylex.props(styles.root)}>
      <header {...stylex.props(styles.header)}>
        <Link to="/" {...stylex.props(styles.brand)}>
          weirwood
        </Link>
      </header>
      <main {...stylex.props(styles.main)}>
        <Outlet />
      </main>
    </div>
  );
}

const styles = stylex.create({
  root: {
    minHeight: "100vh",
    backgroundColor: colors.background,
    color: colors.text,
    fontFamily: fonts.sans,
  },
  header: {
    paddingBlock: 12,
    paddingInline: 24,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  brand: {
    color: colors.text,
    fontWeight: 600,
    textDecoration: "none",
  },
  main: {
    paddingBlock: 24,
    paddingInline: 24,
    maxWidth: 1200,
    marginInline: "auto",
  },
});
