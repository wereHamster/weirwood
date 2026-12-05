import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type * as React from "react";

import type { Target } from "../api";
import { DeviceCard, HostCard, VmCard } from "../OverviewCards";
import { targetsQuery } from "../queries";
import { defaultRange, type RangeKey } from "../ranges";
import { TimeRange } from "../TimeRange";
import { colors } from "../tokens.stylex";
import { UtilizationLegend } from "../UtilizationStrip";
import { useSettledState } from "../useSettledState";
import { bucketCount } from "../useUtilization";
import { vmHost } from "../vmMetrics";

type View = "compute" | "network";

interface OverviewSearch {
  view?: "network";
}

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): OverviewSearch =>
    search.view === "network" ? { view: "network" } : {},
  component: OverviewPage,
});

function OverviewPage() {
  const { range = defaultRange, view = "compute" } = Route.useSearch();
  const targets = useQuery(targetsQuery);
  const settledState = useSettledState({ busy: targets.isPending, settling: targets.isFetching });

  return (
    <div {...stylex.props(styles.root)} {...settledState}>
      <header>
        <h1 {...stylex.props(styles.title)}>Overview</h1>
        <p {...stylex.props(styles.meta)}>
          Average utilization per bucket, {bucketCount} buckets across the selected range
        </p>
      </header>
      <nav aria-label="Overview" {...stylex.props(styles.tabs)}>
        <ViewTab view="compute" current={view}>
          Compute
        </ViewTab>
        <ViewTab view="network" current={view}>
          Network
        </ViewTab>
      </nav>
      <div {...stylex.props(styles.controls)}>
        <TimeRange value={range} />
        <UtilizationLegend />
      </div>
      {targets.isError && <p {...stylex.props(styles.error)}>Could not load targets.</p>}
      <div {...stylex.props(styles.masonry)}>
        {view === "compute" ? (
          <ComputeCards targets={targets.data ?? []} range={range} />
        ) : (
          <NetworkCards targets={targets.data ?? []} range={range} />
        )}
      </div>
    </div>
  );
}

interface ViewTabProps {
  view: View;
  current: View;
  children: React.ReactNode;
}

function ViewTab(props: ViewTabProps) {
  const { view, current, children } = props;
  const selected = view === current;

  return (
    <Link
      to="."
      search={(prev) => ({ ...prev, view: view === "compute" ? undefined : view })}
      aria-current={selected ? "page" : undefined}
      {...stylex.props(styles.tab, selected && styles.tabSelected)}
    >
      {children}
    </Link>
  );
}

interface CardsProps {
  targets: Target[];
  range: RangeKey;
}

function isVm(target: Target): boolean {
  return target.attributes["host.name"] !== undefined;
}

function ComputeCards(props: CardsProps) {
  const { targets, range } = props;

  const hosts = targets.filter((target) => target.kind !== "network" && !isVm(target));
  const vms = targets.filter(isVm);
  const vmsOf = (host: Target) => vms.filter((vm) => vm.attributes["host.name"] === host.name);
  const orphans = vms.filter((vm) => !hosts.some((host) => host.name === vm.attributes["host.name"]));

  return (
    <>
      {hosts.map((host) => (
        <div key={host.id} {...stylex.props(styles.item)}>
          <HostCard target={host} vms={vmsOf(host)} range={range} />
        </div>
      ))}
      {orphans.map((vm) => (
        <div key={vm.id} {...stylex.props(styles.item)}>
          <VmCard target={vm} host={vmHost(vm, targets)} range={range} />
        </div>
      ))}
    </>
  );
}

function NetworkCards(props: CardsProps) {
  const { targets, range } = props;

  return targets
    .filter((target) => target.kind === "network")
    .map((device) => (
      <div key={device.id} {...stylex.props(styles.item)}>
        <DeviceCard target={device} range={range} />
      </div>
    ));
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    maxWidth: 1200,
  },
  title: {
    margin: 0,
    fontSize: 24,
    fontWeight: 600,
  },
  meta: {
    marginBlock: 4,
    color: colors.textMuted,
    fontSize: 14,
  },
  tabs: {
    display: "flex",
    gap: 24,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  tab: {
    marginBottom: -1,
    paddingBlock: 8,
    color: { default: colors.textMuted, ":hover": colors.text },
    fontSize: 14,
    fontWeight: 600,
    textDecoration: "none",
    borderBottomWidth: 2,
    borderBottomStyle: "solid",
    borderBottomColor: "transparent",
  },
  tabSelected: {
    color: { default: colors.text, ":hover": colors.text },
    borderBottomColor: colors.accent,
  },
  controls: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 16,
  },
  error: {
    color: colors.danger,
  },
  masonry: {
    columnCount: { default: 1, "@media (min-width: 1100px)": 2 },
    columnGap: 24,
  },
  item: {
    breakInside: "avoid",
    paddingBottom: 24,
  },
});
