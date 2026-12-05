import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type { Target } from "./api";
import { formatGiB } from "./format";
import { hostSpecs, hostSpecsQuery } from "./metrics";
import { metricQuery } from "./queries";
import type { RangeKey } from "./ranges";
import { colors, statusColors } from "./tokens.stylex";
import { UtilizationStrip } from "./UtilizationStrip";
import { type Strip, useDeviceStrips, useHostStrips, useVmStrips } from "./useUtilization";
import { isUp, upQuery } from "./utilization";
import { guestReported } from "./vmMetrics";

const snapshot = { window: { lastSeconds: 300 }, points: 1 } as const;

export interface HostCardProps {
  target: Target;
  vms: Target[];
  range: RangeKey;
}

export function HostCard(props: HostCardProps) {
  const { target, vms, range } = props;

  const specs = useQuery({ ...metricQuery(target.id, hostSpecsQuery, snapshot), select: hostSpecs });
  const strips = useHostStrips(target.id, range);

  const details = [
    specs.data?.cpus != null && `${specs.data.cpus} CPUs`,
    specs.data?.memoryGiB != null && `${formatGiB(specs.data.memoryGiB)} RAM`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article {...stylex.props(styles.card)}>
      <TargetHeader target={target} details={details} />
      <Strips strips={strips} />
      {vms.length > 0 && (
        <section {...stylex.props(styles.vms)}>
          <h3 {...stylex.props(styles.vmsTitle)}>Virtual machines</h3>
          <ul {...stylex.props(styles.vmList)}>
            {vms.map((vm) => (
              <li key={vm.id} {...stylex.props(styles.vm)}>
                <VmBody target={vm} host={target} range={range} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

export interface VmCardProps {
  target: Target;
  host: Target | undefined;
  range: RangeKey;
}

export function VmCard(props: VmCardProps) {
  const { target, host, range } = props;

  return (
    <article {...stylex.props(styles.card)}>
      <VmBody target={target} host={host} range={range} />
    </article>
  );
}

export interface DeviceCardProps {
  target: Target;
  range: RangeKey;
}

export function DeviceCard(props: DeviceCardProps) {
  const { target, range } = props;
  const strips = useDeviceStrips(target.id, range);

  return (
    <article {...stylex.props(styles.card)}>
      <TargetHeader target={target} />
      <Strips strips={strips} />
    </article>
  );
}

interface VmBodyProps {
  target: Target;
  host: Target | undefined;
  range: RangeKey;
}

function VmBody(props: VmBodyProps) {
  const { target, host, range } = props;
  const guest = useQuery({ ...metricQuery(target.id, upQuery, { window: { range } }), select: guestReported });

  return guest.data ? (
    <GuestVmBody target={target} host={host} range={range} />
  ) : (
    <HostSideVmBody target={target} host={host} range={range} />
  );
}

function GuestVmBody(props: VmBodyProps) {
  const { target, host, range } = props;
  const guestStrips = useHostStrips(target.id, range).filter((strip) => strip.kind !== "link");
  const strips = [...useVmStrips(target, host, range), ...guestStrips];

  return (
    <>
      <TargetHeader target={target} details={vmDetails(target)} />
      <Strips strips={strips} />
    </>
  );
}

function HostSideVmBody(props: VmBodyProps) {
  const { target, host, range } = props;
  const strips = useVmStrips(target, host, range);

  return (
    <>
      <TargetHeader target={target} details={vmDetails(target)} reportsUp={false} />
      <Strips strips={strips} />
    </>
  );
}

function vmDetails(target: Target): string {
  const { vcpus, memory } = target.attributes;
  return [vcpus && `${vcpus} vCPUs`, memory && `${memory} RAM`].filter(Boolean).join(" · ");
}

interface TargetHeaderProps {
  target: Target;
  details?: string;
  /**
   * Whether the target is scraped itself and therefore reports `up`.
   *
   * @defaultValue true
   */
  reportsUp?: boolean;
}

function TargetHeader(props: TargetHeaderProps) {
  const { target, details, reportsUp = true } = props;

  const up = useQuery({
    ...metricQuery(target.id, upQuery, { window: { lastSeconds: 120 }, points: 1 }),
    select: isUp,
    enabled: reportsUp,
  });

  return (
    <div {...stylex.props(styles.header)}>
      <Link to="/targets/$targetId" params={{ targetId: target.id }} search={true} {...stylex.props(styles.name)}>
        {target.name}
      </Link>
      {up.data === false && (
        <span {...stylex.props(styles.unreachable)}>
          <span aria-hidden="true" {...stylex.props(styles.icon)}>
            ●
          </span>
          Unreachable
        </span>
      )}
      {up.data === null && <span {...stylex.props(styles.muted)}>No recent data</span>}
      {details && <span {...stylex.props(styles.muted, styles.details)}>{details}</span>}
    </div>
  );
}

interface StripsProps {
  strips: Strip[];
}

function Strips(props: StripsProps) {
  const { strips } = props;

  return (
    <div {...stylex.props(styles.strips)}>
      {strips.map((strip) => (
        <UtilizationStrip key={strip.kind} strip={strip} />
      ))}
    </div>
  );
}

const styles = stylex.create({
  card: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 16,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: 8,
  },
  name: {
    color: colors.text,
    fontSize: 15,
    fontWeight: 600,
    textDecoration: { default: "none", ":hover": "underline" },
  },
  details: {
    marginInlineStart: "auto",
    fontVariantNumeric: "tabular-nums",
  },
  unreachable: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: colors.text,
    fontSize: 12,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 12,
  },
  icon: {
    color: statusColors.critical,
    fontSize: 8,
  },
  strips: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  vms: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginTop: 6,
  },
  vmsTitle: {
    margin: 0,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  },
  vmList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  vm: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginInline: -10,
    paddingBlock: 10,
    paddingInline: 10,
    borderRadius: 8,
    backgroundColor: colors.background,
  },
});
