export const ranges = {
  "1h": { label: "1 hour", seconds: 3600 },
  "6h": { label: "6 hours", seconds: 6 * 3600 },
  "24h": { label: "24 hours", seconds: 24 * 3600 },
  "7d": { label: "7 days", seconds: 7 * 24 * 3600 },
} as const;

export type RangeKey = keyof typeof ranges;

export const defaultRange: RangeKey = "1h";

export function parseRange(value: unknown): RangeKey | undefined {
  return typeof value === "string" && Object.hasOwn(ranges, value) ? (value as RangeKey) : undefined;
}
