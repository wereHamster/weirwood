import * as stylex from "@stylexjs/stylex";

import { chartColors } from "./tokens.stylex";

export const seriesColors = ["blue", "peach", "aqua", "yellow", "magenta", "green"] as const;

export type SeriesColor = (typeof seriesColors)[number];

export const strokeVariants = stylex.create({
  blue: { stroke: chartColors.blue },
  peach: { stroke: chartColors.peach },
  aqua: { stroke: chartColors.aqua },
  yellow: { stroke: chartColors.yellow },
  magenta: { stroke: chartColors.magenta },
  green: { stroke: chartColors.green },
});

export const fillVariants = stylex.create({
  blue: { fill: chartColors.blue },
  peach: { fill: chartColors.peach },
  aqua: { fill: chartColors.aqua },
  yellow: { fill: chartColors.yellow },
  magenta: { fill: chartColors.magenta },
  green: { fill: chartColors.green },
});

export const backgroundVariants = stylex.create({
  blue: { backgroundColor: chartColors.blue },
  peach: { backgroundColor: chartColors.peach },
  aqua: { backgroundColor: chartColors.aqua },
  yellow: { backgroundColor: chartColors.yellow },
  magenta: { backgroundColor: chartColors.magenta },
  green: { backgroundColor: chartColors.green },
});
