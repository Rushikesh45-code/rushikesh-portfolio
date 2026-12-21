import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import {
  CertificatesFileSchema,
  ContentResponseSchema,
  EducationFileSchema,
  PortfolioContentSchema,
  ProjectsFileSchema,
  SiteConfigSchema,
  TechnologiesFileSchema,
  type Certificate,
  type EducationClimbItem,
  type EducationEntry,
  type PortfolioContent,
  type Project,
  type SiteConfig,
  type Technology,
} from "@portfolio/shared";
import type { ZodType } from "zod";
import { fetchWithSingleRetry, type ServerFetchRetryOptions } from "./server-fetch";

export type ContentSource =
  | "api"
  | "json"
  | "last-good-cache"
  | "fallback-placeholder";

export interface PortfolioSnapshot {
  content: PortfolioContent;
  meta: {
    source: ContentSource;
    stale: boolean;
    loadedAt: string;
  };
}

// Baseline schema-valid placeholder used only if no prior valid snapshot exists.
const FALLBACK_PLACEHOLDER_CONTENT: PortfolioContent = {
  site: {
    name: "TODO: add full name",
    handle: "TODO: add handle",
    role: "TODO: add role title",
    tagline: "TODO: add short tagline",
    bio: "TODO: add short bio.",
    about: {
      paragraphs: [
        "TODO: add About Me text: CS background, backend and systems interests, engineering journey",
      ],
    },
    location: "TODO: add location",
    availability: "TODO: add availability",
    email: "TODO: add contact email",
    socials: [],
  },
  projects: [],
  technologies: [],
  certificates: [],
  education: [],
  climb: [],
};

// In-memory cache of the most recent valid payload across ISR revalidations.
let lastGoodContent: PortfolioContent | null = null;

function resolveContentDirectory(): string {
  const configuredDir = process.env.PORTFOLIO_CONTENT_DIR?.trim();
  if (configuredDir) {
    return path.isAbsolute(configuredDir)
      ? configuredDir
      : path.resolve(process.cwd(), configuredDir);
  }
  return path.join(process.cwd(), "content");
}

async function readValidatedFile<T>(
  fileName: string,
  schema: ZodType<T>,
  contentDir: string,
): Promise<T> {
  const filePath = path.join(contentDir, fileName);
  const raw = await readFile(filePath, "utf-8");
  const parsed: unknown = JSON.parse(raw);
  const result = schema.safeParse(parsed);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid content in ${fileName}: ${issues}`);
  }

  return result.data;
}

export async function fetchPortfolioFromApi(
  apiOrigin: string,
  retryOptions?: Partial<Pick<ServerFetchRetryOptions, "fetchImpl" | "sleep" | "retryDelayMs" | "timeoutMs">>,
): Promise<PortfolioContent> {
  const response = await fetchWithSingleRetry(
    `${apiOrigin}/api/content`,
    {
      next: { revalidate: 60, tags: ["portfolio-content"] },
      headers: { Accept: "application/json" },
    },
    {
      timeoutMs: retryOptions?.timeoutMs ?? 10_000,
      retryDelayMs: retryOptions?.retryDelayMs,
      fetchImpl: retryOptions?.fetchImpl,
      sleep: retryOptions?.sleep,
    },
  );

  if (!response.ok) {
    throw new Error(`API returned status ${response.status}`);
  }

  const raw: unknown = await response.json();
  const parsed = ContentResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("Invalid content response payload from API");
  }

  return parsed.data.content;
}

/**
 * Single data-access entry point for portfolio content.
 * When API_ORIGIN is configured, fetches from the API first; during production
 * runtime revalidation errors are rethrown so Next.js keeps serving the last
 * good static page, while during build or dev it falls back to local JSON.
 */
export async function getPortfolioSnapshot(): Promise<PortfolioSnapshot> {
  const loadedAt = new Date().toISOString();
  const apiOrigin = process.env.API_ORIGIN?.trim().replace(/\/+$/, "");

  if (apiOrigin) {
    try {
      const content = await fetchPortfolioFromApi(apiOrigin);
      lastGoodContent = content;
      return {
        content,
        meta: {
          source: "api",
          stale: false,
          loadedAt,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      const isBuildPhase =
        process.env.NEXT_PHASE === "phase-production-build";
      const isDev = process.env.NODE_ENV === "development";

      if (!isBuildPhase && !isDev) {
        console.warn(
          `[content] Failed to fetch API content during revalidation: ${message}`,
        );
        throw error;
      }

      console.warn(
        `[content] API content unavailable (${message}); falling back to JSON`,
      );
    }
  }

  const contentDir = resolveContentDirectory();

  try {
    const [
      site,
      projectsFile,
      technologiesFile,
      certificatesFile,
      educationFile,
    ] = await Promise.all([
      readValidatedFile("site.json", SiteConfigSchema, contentDir),
      readValidatedFile("projects.json", ProjectsFileSchema, contentDir),
      readValidatedFile("technologies.json", TechnologiesFileSchema, contentDir),
      readValidatedFile("certificates.json", CertificatesFileSchema, contentDir),
      readValidatedFile("education.json", EducationFileSchema, contentDir),
    ]);

    const assembled = PortfolioContentSchema.parse({
      site,
      projects: projectsFile.projects,
      technologies: technologiesFile.technologies,
      certificates: certificatesFile.certificates,
      education: educationFile.education,
      climb: educationFile.climb,
    });

    lastGoodContent = assembled;

    return {
      content: assembled,
      meta: {
        source: "json",
        stale: false,
        loadedAt,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.warn(`[content] Failed to load fresh JSON content: ${message}`);

    if (lastGoodContent !== null) {
      return {
        content: lastGoodContent,
        meta: {
          source: "last-good-cache",
          stale: true,
          loadedAt,
        },
      };
    }

    return {
      content: FALLBACK_PLACEHOLDER_CONTENT,
      meta: {
        source: "fallback-placeholder",
        stale: true,
        loadedAt,
      },
    };
  }
}

const getCachedPortfolioSnapshot = cache(
  async (): Promise<PortfolioSnapshot> => getPortfolioSnapshot(),
);

export async function getPortfolioContent(): Promise<PortfolioContent> {
  const snapshot = await getCachedPortfolioSnapshot();
  return snapshot.content;
}

export async function getSiteConfig(): Promise<SiteConfig> {
  const content = await getPortfolioContent();
  return content.site;
}

export async function getProjects(): Promise<Project[]> {
  const content = await getPortfolioContent();
  return content.projects;
}

export async function getTechnologies(): Promise<Technology[]> {
  const content = await getPortfolioContent();
  return content.technologies;
}

export async function getCertificates(): Promise<Certificate[]> {
  const content = await getPortfolioContent();
  return content.certificates;
}

export async function getEducation(): Promise<EducationEntry[]> {
  const content = await getPortfolioContent();
  return content.education;
}

export async function getEducationClimb(): Promise<EducationClimbItem[]> {
  const content = await getPortfolioContent();
  return content.climb;
}
