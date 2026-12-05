import type { Target } from "./api";

export const targetSections = [
  { title: "Network", kinds: ["network"] },
  { title: "Physical hosts", kinds: ["host"] },
  { title: "Virtual machines", kinds: ["vm", "microvm"] },
];

const knownKinds = new Set(targetSections.flatMap((section) => section.kinds));

/**
 * Targets grouped into the fixed sections, plus an "Other" section for unknown
 * kinds when there are any.
 */
export function groupTargets(targets: Target[]): { title: string; targets: Target[] }[] {
  const groups = targetSections.map((section) => ({
    title: section.title,
    targets: targets.filter((target) => section.kinds.includes(target.kind)),
  }));
  const other = targets.filter((target) => !knownKinds.has(target.kind));
  return other.length > 0 ? [...groups, { title: "Other", targets: other }] : groups;
}
