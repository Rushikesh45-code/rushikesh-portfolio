import {
  GithubPublicResponseSchema,
  type GithubPublicResponse,
} from "@portfolio/shared";

/**
 * Server-side loader for the GitHub activity snapshot.
 * Returns null if API_ORIGIN is unset, the API fails, or the payload is invalid.
 */
export async function getGithubSnapshot(): Promise<GithubPublicResponse | null> {
  const apiOrigin = process.env.API_ORIGIN?.trim().replace(/\/+$/, "");
  if (!apiOrigin) {
    return null;
  }

  try {
    const response = await fetch(`${apiOrigin}/api/github`, {
      next: { revalidate: 3600, tags: ["github-data"] },
      signal: AbortSignal.timeout(8_000),
      headers: { Accept: "application/json" },
    });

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
