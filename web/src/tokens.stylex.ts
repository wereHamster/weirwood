import * as stylex from "@stylexjs/stylex";

const DARK = "@media (prefers-color-scheme: dark)";

export const colors = stylex.defineVars({
  background: { default: "#fafaf9", [DARK]: "#1c1917" },
  surface: { default: "#ffffff", [DARK]: "#292524" },
  text: { default: "#1c1917", [DARK]: "#f5f5f4" },
  textMuted: { default: "#78716c", [DARK]: "#a8a29e" },
  border: { default: "#e7e5e4", [DARK]: "#44403c" },
  hover: { default: "#f5f5f4", [DARK]: "#35302d" },
  selected: { default: "#e7e5e4", [DARK]: "#44403c" },
  accent: { default: "#15803d", [DARK]: "#4ade80" },
  danger: { default: "#b91c1c", [DARK]: "#f87171" },
});

export const chartColors = stylex.defineVars({
  blue: { default: "#6fa3e8", [DARK]: "#6b9fe6" },
  peach: { default: "#f0906a", [DARK]: "#e0805a" },
  aqua: { default: "#3fbf9f", [DARK]: "#2fae8f" },
  yellow: { default: "#dba52c", [DARK]: "#be9026" },
  magenta: { default: "#e586b4", [DARK]: "#d9709f" },
  green: { default: "#62b866", [DARK]: "#4fa654" },
  grid: { default: "#f0eeed", [DARK]: "#38322f" },
  baseline: { default: "#d6d3d1", [DARK]: "#57534e" },
  crosshair: { default: "#a8a29e", [DARK]: "#78716c" },
});

export const statusColors = stylex.defineVars({
  warning: "#fbb315",
  critical: "#dc3c3d",
});

export const fonts = stylex.defineVars({
  sans: "system-ui, -apple-system, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
});
