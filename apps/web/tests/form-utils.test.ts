import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ProjectsFileSchema, type ProjectsFile } from "@portfolio/shared";
import { describe, expect, it } from "vitest";
import {
  deepEqual,
  getIn,
  hasTodoString,
  mapIssuesToPaths,
  moveItem,
  normalizeProjectsFileForSave,
  removeItem,
  setIn,
  slugify,
} from "@/lib/form-utils";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const SEEDED_PROJECTS_PATH = path.resolve(
  currentDir,
  "../content/projects.json",
);

describe("form-utils", () => {
  it("moveItem moves items immutably and handles out-of-bounds cleanly", () => {
    const original = ["a", "b", "c"];
    const moved = moveItem(original, 0, 2);

    expect(moved).toEqual(["b", "c", "a"]);
    expect(original).toEqual(["a", "b", "c"]);
    expect(moveItem(original, -1, 1)).toEqual(["a", "b", "c"]);
    expect(moveItem(original, 0, 5)).toEqual(["a", "b", "c"]);
    expect(moveItem(original, 1, 1)).toEqual(["a", "b", "c"]);
  });

  it("removeItem removes by index immutably", () => {
    const original = [10, 20, 30];
    const removed = removeItem(original, 1);

    expect(removed).toEqual([10, 30]);
    expect(original).toEqual([10, 20, 30]);
    expect(removeItem(original, -1)).toEqual([10, 20, 30]);
    expect(removeItem(original, 3)).toEqual([10, 20, 30]);
  });

  it("getIn and setIn read and update nested object/array paths immutably", () => {
    const source = {
      site: {
        name: "Old",
        socials: [{ label: "GitHub", href: "https://github.com/a" }],
      },
    };

    expect(getIn(source, ["site", "socials", 0, "label"])).toBe("GitHub");
    expect(getIn(source, ["site", "missing", 2])).toBeUndefined();

    const updated = setIn(source, ["site", "socials", 0, "label"], "Code");
    expect(getIn(updated, ["site", "socials", 0, "label"])).toBe("Code");
    expect(getIn(source, ["site", "socials", 0, "label"])).toBe("GitHub");
  });

  it("deepEqual compares primitives, arrays, nested objects, and treats undefined optional keys as omitted", () => {
    expect(deepEqual({ a: 1, b: [2, 3] }, { b: [2, 3], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1, role: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual({ a: [1, 2] }, { a: [1, 3] })).toBe(false);
    expect(deepEqual(Number.NaN, Number.NaN)).toBe(true);
    expect(deepEqual(new Date(1000), new Date(1000))).toBe(true);
  });

  it("slugify generates lowercase hyphenated slugs and hasTodoString detects TODO placeholders", () => {
    expect(slugify("  SwiftSearch 2.0 (Beta)! ")).toBe("swiftsearch-2-0-beta");
    expect(slugify("---")).toBe("");

    expect(hasTodoString({ bio: "TODO: write bio" })).toBe(true);
    expect(hasTodoString({ bio: "Clean bio", tags: ["Python"] })).toBe(false);
  });

  it("seeded projects.json round-trips through normalizeProjectsFileForSave unchanged and valid", async () => {
    const raw = await readFile(SEEDED_PROJECTS_PATH, "utf-8");
    const seeded = ProjectsFileSchema.parse(JSON.parse(raw) as unknown);

    const normalized = normalizeProjectsFileForSave(seeded);
    expect(deepEqual(normalized, seeded)).toBe(true);
    expect(ProjectsFileSchema.safeParse(normalized).success).toBe(true);
  });

  it("normalizeProjectsFileForSave omits empty optional strings and arrays", () => {
    const draft: ProjectsFile = {
      projects: [
        {
          id: "demo",
          slug: "demo",
          title: "Demo",
          summary: "Summary",
          role: "   ",
          period: "",
          tags: ["Python"],
          technologyIds: ["  "],
          description: [],
          problem: [""],
          architecture: ["Core"],
          contribution: { summary: "   ", modules: [] },
          highlights: [],
          limits: [],
          stack: [],
          links: [],
          media: [],
          featured: false,
        },
      ],
    };

    const normalized = normalizeProjectsFileForSave(draft);
    expect(ProjectsFileSchema.safeParse(normalized).success).toBe(true);

    const p = normalized.projects[0];
    expect(p).toBeDefined();
    expect("role" in (p ?? {})).toBe(false);
    expect("period" in (p ?? {})).toBe(false);
    expect("technologyIds" in (p ?? {})).toBe(false);
    expect("description" in (p ?? {})).toBe(false);
    expect("problem" in (p ?? {})).toBe(false);
    expect("contribution" in (p ?? {})).toBe(false);
    expect("highlights" in (p ?? {})).toBe(false);
    expect("links" in (p ?? {})).toBe(false);
    expect("media" in (p ?? {})).toBe(false);
    expect(p?.architecture).toEqual(["Core"]);
  });

  it("maps duplicate slug and javascript: URL schema issues to the exact field paths", () => {
    const badDraft = {
      projects: [
        {
          id: "p1",
          slug: "shared-slug",
          title: "First",
          summary: "Summary 1",
          tags: ["Go"],
          links: [
            { kind: "repo", label: "Unsafe", href: "javascript:alert(1)" },
          ],
          featured: true,
        },
        {
          id: "p2",
          slug: "shared-slug",
          title: "Second",
          summary: "Summary 2",
          tags: ["Python"],
          featured: false,
        },
      ],
    };

    const parsed = ProjectsFileSchema.safeParse(badDraft);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const mapped = mapIssuesToPaths(parsed.error.issues);
      expect(mapped["projects.0.links.0.href"]).toBeDefined();
      expect(mapped["projects.1.slug"]).toContain("shared-slug");
    }
  });
});
