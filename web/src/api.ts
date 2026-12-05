export interface Target {
  id: string;
  kind: string;
  name: string;
  attributes: Record<string, string>;
  ephemeral: boolean;
}

export interface Series {
  id: number;
  metric: string;
  attributes: Record<string, string>;
}

export type Sample = [ts: number, value: number];

export interface QueryResult {
  from: number;
  to: number;
  step: number;
  series: { labels: Record<string, string>; points: Sample[] }[];
}

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, url: string) {
    super(`Request to ${url} failed with status ${status}`);
    this.name = "HttpError";
    this.status = status;
  }
}

const retryableStatuses = [502, 503, 504];

export function isRetryable(error: unknown): boolean {
  if (error instanceof HttpError) {
    return retryableStatuses.includes(error.status);
  }
  return error instanceof TypeError;
}

export async function fetchJSON<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new HttpError(response.status, url);
  }
  return (await response.json()) as T;
}
