import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CertificatesFileSchema,
  EducationFileSchema,
  ProjectsFileSchema,
  TechnologiesFileSchema,
  type CertificatesFile,
  type EducationFile,
  type Project,
  type ProjectsFile,
  type TechnologiesFile,
} from "@portfolio/shared";
import { describe, expect, it } from "vitest";
import {
  deepEqual,
  findProjectsUsingTechnology,
  formatReadablePath,
  getIn,
  hasTodoString,
  humanizeIssue,
  mapIssuesToPaths,
  moveItem,
  normalizeCertificatesFileForSave,
  normalizeEducationFileForSave,
  normalizeProjectsFileForSave,
  normalizeTechnologiesFileForSave,
  removeItem,
  setIn,
  slugify,
} from "@/lib/form-utils";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const SEEDED_PROJECTS_PATH = path.resolve(
  currentDir,
  "../content/projects.json",
);
const SEEDED_CERTIFICATES_PATH = path.resolve(
  currentDir,
  "../content/certificates.json",
);
const SEEDED_TECHNOLOGIES_PATH = path.resolve(
  currentDir,
  "../content/technologies.json",
);
const SEEDED_EDUCATION_PATH = path.resolve(
  currentDir,
  "../content/education.json",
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
      expect(mapped["projects.1.slug"]).toBe(
        "That value is already used. Pick a different one",
      );
    }
  });

  it("formatReadablePath converts raw schema paths to human-friendly labels and uses item titles when non-empty", () => {
    expect(formatReadablePath("projects.4.slug")).toBe("Project 5 · Slug");
    expect(formatReadablePath("certificates.1.fileUrl")).toBe(
      "Certificate 2 · File link",
    );
    expect(formatReadablePath("technologies.6.name")).toBe("Skill 7 · Name");
    expect(formatReadablePath("climb.1.body")).toBe("Checkpoint 2 · Body");
    expect(formatReadablePath("about.paragraphs.0")).toBe(
      "About · Paragraph 1",
    );

    const draft = {
      projects: [{ title: "SwiftSearch" }, { title: "   " }],
      certificates: [{ title: "Programming in Java" }],
      technologies: [{ name: "Node.js" }],
      climb: [{ title: "Foundations" }],
    };

    expect(formatReadablePath("projects.0.slug", draft)).toBe(
      "SwiftSearch · Slug",
    );
    expect(formatReadablePath("projects.1.slug", draft)).toBe(
      "Project 2 · Slug",
    );
    expect(formatReadablePath("certificates.0.fileUrl", draft)).toBe(
      "Programming in Java · File link",
    );
    expect(formatReadablePath("technologies.0.name", draft)).toBe(
      "Node.js · Name",
    );
    expect(formatReadablePath("climb.0.body", draft)).toBe(
      "Foundations · Body",
    );
  });

  it("humanizeIssue produces plain-language errors across at least ten issue types", () => {
    const labelFor = (path: string) => formatReadablePath(path);

    // 1. too_small string (min 1)
    expect(
      humanizeIssue(
        {
          code: "too_small",
          origin: "string",
          minimum: 1,
          path: ["projects", 0, "title"],
          message: "Too small: expected string to have >=1 characters",
        },
        labelFor,
      ),
    ).toBe("This field is required");

    // 2. too_small string (min > 1)
    expect(
      humanizeIssue(
        {
          code: "too_small",
          origin: "string",
          minimum: 5,
          path: ["tagline"],
          message: "Too small: expected string to have >=5 characters",
        },
        labelFor,
      ),
    ).toBe("Enter at least 5 characters");

    // 3. too_small array
    expect(
      humanizeIssue(
        {
          code: "too_small",
          origin: "array",
          minimum: 1,
          path: ["about", "paragraphs"],
          message: "Too small: expected array to have >=1 items",
        },
        labelFor,
      ),
    ).toBe("Add at least one item");

    // 4. too_small number
    expect(
      humanizeIssue(
        {
          code: "too_small",
          origin: "number",
          minimum: 2,
          path: ["count"],
          message: "Too small: expected number to be >=2",
        },
        labelFor,
      ),
    ).toBe("Enter a number of at least 2");

    // 5. too_big string
    expect(
      humanizeIssue(
        {
          code: "too_big",
          origin: "string",
          maximum: 200,
          path: ["bio"],
          message: "Too big: expected string to have <=200 characters",
        },
        labelFor,
      ),
    ).toBe("Keep this to 200 characters or fewer");

    // 6. too_big array
    expect(
      humanizeIssue(
        {
          code: "too_big",
          origin: "array",
          maximum: 20,
          path: ["tags"],
          message: "Too big: expected array to have <=20 items",
        },
        labelFor,
      ),
    ).toBe("Keep this list to 20 items or fewer");

    // 7. invalid URL (schema refinement or format)
    expect(
      humanizeIssue(
        {
          code: "custom",
          path: ["certificates", 0, "fileUrl"],
          message: "URL must be an https:// URL or a safe local path",
        },
        labelFor,
      ),
    ).toBe("Enter a full https:// link (or a path starting with /)");

    expect(
      humanizeIssue(
        {
          code: "invalid_format",
          format: "url",
          path: ["socials", 0, "href"],
          message: "Invalid URL",
        },
        labelFor,
      ),
    ).toBe("Enter a full https:// link (or a path starting with /)");

    // 8. duplicate field
    expect(
      humanizeIssue(
        {
          code: "custom",
          path: ["projects", 1, "slug"],
          message: 'Duplicate slug "swiftsearch"',
        },
        labelFor,
      ),
    ).toBe("That value is already used. Pick a different one");

    // 9. wrong enum (invalid_value)
    expect(
      humanizeIssue(
        {
          code: "invalid_value",
          values: ["languages", "backend"],
          path: ["technologies", 0, "category"],
          message: 'Invalid option: expected one of "languages"|"backend"',
        },
        labelFor,
      ),
    ).toBe("Choose one of the listed options");

    // 10. invalid_type missing (undefined/null) & wrong type (boolean)
    expect(
      humanizeIssue(
        {
          code: "invalid_type",
          expected: "string",
          input: undefined,
          path: ["site", "name"],
          message: "Invalid input: expected string, received undefined",
        },
        labelFor,
      ),
    ).toBe("This field is required");

    expect(
      humanizeIssue(
        {
          code: "invalid_type",
          expected: "boolean",
          input: "yes",
          path: ["projects", 0, "featured"],
          message: "Invalid input: expected boolean, received string",
        },
        labelFor,
      ),
    ).toBe("Choose yes or no");

    // 11. invalid email format
    expect(
      humanizeIssue(
        {
          code: "invalid_format",
          format: "email",
          path: ["email"],
          message: "Invalid email address",
        },
        labelFor,
      ),
    ).toBe("Enter a valid email address");

    // 12. unrecognized_keys
    expect(
      humanizeIssue(
        {
          code: "unrecognized_keys",
          path: ["projects", 0],
          message: 'Unrecognized key: "extra"',
        },
        labelFor,
      ),
    ).toBe("Project 1 contains an unsupported field");

    // 13. invalid_union
    expect(
      humanizeIssue(
        {
          code: "invalid_union",
          path: ["projects", 0, "media", 0],
          message: "Invalid input",
        },
        labelFor,
      ),
    ).toBe("Check the fields in Project 1 · Media 1");
  });

  it("seeded certificates.json, technologies.json, and education.json round-trip unchanged through their normalizers", async () => {
    const [rawCerts, rawTechs, rawEdu] = await Promise.all([
      readFile(SEEDED_CERTIFICATES_PATH, "utf-8"),
      readFile(SEEDED_TECHNOLOGIES_PATH, "utf-8"),
      readFile(SEEDED_EDUCATION_PATH, "utf-8"),
    ]);

    const seededCerts = CertificatesFileSchema.parse(
      JSON.parse(rawCerts) as unknown,
    );
    const normalizedCerts = normalizeCertificatesFileForSave(seededCerts);
    expect(deepEqual(normalizedCerts, seededCerts)).toBe(true);
    expect(CertificatesFileSchema.safeParse(normalizedCerts).success).toBe(true);

    const seededTechs = TechnologiesFileSchema.parse(
      JSON.parse(rawTechs) as unknown,
    );
    const normalizedTechs = normalizeTechnologiesFileForSave(seededTechs);
    expect(deepEqual(normalizedTechs, seededTechs)).toBe(true);
    expect(TechnologiesFileSchema.safeParse(normalizedTechs).success).toBe(true);

    const seededEdu = EducationFileSchema.parse(JSON.parse(rawEdu) as unknown);
    const normalizedEdu = normalizeEducationFileForSave(seededEdu);
    expect(deepEqual(normalizedEdu, seededEdu)).toBe(true);
    expect(EducationFileSchema.safeParse(normalizedEdu).success).toBe(true);
  });

  it("normalizers omit empty optional fields and keep climb always present", () => {
    const certDraft: CertificatesFile = {
      certificates: [
        {
          id: "cert-1",
          title: "Cert One",
          issuer: "  ",
          issuedDate: "",
          fileUrl: "",
          shortNote: "  ",
          note: "",
          description: "",
          session: "",
          duration: "",
          grade: "",
          score: "",
          breakdown: [],
        },
      ],
    };
    const normCerts = normalizeCertificatesFileForSave(certDraft);
    expect(CertificatesFileSchema.safeParse(normCerts).success).toBe(true);
    expect(normCerts.certificates[0]).toEqual({ id: "cert-1", title: "Cert One" });

    const techDraft: TechnologiesFile = {
      technologies: [
        {
          id: "python",
          name: "Python",
          category: "languages",
          usedIn: ["", "  "],
          note: "   ",
        },
      ],
    };
    const normTechs = normalizeTechnologiesFileForSave(techDraft);
    expect(TechnologiesFileSchema.safeParse(normTechs).success).toBe(true);
    expect(normTechs.technologies[0]).toEqual({
      id: "python",
      name: "Python",
      category: "languages",
    });

    const eduDraft: EducationFile = {
      education: [
        {
          id: "btech-cs",
          institution: "SIGCE",
          degree: "B.Tech",
          field: "",
          cgpa: " ",
          notes: "",
        },
      ],
      climb: [],
    };
    const normEdu = normalizeEducationFileForSave(eduDraft);
    expect(EducationFileSchema.safeParse(normEdu).success).toBe(true);
    expect(Array.isArray(normEdu.climb)).toBe(true);
    expect(normEdu.climb).toEqual([]);
    expect(normEdu.education[0]).toEqual({
      id: "btech-cs",
      institution: "SIGCE",
      degree: "B.Tech",
    });
  });

  it("findProjectsUsingTechnology identifies referencing projects so referenced technologies cannot be deleted", () => {
    const projects: Project[] = [
      {
        id: "swiftsearch",
        slug: "swiftsearch",
        title: "SwiftSearch",
        summary: "Search engine",
        tags: ["Python"],
        technologyIds: ["python"],
        featured: true,
      },
      {
        id: "agrinex",
        slug: "agrinex",
        title: "Agrinex",
        summary: "Platform",
        tags: ["Python", "FastAPI"],
        technologyIds: ["python", "fastapi"],
        featured: false,
      },
    ];

    const pythonRefs = findProjectsUsingTechnology(projects, "python");
    expect(pythonRefs.map((p) => p.title)).toEqual(["SwiftSearch", "Agrinex"]);

    const fastapiRefs = findProjectsUsingTechnology(projects, "fastapi");
    expect(fastapiRefs.map((p) => p.title)).toEqual(["Agrinex"]);

    expect(findProjectsUsingTechnology(projects, "go")).toEqual([]);
  });
});
