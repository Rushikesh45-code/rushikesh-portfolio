export const DEFAULT_TRANSIENT_RETRY_DELAY_MS = 1500;

const RETRYABLE_STATUSES = new Set([502, 503, 504]);

export interface ServerFetchRetryOptions {
  timeoutMs: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status);
}

/**
 * Fetches a server-side GET resource with at most ONE retry after a short delay
 * when a transient network/timeout error or 502/503/504 status occurs.
 * Never retries non-GET methods, 4xx responses, or caller schema errors.
 */
export async function fetchWithSingleRetry(
  url: string,
  init: RequestInit | undefined,
  options: ServerFetchRetryOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const retryDelayMs =
    options.retryDelayMs ?? DEFAULT_TRANSIENT_RETRY_DELAY_MS;
  const method = (init?.method ?? "GET").toUpperCase();
  const canRetryMethod = method === "GET";

  try {
    const firstResponse = await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(options.timeoutMs),
    });

    if (!canRetryMethod || !isRetryableStatus(firstResponse.status)) {
      return firstResponse;
    }

    // Drain/cancel the transient upstream body before issuing the single retry.
    await firstResponse.body?.cancel().catch(() => {});
  } catch (error) {
    if (!canRetryMethod) {
      throw error;
    }
  }

  await sleep(retryDelayMs);

  return fetchImpl(url, {
    ...init,
    signal: AbortSignal.timeout(options.timeoutMs),
  });
}
