import * as stylex from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";

import { type RangeKey, ranges } from "./ranges";
import { colors } from "./tokens.stylex";

export interface TimeRangeProps {
  value: RangeKey;
}

export function TimeRange(props: TimeRangeProps) {
  const { value } = props;

  return (
    <nav aria-label="Time range" {...stylex.props(styles.root)}>
      {(Object.keys(ranges) as RangeKey[]).map((key) => (
        <Link
          key={key}
          to="."
          search={(prev) => ({ ...prev, range: key })}
          aria-current={key === value ? "true" : undefined}
          title={`Last ${ranges[key].label}`}
          {...stylex.props(styles.option, key === value && styles.selected)}
        >
          {key}
        </Link>
      ))}
    </nav>
  );
}

const styles = stylex.create({
  root: {
    display: "inline-flex",
    alignSelf: "flex-start",
    gap: 2,
    padding: 2,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  option: {
    paddingBlock: 4,
    paddingInline: 12,
    borderRadius: 6,
    color: colors.textMuted,
    fontSize: 13,
    fontVariantNumeric: "tabular-nums",
    textDecoration: "none",
    backgroundColor: { default: "transparent", ":hover": colors.hover },
  },
  selected: {
    color: colors.text,
    fontWeight: 600,
    backgroundColor: { default: colors.selected, ":hover": colors.selected },
  },
});
