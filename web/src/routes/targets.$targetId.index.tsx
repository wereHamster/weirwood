import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { HostOverview } from "../HostOverview";
import { NetworkDeviceOverview } from "../NetworkDeviceOverview";
import { targetsQuery } from "../queries";
import { defaultRange } from "../ranges";
import { TimeRange } from "../TimeRange";
import { colors } from "../tokens.stylex";

export const Route = createFileRoute("/targets/$targetId/")({
  component: TargetPage,
});

function TargetPage() {
  const { targetId } = Route.useParams();
  const { range = defaultRange } = Route.useSearch();
  const window = { range };

  const target = useQuery({ ...targetsQuery, select: (targets) => targets.find((t) => t.id === targetId) });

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
        <NetworkDeviceOverview targetId={targetId} window={window} />
      ) : (
        target.data && <HostOverview targetId={targetId} window={window} />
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
