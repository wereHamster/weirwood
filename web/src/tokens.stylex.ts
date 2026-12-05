import * as stylex from "@stylexjs/stylex";

const DARK = "@media (prefers-color-scheme: dark)";

export const colors = stylex.defineVars({
  background: { default: "#fafaf9", [DARK]: "#1c1917" },
  surface: { default: "#ffffff", [DARK]: "#292524" },
  text: { default: "#1c1917", [DARK]: "#f5f5f4" },
  textMuted: { default: "#78716c", [DARK]: "#a8a29e" },
  border: { default: "#e7e5e4", [DARK]: "#44403c" },
  accent: { default: "#15803d", [DARK]: "#4ade80" },
  danger: { default: "#b91c1c", [DARK]: "#f87171" },
});

export const fonts = stylex.defineVars({
  sans: "system-ui, -apple-system, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
});
