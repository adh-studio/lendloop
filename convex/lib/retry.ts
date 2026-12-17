export const MAX_DELIVERY_ATTEMPTS = 6;
const BASE_DELAY_MS = 15_000;
const MAX_DELAY_MS = 30 * 60_000;

/** Exponential backoff: 15s, 30s, 1m, 2m, 4m ... capped at 30 minutes. */
export function backoffMs(attempt: number): number {
  return Math.min(BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1), MAX_DELAY_MS);
}

/**
 * 4xx responses (except 408 and 429) mean the request itself is wrong, for
 * example a bad signature: retrying cannot help, so fail fast and loudly.
 */
export function isRetryableStatus(status: number): boolean {
  if (status === 408 || status === 429) return true;
  return status >= 500;
}
