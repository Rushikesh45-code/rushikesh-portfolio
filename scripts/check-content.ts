import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  CertificatesFileSchema,
  EducationFileSchema,
  PortfolioContentSchema,
  ProjectsFileSchema,
  SiteConfigSchema,
  TechnologiesFileSchema,
} from "@portfolio/shared";
import type { ZodType } from "zod";

const CONTENT_DIR = path.resolve(process.cwd(), "apps/web/content");

const FILE_SCHEMAS: Record<string, ZodType> = {
  "certificates.json": CertificatesFileSchema,
  "education.json": EducationFileSchema,
  "projects.json": ProjectsFileSchema,
  "site.json": SiteConfigSchema,
  "technologies.json": TechnologiesFileSchema,
};

function formatIssues(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): string {
  return issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
}

async function main(): Promise<void> {
  const entries = await readdir(CONTENT_DIR, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry: Dirent) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry: Dirent) => entry.name)
    .sort();

  const expectedFiles = Object.keys(FILE_SCHEMAS).sort();
  let hasError = false;

  for (const expected of expectedFiles) {
    if (!jsonFiles.includes(expected)) {
      console.error(`[FAIL] Missing expected content file: ${expected}`);
      hasError = true;
    }
  }

  const parsedFiles = new Map<string, unknown>();

  for (const fileName of jsonFiles) {
    const schema = FILE_SCHEMAS[fileName];
    if (!schema) {
      console.error(
        `[FAIL] ${fileName}: no matching schema registered in scripts/check-content.ts`,
      );
      hasError = true;
      continue;
    }

    const filePath = path.join(CONTENT_DIR, fileName);
    let raw: string;
    let parsed: unknown;
    try {
      raw = await readFile(filePath, "utf-8");
      parsed = JSON.parse(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[FAIL] ${fileName}: could not read/parse JSON (${message})`);
      hasError = true;
      continue;
    }

    const result = schema.safeParse(parsed);
    if (!result.success) {
      console.error(`[FAIL] ${fileName}:\n${formatIssues(result.error.issues)}`);
      hasError = true;
      continue;
    }

    parsedFiles.set(fileName, result.data);
    console.log(`[OK] ${fileName}`);
  }

  if (!hasError) {
    const site = parsedFiles.get("site.json");
    const projectsFile = parsedFiles.get("projects.json") as
      | { projects: unknown[] }
      | undefined;
    const technologiesFile = parsedFiles.get("technologies.json") as
      | { technologies: unknown[] }
      | undefined;
    const certificatesFile = parsedFiles.get("certificates.json") as
      | { certificates: unknown[] }
      | undefined;
    const educationFile = parsedFiles.get("education.json") as
      | { education: unknown[]; climb: unknown[] }
      | undefined;

    const assembled = PortfolioContentSchema.safeParse({
      site,
      projects: projectsFile?.projects,
      technologies: technologiesFile?.technologies,
      certificates: certificatesFile?.certificates,
      education: educationFile?.education,
      climb: educationFile?.climb,
    });

    if (!assembled.success) {
      console.error(
        `[FAIL] PortfolioContentSchema:\n${formatIssues(assembled.error.issues)}`,
      );
      hasError = true;
    } else {
      console.log("[OK] PortfolioContentSchema (combined)");
    }
  }

  if (hasError) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[FAIL] Unexpected error: ${message}`);
  process.exitCode = 1;
});
