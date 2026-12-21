import {
  GithubPublicResponseSchema,
  type GithubPublicResponse,
} from "@portfolio/shared";
import {
  fetchWithSingleRetry,
  type ServerFetchRetryOptions,
} from "./server-fetch";

/**
 * Server-side loader for the GitHub activity snapshot.
 * Retries once after a transient error/502/503/504, and returns null if
 * API_ORIGIN is unset, the API fails, or the payload is invalid.
 */
export async function getGithubSnapshot(
  options?: {
    apiOrigin?: string;
    retryOptions?: Partial<
      Pick<
        ServerFetchRetryOptions,
        "fetchImpl" | "sleep" | "retryDelayMs" | "timeoutMs"
      >
    >;
  },
): Promise<GithubPublicResponse | null> {
  const rawOrigin = options?.apiOrigin ?? process.env.API_ORIGIN;
  const apiOrigin = rawOrigin?.trim().replace(/\/+$/, "");
  if (!apiOrigin) {
    return null;
  }

  try {
    const response = await fetchWithSingleRetry(
      `${apiOrigin}/api/github`,
      {
        next: { revalidate: 3600, tags: ["github-data"] },
        headers: { Accept: "application/json" },
      },
      {
        timeoutMs: options?.retryOptions?.timeoutMs ?? 8_000,
        retryDelayMs: options?.retryOptions?.retryDelayMs,
        fetchImpl: options?.retryOptions?.fetchImpl,
        sleep: options?.retryOptions?.sleep,
      },
    );

    if (!response.ok) {
      return null;
    }

    const raw: unknown = await response.json();
    const parsed = GithubPublicResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}
