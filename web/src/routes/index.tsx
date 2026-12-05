import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";

import { colors } from "../tokens.stylex";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return <p {...stylex.props(styles.hint)}>Select a target from the sidebar.</p>;
}

const styles = stylex.create({
  hint: {
    color: colors.textMuted,
  },
});
