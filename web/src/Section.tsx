import * as stylex from "@stylexjs/stylex";
import type * as React from "react";

export interface SectionProps {
  title: string;

  children?: React.ReactNode;
}

export function Section(props: SectionProps) {
  const { title, children } = props;

  return (
    <section {...stylex.props(styles.section)}>
      <h2 {...stylex.props(styles.title)}>{title}</h2>
      {children}
    </section>
  );
}

export interface ChartGridProps {
  children?: React.ReactNode;
}

export function ChartGrid(props: ChartGridProps) {
  const { children } = props;

  return <div {...stylex.props(styles.grid)}>{children}</div>;
}

const styles = stylex.create({
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    marginTop: 8,
  },
  title: {
    margin: 0,
    fontSize: 18,
    fontWeight: 600,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 1100px)": "repeat(2, minmax(0, 1fr))" },
    gap: 16,
  },
});
