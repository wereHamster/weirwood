import { keepPreviousData, QueryClient, queryOptions } from "@tanstack/react-query";

import { type Chart, fetchJSON, isRetryable, type Sample, type Series, type Target } from "./api";
import { type RangeKey, ranges } from "./ranges";

const maxAttempts = 4;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => failureCount < maxAttempts - 1 && isRetryable(error),
    },
  },
});

export const targetsQuery = queryOptions({
  queryKey: ["targets"],
  queryFn: () => fetchJSON<Target[]>("/api/targets"),
});

export function seriesQuery(targetId: string) {
  return queryOptions({
    queryKey: ["targets", targetId, "series"],
    queryFn: () => fetchJSON<Series[]>(`/api/targets/${encodeURIComponent(targetId)}/series`),
  });
}

export function samplesQuery(seriesId: number) {
  return queryOptions({
    queryKey: ["series", seriesId, "samples"],
    queryFn: () => fetchJSON<Sample[]>(`/api/series/${seriesId}/samples`),
    refetchInterval: 15_000,
  });
}

export type ChartKind = "cpu" | "memory";

export function chartQuery(targetId: string, kind: ChartKind, range: RangeKey) {
  return queryOptions({
    queryKey: ["targets", targetId, "charts", kind, range],
    queryFn: () => {
      const to = Math.floor(Date.now() / 1000);
      const from = to - ranges[range].seconds;
      return fetchJSON<Chart>(
        `/api/targets/${encodeURIComponent(targetId)}/charts/${kind}?from=${from}&to=${to}&points=300`,
      );
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}
