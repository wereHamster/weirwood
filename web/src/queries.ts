import { keepPreviousData, QueryClient, queryOptions } from "@tanstack/react-query";

import { fetchJSON, isRetryable, type QueryResult, type Sample, type Series, type Target } from "./api";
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

/**
 * A query against `/api/targets/{id}/query`. `selector` is a Prometheus series selector.
 */
export interface MetricQuery {
  selector: string;
  rate?: boolean;
  agg?: "sum" | "avg" | "min" | "max";
  by?: string[];
}

export type TimeWindow = { range: RangeKey } | { lastSeconds: number };

export interface MetricQueryOptions {
  window: TimeWindow;
  /**
   * @defaultValue 300
   */
  points?: number;
}

export function metricQuery(targetId: string, query: MetricQuery, options: MetricQueryOptions) {
  const { window, points = 300 } = options;

  return queryOptions({
    queryKey: ["targets", targetId, "query", query, window, points],
    queryFn: () => {
      const to = Math.floor(Date.now() / 1000);
      const seconds = "range" in window ? ranges[window.range].seconds : window.lastSeconds;
      const params = new URLSearchParams({
        selector: query.selector,
        from: String(to - seconds),
        to: String(to),
        points: String(points),
      });
      if (query.rate) {
        params.set("rate", "true");
      }
      if (query.agg) {
        params.set("agg", query.agg);
      }
      if (query.by) {
        params.set("by", query.by.join(","));
      }
      return fetchJSON<QueryResult>(`/api/targets/${encodeURIComponent(targetId)}/query?${params}`);
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}
