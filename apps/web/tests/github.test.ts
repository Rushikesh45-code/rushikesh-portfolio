import type {
  GithubContributionCalendar,
  GithubPinnedRepo,
  Project,
} from "@portfolio/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGithubSnapshot } from "@/lib/github";
import {
  buildGrid,
  formatDay,
  levelColor,
  monthLabels,
} from "@/lib/github-heatmap";
import { findPinnedForProject, normalizeRepoUrl } from "@/lib/repo-match";

describe("github-heatmap helpers", () => {
  it("levelColor returns valid palette colors for 0..4 and clamps out-of-range inputs", () => {
    expect(levelColor(0)).toBe("#151517");
    expect(levelColor(1)).toBe("#5C1714");
    expect(levelColor(2)).toBe("#9E221B");
    expect(levelColor(3)).toBe("#E8352B");
    expect(levelColor(4)).toBe("#D9A441");
    expect(levelColor(-2)).toBe("#151517");
    expect(levelColor(99)).toBe("#D9A441");
  });

  it("formatDay renders UTC dates deterministically", () => {
    expect(formatDay("2026-12-14")).toBe("Mon 14 Dec 2026");
    expect(formatDay("2026-01-01")).toBe("Thu 1 Jan 2026");
    expect(formatDay("invalid-date")).toBe("invalid-date");
  });

  it("monthLabels emits spaced month markers and buildGrid builds cell positions and summaries", () => {
    const calendar: GithubContributionCalendar = {
      totalContributions: 12,
      weeks: [
        {
          days: [
            { date: "2026-01-04", count: 2, level: 1 },
            { date: "2026-01-05", count: 4, level: 2 },
          ],
        },
        {
          days: [{ date: "2026-01-11", count: 0, level: 0 }],
        },
        {
          days: [{ date: "2026-02-01", count: 6, level: 3 }],
        },
        {
          days: [{ date: "2026-02-08", count: 0, level: 0 }],
        },
      ],
    };

    const labels = monthLabels(calendar.weeks);
    expect(labels).toEqual([
      { col: 0, label: "Jan" },
      { col: 2, label: "Feb" },
    ]);

    const grid = buildGrid(calendar, { leftOffset: 30, topOffset: 18 });
    expect(grid.colCount).toBe(4);
    expect(grid.totalContributions).toBe(12);
    expect(grid.cells).toHaveLength(5);
    // 2026-01-04 is Sunday (row 0), col 0
    expect(grid.cells[0]).toMatchObject({
      date: "2026-01-04",
      col: 0,
      row: 0,
      x: 30,
      y: 18,
      title: "2 contributions on Sun 4 Jan 2026",
    });
    expect(grid.monthSummaries).toEqual([
      { monthKey: "2026-01", label: "Jan 2026", count: 6 },
      { monthKey: "2026-02", label: "Feb 2026", count: 6 },
    ]);
  });
});

describe("repo-match helpers", () => {
  const pinned: GithubPinnedRepo[] = [
    {
      name: "SwiftSearch",
      nameWithOwner: "Rushikesh45-code/SwiftSearch",
      url: "https://github.com/Rushikesh45-code/SwiftSearch",
      primaryLanguage: { name: "Python", color: "#3572A5" },
      stargazerCount: 4,
    },
  ];

  it("normalizeRepoUrl ignores case, trailing slashes, and .git", () => {
    expect(
      normalizeRepoUrl("HTTPS://GitHub.com/Rushikesh45-code/SwiftSearch.git/"),
    ).toBe("https://github.com/rushikesh45-code/swiftsearch");
    expect(
      normalizeRepoUrl("https://github.com/Rushikesh45-code/SwiftSearch///"),
    ).toBe("https://github.com/rushikesh45-code/swiftsearch");
    expect(normalizeRepoUrl("")).toBe("");
  });

  it("findPinnedForProject matches project repo link even with case/trailing slash/.git differences", () => {
    const matchingProject: Project = {
      id: "swiftsearch",
      slug: "swiftsearch",
      title: "SwiftSearch",
      summary: "Search engine",
      tags: ["Python"],
      links: [
        {
          kind: "repo",
          label: "GitHub",
          href: "https://github.com/rushikesh45-code/swiftsearch.git/",
        },
      ],
      featured: true,
    };

    const matched = findPinnedForProject(matchingProject, pinned);
    expect(matched?.name).toBe("SwiftSearch");

    const nonMatchingProject: Project = {
      ...matchingProject,
      id: "other",
      links: [
        {
          kind: "repo",
          label: "GitHub",
          href: "https://github.com/Rushikesh45-code/OtherRepo",
        },
      ],
    };
    expect(findPinnedForProject(nonMatchingProject, pinned)).toBeNull();
  });
});

describe("getGithubSnapshot", () => {
  const originalApiOrigin = process.env.API_ORIGIN;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    if (originalApiOrigin === undefined) {
      delete process.env.API_ORIGIN;
    } else {
      process.env.API_ORIGIN = originalApiOrigin;
    }
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns null when API_ORIGIN is unset, on network failure, non-OK status, or invalid schema without throwing", async () => {
    delete process.env.API_ORIGIN;
    await expect(getGithubSnapshot()).resolves.toBeNull();

    process.env.API_ORIGIN = "http://localhost:4000";

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(getGithubSnapshot()).resolves.toBeNull();

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response("Not ready", { status: 503 }));
    await expect(getGithubSnapshot()).resolves.toBeNull();

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
      );
    await expect(getGithubSnapshot()).resolves.toBeNull();
  });

  it("returns parsed snapshot when API responds with valid data", async () => {
    process.env.API_ORIGIN = "http://localhost:4000";
    const validPayload = {
      pinned: [],
      calendar: { totalContributions: 7, weeks: [] },
      syncedAt: "2026-12-20T12:00:00.000Z",
      stale: false,
    };

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(validPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const res = await getGithubSnapshot();
    expect(res).toEqual(validPayload);
  });
});
