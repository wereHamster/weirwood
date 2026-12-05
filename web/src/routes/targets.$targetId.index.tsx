import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { HostOverview } from "../HostOverview";
import { NetworkDeviceOverview } from "../NetworkDeviceOverview";
import { targetsQuery } from "../queries";
import { defaultRange } from "../ranges";
import { TimeRange } from "../TimeRange";
import { colors } from "../tokens.stylex";
import { VmOverview } from "../VmOverview";
import { vmHost } from "../vmMetrics";

export const Route = createFileRoute("/targets/$targetId/")({
  component: TargetPage,
});

function TargetPage() {
  const { targetId } = Route.useParams();
  const { range = defaultRange } = Route.useSearch();
  const window = { range };

  const targets = useQuery(targetsQuery);
  const target = { data: targets.data?.find((t) => t.id === targetId) };

  return (
    <div {...stylex.props(styles.root)}>
      <header>
        <h1 {...stylex.props(styles.title)}>{target.data?.name ?? " "}</h1>
        <p {...stylex.props(styles.meta)}>
          {target.data?.kind}
          {" · "}
          <Link to="/targets/$targetId/series" params={{ targetId }} {...stylex.props(styles.link)}>
            All series
          </Link>
        </p>
      </header>
      <TimeRange value={range} />
      {target.data?.kind === "network" ? (
        <NetworkDeviceOverview key={targetId} targetId={targetId} window={window} />
      ) : target.data?.attributes["host.name"] !== undefined ? (
        <VmOverview
          key={targetId}
          target={target.data}
          host={vmHost(target.data, targets.data ?? [])}
          window={window}
        />
      ) : (
        target.data && <HostOverview key={targetId} targetId={targetId} window={window} />
      )}
    </div>
  );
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
  link: {
    color: colors.textMuted,
  },
});
