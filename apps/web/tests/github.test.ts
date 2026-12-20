import type {
  GithubContributionCalendar,
  GithubPinnedRepo,
  Project,
} from "@portfolio/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGithubSnapshot } from "@/lib/github";
import {
  buildGrid,
  clampTooltip,
  formatDay,
  formatTooltip,
  levelColor,
  monthLabels,
  moveFocus,
  sumForMonth,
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

  it("formatTooltip handles zero, singular, and plural counts in UTC", () => {
    expect(formatTooltip({ date: "2026-12-14", count: 0 })).toBe(
      "No contributions on Mon, 14 Dec 2026",
    );
    expect(formatTooltip({ date: "2026-12-15", count: 1 })).toBe(
      "1 contribution on Tue, 15 Dec 2026",
    );
    expect(formatTooltip({ date: "2026-01-04", count: 5 })).toBe(
      "5 contributions on Sun, 4 Jan 2026",
    );
    expect(formatTooltip({ date: "bad-date", count: 0 })).toBe(
      "No contributions on bad-date",
    );
  });

  it("sumForMonth sums contributions across split weeks and returns 0 for missing months or empty data", () => {
    const weeks = [
      {
        days: [
          { date: "2026-01-31", count: 3, level: 2 },
          { date: "2026-02-01", count: 4, level: 2 },
        ],
      },
      {
        days: [
          { date: "2026-02-08", count: 5, level: 3 },
          { date: "2026-02-15", count: 0, level: 0 },
        ],
      },
    ];

    expect(sumForMonth(weeks, 2026, 1)).toBe(3);
    expect(sumForMonth(weeks, 2026, 2)).toBe(9);
    expect(sumForMonth(weeks, 2026, 3)).toBe(0);
    expect(sumForMonth([], 2026, 1)).toBe(0);
  });

  it("moveFocus handles all navigation keys, partial weeks, empty days, and edge clamping", () => {
    // Col 0: partial week (Thu=4, Fri=5, Sat=6)
    // Col 1..4: full or partial weeks, Col 2 intentionally empty to test skipping empty col
    // Col 5: partial last week (Sun=0, Mon=1)
    const calendar: GithubContributionCalendar = {
      totalContributions: 10,
      weeks: [
        {
          days: [
            { date: "2026-01-01", count: 1, level: 1 }, // row 4 (Thu)
            { date: "2026-01-02", count: 0, level: 0 }, // row 5 (Fri)
            { date: "2026-01-03", count: 2, level: 1 }, // row 6 (Sat)
          ],
        },
        {
          days: [
            { date: "2026-01-04", count: 0, level: 0 }, // row 0
            { date: "2026-01-05", count: 1, level: 1 }, // row 1
            { date: "2026-01-06", count: 0, level: 0 }, // row 2
            { date: "2026-01-07", count: 1, level: 1 }, // row 3
            { date: "2026-01-08", count: 1, level: 1 }, // row 4
            { date: "2026-01-09", count: 0, level: 0 }, // row 5
            { date: "2026-01-10", count: 0, level: 0 }, // row 6
          ],
        },
        { days: [] }, // empty col 2
        {
          days: [
            { date: "2026-01-18", count: 1, level: 1 }, // col 3, row 0
            { date: "2026-01-24", count: 1, level: 1 }, // col 3, row 6
          ],
        },
        {
          days: [
            { date: "2026-01-25", count: 1, level: 1 }, // col 4, row 0
          ],
        },
        {
          days: [
            { date: "2026-02-01", count: 1, level: 1 }, // col 5, row 0 (Sun)
            { date: "2026-02-02", count: 1, level: 1 }, // col 5, row 1 (Mon)
          ],
        },
      ],
    };

    const grid = buildGrid(calendar);

    // Partial first week edges & Home/End
    expect(moveFocus(grid, { col: 0, row: 4 }, "ArrowLeft")).toEqual({ col: 0, row: 4 });
    expect(moveFocus(grid, { col: 0, row: 4 }, "ArrowUp")).toEqual({ col: 0, row: 4 });
    expect(moveFocus(grid, { col: 0, row: 5 }, "Home")).toEqual({ col: 0, row: 4 });
    expect(moveFocus(grid, { col: 0, row: 4 }, "End")).toEqual({ col: 0, row: 6 });

    // Moving left from col 1, row 1 into partial col 0 snaps to closest day (row 4)
    expect(moveFocus(grid, { col: 1, row: 1 }, "ArrowLeft")).toEqual({ col: 0, row: 4 });

    // ArrowRight skips empty col 2 cleanly
    expect(moveFocus(grid, { col: 1, row: 0 }, "ArrowRight")).toEqual({ col: 3, row: 0 });
    expect(moveFocus(grid, { col: 1, row: 0 }, "ArrowDown")).toEqual({ col: 1, row: 1 });

    // PageDown / PageUp jump up to 4 weeks and clamp at ends
    expect(moveFocus(grid, { col: 0, row: 4 }, "PageDown")).toEqual({ col: 4, row: 0 });
    expect(moveFocus(grid, { col: 5, row: 0 }, "PageUp")).toEqual({ col: 1, row: 0 });
    expect(moveFocus(grid, { col: 1, row: 2 }, "PageUp")).toEqual({ col: 0, row: 4 });

    // Last day clamping on partial last week
    expect(moveFocus(grid, { col: 5, row: 1 }, "ArrowRight")).toEqual({ col: 5, row: 1 });
    expect(moveFocus(grid, { col: 5, row: 1 }, "ArrowDown")).toEqual({ col: 5, row: 1 });
    expect(moveFocus(grid, { col: 5, row: 0 }, "End")).toEqual({ col: 5, row: 1 });

    // Empty grid safety & unknown key
    const emptyGrid = buildGrid({ totalContributions: 0, weeks: [] });
    expect(moveFocus(emptyGrid, { col: 0, row: 0 }, "ArrowRight")).toEqual({ col: 0, row: 0 });
    expect(moveFocus(grid, { col: 1, row: 1 }, "Enter")).toEqual({ col: 1, row: 1 });
  });

  it("clampTooltip positions above when space allows, flips below near top edge, and clamps horizontally", () => {
    const container = { left: 10, top: 20, width: 320, height: 180 };
    const tipSize = { width: 140, height: 28 };

    // Center cell -> top placement centered
    const center = clampTooltip(
      { left: 165, top: 100, width: 11, height: 11 },
      tipSize,
      container,
    );
    expect(center.placement).toBe("top");
    expect(center.left).toBe(100.5);
    expect(center.top).toBe(64);

    // Near left edge -> clamped to container.left + 4
    const leftEdge = clampTooltip(
      { left: 12, top: 100, width: 11, height: 11 },
      tipSize,
      container,
    );
    expect(leftEdge.left).toBe(14);
    expect(leftEdge.placement).toBe("top");

    // Near right edge -> clamped to container.left + container.width - tipSize.width - 4
    const rightEdge = clampTooltip(
      { left: 315, top: 100, width: 11, height: 11 },
      tipSize,
      container,
    );
    expect(rightEdge.left).toBe(186);

    // Near top edge -> flips below
    const topEdge = clampTooltip(
      { left: 165, top: 28, width: 11, height: 11 },
      tipSize,
      container,
    );
    expect(topEdge.placement).toBe("bottom");
    expect(topEdge.top).toBe(47);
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
