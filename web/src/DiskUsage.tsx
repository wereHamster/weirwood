import * as stylex from "@stylexjs/stylex";
import type { UseQueryResult } from "@tanstack/react-query";

import { formatBytes, formatRatio } from "./format";
import type { Filesystem } from "./metrics";
import { chartColors, colors, statusColors } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";

const warningRatio = 0.8;
const criticalRatio = 0.9;

type Status = "normal" | "warning" | "critical";

function statusOf(ratio: number): Status {
  return ratio >= criticalRatio ? "critical" : ratio >= warningRatio ? "warning" : "normal";
}

export interface DiskUsageProps {
  query: UseQueryResult<Filesystem[]>;
}

export function DiskUsage(props: DiskUsageProps) {
  const { query } = props;

  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });

  return (
    <section {...stylex.props(styles.root)} {...settledState}>
      <header {...stylex.props(styles.header)}>
        <h3 {...stylex.props(styles.title)}>Filesystems</h3>
        <p {...stylex.props(styles.description)}>Current usage, flagged above {formatRatio(warningRatio)}</p>
      </header>
      {query.isPending && <p {...stylex.props(styles.message)}>Loading…</p>}
      {query.isError && !query.data && <p {...stylex.props(styles.message, styles.error)}>{query.error.message}</p>}
      {query.data?.length === 0 && <p {...stylex.props(styles.message)}>No filesystems reported</p>}
      {query.data && query.data.length > 0 && (
        <ul {...stylex.props(styles.list)}>
          {query.data.map((fs) => (
            <FilesystemRow key={fs.key} filesystem={fs} />
          ))}
        </ul>
      )}
    </section>
  );
}

export interface FilesystemRowProps {
  filesystem: Filesystem;
}

function FilesystemRow(props: FilesystemRowProps) {
  const { filesystem } = props;
  const { mountpoint, otherMountpoints, fstype, size, available, usedRatio } = filesystem;
  const status = statusOf(usedRatio);

  return (
    <li {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.rowHeader)}>
        <span {...stylex.props(styles.mountpoint)}>{mountpoint}</span>
        <span {...stylex.props(styles.fstype)}>{fstype}</span>
        {status !== "normal" && (
          <span {...stylex.props(styles.status)}>
            <span aria-hidden="true" {...stylex.props(styles.icon, iconVariants[status])}>
              ▲
            </span>
            {status === "critical" ? `Above ${formatRatio(criticalRatio)}` : `Above ${formatRatio(warningRatio)}`}
          </span>
        )}
        <span {...stylex.props(styles.usage)}>
          <strong {...stylex.props(styles.percent)}>{formatRatio(usedRatio)}</strong> · {formatBytes(available)} free of{" "}
          {formatBytes(size)}
        </span>
      </div>
      <div aria-hidden="true" {...stylex.props(styles.track)}>
        <div {...stylex.props(styles.fill, fillVariants[status])} style={{ width: `${usedRatio * 100}%` }} />
      </div>
      {otherMountpoints.length > 0 && (
        <span {...stylex.props(styles.other)}>Also mounted at {otherMountpoints.join(", ")}</span>
      )}
    </li>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    paddingBlock: 16,
    paddingInline: 16,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  header: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    flexWrap: "wrap",
  },
  title: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
  },
  description: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 13,
  },
  message: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 14,
  },
  error: {
    color: colors.danger,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  row: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  rowHeader: {
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: 10,
    rowGap: 2,
  },
  mountpoint: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 14,
    fontWeight: 600,
  },
  fstype: {
    color: colors.textMuted,
    fontSize: 12,
  },
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: colors.text,
    fontSize: 12,
    fontWeight: 600,
  },
  icon: {
    fontSize: 10,
  },
  usage: {
    marginInlineStart: "auto",
    color: colors.textMuted,
    fontSize: 13,
    fontVariantNumeric: "tabular-nums",
  },
  percent: {
    color: colors.text,
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: chartColors.grid,
  },
  fill: {
    height: "100%",
    borderRadius: 4,
  },
  other: {
    color: colors.textMuted,
    fontSize: 12,
  },
});

const fillVariants = stylex.create({
  normal: { backgroundColor: chartColors.blue },
  warning: { backgroundColor: statusColors.warning },
  critical: { backgroundColor: statusColors.critical },
});

const iconVariants = stylex.create({
  warning: { color: statusColors.warning },
  critical: { color: statusColors.critical },
});
