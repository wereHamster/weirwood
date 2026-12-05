import { QueryClient, queryOptions } from "@tanstack/react-query";

import { fetchJSON, isRetryable, type Sample, type Series, type Target } from "./api";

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
