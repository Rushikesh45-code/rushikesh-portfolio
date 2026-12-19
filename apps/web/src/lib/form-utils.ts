import {
  isTodoPlaceholder,
  type Project,
  type ProjectContribution,
  type ProjectLink,
  type ProjectMedia,
  type ProjectsFile,
} from "@portfolio/shared";

export interface FieldIssue {
  path: string;
  message: string;
}

export function moveItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined && !(fromIndex in items)) {
    return [...items];
  }
  next.splice(toIndex, 0, moved as T);
  return next;
}

export function removeItem<T>(items: readonly T[], index: number): T[] {
  if (index < 0 || index >= items.length) {
    return [...items];
  }
  return items.filter((_, idx) => idx !== index);
}

export function getIn(
  obj: unknown,
  path: readonly (string | number)[],
): unknown {
  let current: unknown = obj;
  for (const segment of path) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (Array.isArray(current)) {
      if (typeof segment !== "number" || segment < 0 || segment >= current.length) {
        return undefined;
      }
      current = current[segment];
    } else if (typeof current === "object") {
      current = (current as Record<string, unknown>)[String(segment)];
    } else {
      return undefined;
    }
  }
  return current;
}

export function setIn<T>(
  obj: T,
  path: readonly (string | number)[],
  value: unknown,
): T {
  if (path.length === 0) {
    return value as T;
  }

  const [head, ...rest] = path;
  if (head === undefined) {
    return obj;
  }

  if (Array.isArray(obj) && typeof head === "number") {
    const next = [...obj];
    next[head] = setIn(next[head], rest, value);
    return next as unknown as T;
  }

  const baseObj =
    obj !== null && typeof obj === "object" && !Array.isArray(obj)
      ? (obj as Record<string, unknown>)
      : {};
  const key = String(head);

  if (typeof rest[0] === "number") {
    const existingChild = baseObj[key];
    const nextChild = Array.isArray(existingChild) ? existingChild : [];
    return {
      ...baseObj,
      [key]: setIn(nextChild, rest, value),
    } as T;
  }

  return {
    ...baseObj,
    [key]: setIn(baseObj[key], rest, value),
  } as T;
}

export function formatIssuePath(
  rawPath: ReadonlyArray<PropertyKey | string | number> | string,
): string {
  if (typeof rawPath === "string") {
    return rawPath.trim() || "(root)";
  }
  if (rawPath.length === 0) {
    return "(root)";
  }
  return rawPath.map((segment) => String(segment)).join(".");
}

export function toFieldIssues(
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey | string | number> | string;
    message: string;
  }>,
): FieldIssue[] {
  return issues.map((issue) => ({
    path: formatIssuePath(issue.path),
    message: issue.message,
  }));
}

export function mapIssuesToPaths(
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey | string | number> | string;
    message: string;
  }>,
): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const issue of issues) {
    const key = formatIssuePath(issue.path);
    if (mapped[key] === undefined) {
      mapped[key] = issue.message;
    }
  }
  return mapped;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }

  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) {
        return false;
      }
    }
    return true;
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a).filter((key) => a[key] !== undefined);
    const keysB = Object.keys(b).filter((key) => b[key] !== undefined);
    if (keysA.length !== keysB.length) {
      return false;
    }
    for (const key of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) {
        return false;
      }
      if (!deepEqual(a[key], b[key])) {
        return false;
      }
    }
    return true;
  }

  return false;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function hasTodoString(value: unknown): boolean {
  if (typeof value === "string") {
    return isTodoPlaceholder(value);
  }
  if (Array.isArray(value)) {
    return value.some(hasTodoString);
  }
  if (isPlainObject(value)) {
    return Object.values(value).some(hasTodoString);
  }
  return false;
}

function cleanOptionalString(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value.trim().length > 0 ? value : undefined;
}

function cleanOptionalStringArray(
  values: readonly string[] | undefined,
): string[] | undefined {
  if (!values) {
    return undefined;
  }
  const filtered = values.filter((item) => item.trim().length > 0);
  return filtered.length > 0 ? filtered : undefined;
}

function cleanContribution(
  contribution: ProjectContribution | undefined,
): ProjectContribution | undefined {
  if (!contribution) {
    return undefined;
  }
  const modules = cleanOptionalStringArray(contribution.modules);
  const summaryEmpty = contribution.summary.trim().length === 0;
  if (summaryEmpty && !modules) {
    return undefined;
  }
  return {
    summary: contribution.summary,
    ...(modules ? { modules } : {}),
  };
}

function cleanLinks(
  links: readonly ProjectLink[] | undefined,
): ProjectLink[] | undefined {
  if (!links || links.length === 0) {
    return undefined;
  }
  return [...links];
}

function cleanMedia(
  media: readonly ProjectMedia[] | undefined,
): ProjectMedia[] | undefined {
  if (!media || media.length === 0) {
    return undefined;
  }
  return media.map((item) => {
    if (item.type === "image") {
      return { type: "image", src: item.src, alt: item.alt };
    }
    if (item.type === "video") {
      return {
        type: "video",
        provider: item.provider,
        id: item.id,
        title: item.title,
      };
    }
    return { type: "placeholder", caption: item.caption };
  });
}

/**
 * Normalizes a Project record prior to validation/saving by omitting empty
 * optional strings, arrays, and empty contribution objects while preserving
 * non-empty fields verbatim.
 */
export function normalizeProjectForSave(project: Project): Project {
  const role = cleanOptionalString(project.role);
  const period = cleanOptionalString(project.period);
  const technologyIds = cleanOptionalStringArray(project.technologyIds);
  const description = cleanOptionalStringArray(project.description);
  const problem = cleanOptionalStringArray(project.problem);
  const architecture = cleanOptionalStringArray(project.architecture);
  const contribution = cleanContribution(project.contribution);
  const features = cleanOptionalStringArray(project.features);
  const highlights = cleanOptionalStringArray(project.highlights);
  const limits = cleanOptionalStringArray(project.limits);
  const stack = cleanOptionalStringArray(project.stack);
  const media = cleanMedia(project.media);
  const links = cleanLinks(project.links);

  return {
    id: project.id,
    slug: project.slug,
    title: project.title,
    summary: project.summary,
    ...(role !== undefined ? { role } : {}),
    ...(period !== undefined ? { period } : {}),
    ...(project.ownership !== undefined ? { ownership: project.ownership } : {}),
    tags: [...project.tags],
    ...(technologyIds !== undefined ? { technologyIds } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(problem !== undefined ? { problem } : {}),
    ...(architecture !== undefined ? { architecture } : {}),
    ...(contribution !== undefined ? { contribution } : {}),
    ...(features !== undefined ? { features } : {}),
    ...(highlights !== undefined ? { highlights } : {}),
    ...(limits !== undefined ? { limits } : {}),
    ...(stack !== undefined ? { stack } : {}),
    ...(media !== undefined ? { media } : {}),
    ...(links !== undefined ? { links } : {}),
    featured: project.featured,
  };
}

export function normalizeProjectsFileForSave(file: ProjectsFile): ProjectsFile {
  return {
    projects: file.projects.map(normalizeProjectForSave),
  };
}

export function getFieldElementId(path: string): string {
  return `admin-field-${path.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}
