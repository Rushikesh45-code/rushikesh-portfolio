import type { GithubPinnedRepo, Project } from "@portfolio/shared";

/**
 * Normalizes a repository URL for case-insensitive matching while ignoring a
 * trailing slash and optional ".git" suffix.
 */
export function normalizeRepoUrl(rawUrl: string): string {
  let cleaned = rawUrl.trim().toLowerCase();
  if (!cleaned) {
    return "";
  }

  try {
    const parsed = new URL(cleaned);
    cleaned = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    // Fall back to string normalization for non-URL inputs.
  }

  cleaned = cleaned.replace(/\/+$/, "");
  if (cleaned.endsWith(".git")) {
    cleaned = cleaned.slice(0, -4).replace(/\/+$/, "");
  }

  return cleaned;
}

/**
 * Finds the pinned repository matching a specific link href.
 */
export function findPinnedByHref(
  href: string,
  pinned: readonly GithubPinnedRepo[],
): GithubPinnedRepo | null {
  const target = normalizeRepoUrl(href);
  if (!target) {
    return null;
  }

  for (const repo of pinned) {
    if (normalizeRepoUrl(repo.url) === target) {
      return repo;
    }
  }

  return null;
}

/**
 * Finds the first pinned repository matching any link on a project.
 */
export function findPinnedForProject(
  project: Project,
  pinned: readonly GithubPinnedRepo[],
): GithubPinnedRepo | null {
  const links = project.links ?? [];
  for (const link of links) {
    const match = findPinnedByHref(link.href, pinned);
    if (match) {
      return match;
    }
  }
  return null;
}
