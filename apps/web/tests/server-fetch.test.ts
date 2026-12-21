import { describe, expect, it, vi } from "vitest";
import { fetchPortfolioFromApi } from "../src/lib/content";
import { getGithubSnapshot } from "../src/lib/github";
import {
  DEFAULT_TRANSIENT_RETRY_DELAY_MS,
  fetchWithSingleRetry,
} from "../src/lib/server-fetch";

const SAMPLE_CONTENT_RESPONSE = {
  source: "database",
  versions: {
    site: 1,
    projects: 1,
    technologies: 1,
    certificates: 1,
    education: 1,
  },
  content: {
    site: {
      name: "Rushikesh Shedage",
      handle: "rushikesh",
      role: "Aspiring Backend Engineer",
      tagline: "Building reliable backend systems.",
      bio: "Bio",
      about: { paragraphs: ["Paragraph 1"] },
      location: "India",
      availability: "Open",
      email: "owner@example.test",
      socials: [],
    },
    projects: [],
    technologies: [],
    certificates: [],
    education: [],
    climb: [],
  },
};

const SAMPLE_GITHUB_RESPONSE = {
  pinned: [],
  calendar: {
    totalContributions: 0,
    weeks: [],
  },
  syncedAt: "2026-12-20T00:00:00.000Z",
  stale: false,
};

describe("server-side transient fetch retry (M6)", () => {
  it("retries once on 502 with 1.5s delay and succeeds for content fetch", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(SAMPLE_CONTENT_RESPONSE), { status: 200 }),
      );

    const content = await fetchPortfolioFromApi("https://api.example.test", {
      fetchImpl,
      sleep,
    });

    expect(content.site.name).toBe("Rushikesh Shedage");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(DEFAULT_TRANSIENT_RETRY_DELAY_MS);
  });

  it("stops after one retry when two consecutive 502s happen", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("bad gateway", { status: 502 }));

    await expect(
      fetchPortfolioFromApi("https://api.example.test", {
        fetchImpl,
        sleep,
      }),
    ).rejects.toThrow("API returned status 502");

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);

    const githubResult = await getGithubSnapshot({
      apiOrigin: "https://api.example.test",
      retryOptions: { fetchImpl, sleep },
    });
    expect(githubResult).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("does not retry on 404 or schema validation errors", async () => {
    const sleep = vi.fn(async () => {});
    const notFoundFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("not found", { status: 404 }));

    await expect(
      fetchPortfolioFromApi("https://api.example.test", {
        fetchImpl: notFoundFetch,
        sleep,
      }),
    ).rejects.toThrow("API returned status 404");
    expect(notFoundFetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();

    const invalidSchemaFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ bad: true }), { status: 200 }));

    await expect(
      fetchPortfolioFromApi("https://api.example.test", {
        fetchImpl: invalidSchemaFetch,
        sleep,
      }),
    ).rejects.toThrow("Invalid content response payload from API");
    expect(invalidSchemaFetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries once after an abort/timeout error and succeeds", async () => {
    const sleep = vi.fn(async () => {});
    const timeoutErr = new DOMException("The operation timed out.", "TimeoutError");
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce(
        new Response(JSON.stringify(SAMPLE_GITHUB_RESPONSE), { status: 200 }),
      );

    const snapshot = await getGithubSnapshot({
      apiOrigin: "https://api.example.test",
      retryOptions: { fetchImpl, sleep },
    });

    expect(snapshot).toEqual(SAMPLE_GITHUB_RESPONSE);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("never retries non-GET requests", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("bad gateway", { status: 502 }));

    const response = await fetchWithSingleRetry(
      "https://api.example.test/api/content",
      { method: "POST" },
      { timeoutMs: 5000, fetchImpl, sleep },
    );

    expect(response.status).toBe(502);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
