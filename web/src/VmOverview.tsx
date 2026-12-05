import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type { Target } from "./api";
import { ChartCard } from "./ChartCard";
import { formatBitRate } from "./format";
import { HostOverview } from "./HostOverview";
import { metricQuery, type TimeWindow } from "./queries";
import { ChartGrid, Section } from "./Section";
import { colors } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";
import { upQuery } from "./utilization";
import { guestReported, vmInterface, vmState, vmStateQuery, vmTrafficChart, vmTrafficQuery, vmUnit } from "./vmMetrics";

const stateLabels: Record<string, string> = {
  active: "Running",
  activating: "Starting",
  deactivating: "Stopping",
  inactive: "Stopped",
  failed: "Failed",
};

export interface VmOverviewProps {
  target: Target;
  host: Target | undefined;
  window: TimeWindow;
}

export function VmOverview(props: VmOverviewProps) {
  const { target, host, window } = props;

  const hostId = host?.id ?? "";
  const guest = useQuery({ ...metricQuery(target.id, upQuery, { window }), select: guestReported });
  const state = useQuery({
    ...metricQuery(hostId, vmStateQuery(target), { window: { lastSeconds: 120 }, points: 1 }),
    select: vmState,
    enabled: host !== undefined,
  });
  const traffic = useQuery({
    ...metricQuery(hostId, vmTrafficQuery(target), { window }),
    select: vmTrafficChart,
    enabled: host !== undefined && guest.data === false,
  });
  const settledState = useSettledState({
    busy: guest.isPending || (state.isPending && host !== undefined),
    settling: state.isFetching || guest.isFetching,
  });

  const { vcpus, memory } = target.attributes;
  const details = [vcpus && `${vcpus} vCPUs`, memory && `${memory} memory`].filter(Boolean).join(" · ");

  return (
    <>
      <p {...stylex.props(styles.info)} {...settledState}>
        {host ? (
          <>
            Runs on{" "}
            <Link to="/targets/$targetId" params={{ targetId: host.id }} search={true} {...stylex.props(styles.link)}>
              {host.name}
            </Link>
          </>
        ) : (
          `Host ${target.attributes["host.name"] ?? "unknown"} is not a configured target`
        )}
        {details && ` · ${details}`}
        {state.data !== undefined &&
          ` · ${state.data === null ? "No unit state" : (stateLabels[state.data] ?? state.data)}`}
      </p>
      {guest.data === true && <HostOverview targetId={target.id} window={window} />}
      {guest.data === false && (
        <>
          <Section title="Network">
            <ChartGrid>
              <ChartCard
                title="Traffic"
                description={() => `Through ${vmInterface(target)} on the host`}
                query={traffic}
                formatValue={formatBitRate}
                formatTick={formatBitRate}
              />
            </ChartGrid>
          </Section>
          <p {...stylex.props(styles.note)}>
            CPU and memory of {vmUnit(target)} need per-unit cgroup metrics on the host, which its node exporter does
            not report.
          </p>
        </>
      )}
    </>
  );
}

const styles = stylex.create({
  info: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 14,
  },
  link: {
    color: colors.textMuted,
  },
  note: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 13,
  },
});
