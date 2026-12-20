import {
  isTodoPlaceholder,
  type Certificate,
  type CertificateBreakdownItem,
  type CertificatesFile,
  type EducationClimbItem,
  type EducationEntry,
  type EducationFile,
  type Project,
  type ProjectContribution,
  type ProjectLink,
  type ProjectMedia,
  type ProjectsFile,
  type TechnologiesFile,
  type Technology,
} from "@portfolio/shared";

export interface FieldIssue {
  path: string;
  label?: string;
  message: string;
}

export interface RawValidationIssue {
  path: ReadonlyArray<PropertyKey | string | number> | string;
  message: string;
  code?: string;
  origin?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  expected?: string;
  format?: string;
  divisor?: number | bigint;
  values?: readonly unknown[];
  input?: unknown;
}

export type LabelResolver = (path: string) => string;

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

const FIELD_LABELS: Readonly<Record<string, string>> = {
  id: "ID",
  slug: "Slug",
  title: "Title",
  name: "Name",
  handle: "Handle",
  role: "Role",
  tagline: "Tagline",
  bio: "Bio",
  about: "About",
  paragraphs: "Paragraphs",
  location: "Location",
  availability: "Availability",
  email: "Email",
  socials: "Social links",
  summary: "Summary",
  period: "Period",
  ownership: "Ownership",
  featured: "Featured",
  tags: "Tags",
  technologyIds: "Technologies",
  description: "Description",
  problem: "Problem",
  architecture: "Architecture",
  contribution: "My contribution",
  modules: "Modules",
  features: "Features",
  highlights: "Highlights",
  limits: "Known limits",
  stack: "Stack",
  media: "Media",
  src: "Image URL",
  alt: "Alt text",
  provider: "Video provider",
  caption: "Caption",
  links: "Links",
  kind: "Kind",
  label: "Label",
  href: "URL",
  issuer: "Issuer",
  issuedDate: "Issued date",
  fileUrl: "File link",
  status: "Status",
  shortNote: "Short card note",
  note: "Note",
  session: "Session",
  duration: "Duration",
  grade: "Grade",
  score: "Score",
  breakdown: "Score breakdown",
  value: "Value",
  category: "Category",
  group: "Group",
  usedIn: "Used in projects",
  education: "Education",
  institution: "Institution",
  degree: "Degree",
  field: "Field of study",
  expectedGraduation: "Expected graduation",
  expectedYear: "Expected year",
  cgpa: "Current CGPA",
  notes: "Notes",
  climb: "Checkpoints",
  level: "Level",
  eyebrow: "Eyebrow",
  subtitle: "Subtitle",
  body: "Body",
};

function toSentenceLabel(segment: string): string {
  const mapped = FIELD_LABELS[segment];
  if (mapped) {
    return mapped;
  }
  const spaced = segment
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!spaced) {
    return segment;
  }
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

function getTrimmedStringField(
  data: unknown,
  path: readonly (string | number)[],
  keys: readonly string[],
): string | null {
  for (const key of keys) {
    const val = getIn(data, [...path, key]);
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

/**
 * Converts a canonical dot-separated schema path (e.g. "projects.4.slug")
 * into a human-friendly path using 1-based numbers or item titles/names.
 */
export function formatReadablePath(
  rawPath: ReadonlyArray<PropertyKey | string | number> | string,
  draftData?: unknown,
): string {
  const canonical = formatIssuePath(rawPath);
  if (canonical === "(root)" || canonical === "") {
    return "Form";
  }

  const segments = canonical.split(".");
  const parts: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg === undefined) continue;
    const nextSeg = segments[i + 1];
    const isNextNumeric = nextSeg !== undefined && /^\d+$/.test(nextSeg);

    if (isNextNumeric) {
      const idx = Number(nextSeg);
      const itemBasePath: (string | number)[] = segments
        .slice(0, i + 1)
        .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
      itemBasePath.push(idx);

      if (seg === "projects") {
        const title = getTrimmedStringField(draftData, itemBasePath, ["title"]);
        parts.push(title ?? `Project ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "certificates") {
        const title = getTrimmedStringField(draftData, itemBasePath, ["title"]);
        parts.push(title ?? `Certificate ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "technologies") {
        const name = getTrimmedStringField(draftData, itemBasePath, ["name"]);
        parts.push(name ?? `Skill ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "climb") {
        const title = getTrimmedStringField(draftData, itemBasePath, ["title"]);
        parts.push(title ?? `Checkpoint ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "education") {
        const title = getTrimmedStringField(draftData, itemBasePath, [
          "degree",
          "institution",
        ]);
        parts.push(title ?? `Education ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "socials") {
        const label = getTrimmedStringField(draftData, itemBasePath, ["label"]);
        parts.push(label ? `Social (${label})` : `Social link ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "links") {
        const label = getTrimmedStringField(draftData, itemBasePath, ["label"]);
        parts.push(label ? `Link (${label})` : `Link ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "media") {
        const label = getTrimmedStringField(draftData, itemBasePath, [
          "title",
          "caption",
          "alt",
        ]);
        parts.push(label ? `Media (${label})` : `Media ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "breakdown") {
        const label = getTrimmedStringField(draftData, itemBasePath, ["label"]);
        parts.push(label ? `Row (${label})` : `Breakdown row ${idx + 1}`);
        i += 1;
        continue;
      }
      if (seg === "paragraphs") {
        parts.push(`Paragraph ${idx + 1}`);
        i += 1;
        continue;
      }
    }

    if (/^\d+$/.test(seg)) {
      parts.push(`Item ${Number(seg) + 1}`);
    } else {
      parts.push(toSentenceLabel(seg));
    }
  }

  return parts.join(" · ") || "Form";
}

/**
 * Turns a Zod v4 or API validation issue into plain, actionable text.
 */
export function humanizeIssue(
  issue: RawValidationIssue,
  labelFor?: LabelResolver,
): string {
  const canonicalPath = formatIssuePath(issue.path);
  const label = labelFor
    ? labelFor(canonicalPath)
    : formatReadablePath(canonicalPath);
  const msg = issue.message.trim();

  if (/^Duplicate\s+/i.test(msg)) {
    return "That value is already used. Pick a different one";
  }

  if (
    msg === "URL must be an https:// URL or a safe local path" ||
    (issue.code === "invalid_format" && issue.format === "url") ||
    /invalid url/i.test(msg)
  ) {
    return "Enter a full https:// link (or a path starting with /)";
  }

  if (
    (issue.code === "invalid_format" && issue.format === "email") ||
    /invalid email/i.test(msg)
  ) {
    return "Enter a valid email address";
  }

  if (issue.code === "invalid_format") {
    return "Enter a value in a valid format";
  }

  if (issue.code === "too_small") {
    const minNum = issue.minimum !== undefined ? Number(issue.minimum) : 1;
    if (issue.origin === "array" || issue.origin === "set") {
      return minNum <= 1
        ? "Add at least one item"
        : `Add at least ${minNum} items`;
    }
    if (
      issue.origin === "number" ||
      issue.origin === "int" ||
      issue.origin === "bigint"
    ) {
      return `Enter a number of at least ${minNum}`;
    }
    return minNum <= 1
      ? "This field is required"
      : `Enter at least ${minNum} characters`;
  }

  const tooSmallStringMatch = msg.match(
    /^Too small: expected string to have >=(\d+) characters?/i,
  );
  if (tooSmallStringMatch) {
    const minNum = Number(tooSmallStringMatch[1]);
    return minNum <= 1
      ? "This field is required"
      : `Enter at least ${minNum} characters`;
  }

  const tooSmallArrayMatch = msg.match(
    /^Too small: expected array to have >=(\d+) items?/i,
  );
  if (tooSmallArrayMatch) {
    const minNum = Number(tooSmallArrayMatch[1]);
    return minNum <= 1
      ? "Add at least one item"
      : `Add at least ${minNum} items`;
  }

  const tooSmallNumberMatch = msg.match(
    /^Too small: expected (?:number|int|bigint) to be >=([-\d.]+)/i,
  );
  if (tooSmallNumberMatch?.[1]) {
    return `Enter a number of at least ${tooSmallNumberMatch[1]}`;
  }

  if (issue.code === "too_big") {
    const maxNum = issue.maximum !== undefined ? String(issue.maximum) : "";
    if (issue.origin === "array" || issue.origin === "set") {
      return maxNum
        ? `Keep this list to ${maxNum} items or fewer`
        : "Too many items in this list";
    }
    if (
      issue.origin === "number" ||
      issue.origin === "int" ||
      issue.origin === "bigint"
    ) {
      return maxNum
        ? `Enter a number of at most ${maxNum}`
        : "Number is too large";
    }
    return maxNum
      ? `Keep this to ${maxNum} characters or fewer`
      : "This value is too long";
  }

  const tooBigStringMatch = msg.match(
    /^Too big: expected string to have <=(\d+) characters?/i,
  );
  if (tooBigStringMatch?.[1]) {
    return `Keep this to ${tooBigStringMatch[1]} characters or fewer`;
  }

  const tooBigArrayMatch = msg.match(
    /^Too big: expected array to have <=(\d+) items?/i,
  );
  if (tooBigArrayMatch?.[1]) {
    return `Keep this list to ${tooBigArrayMatch[1]} items or fewer`;
  }

  const tooBigNumberMatch = msg.match(
    /^Too big: expected (?:number|int|bigint) to be <=([-\d.]+)/i,
  );
  if (tooBigNumberMatch?.[1]) {
    return `Enter a number of at most ${tooBigNumberMatch[1]}`;
  }

  if (
    issue.code === "invalid_value" ||
    /^Invalid option:/i.test(msg) ||
    /^Invalid enum value/i.test(msg)
  ) {
    return "Choose one of the listed options";
  }

  if (issue.code === "invalid_type" || /^Invalid input: expected /i.test(msg)) {
    if (
      issue.input === undefined ||
      issue.input === null ||
      /received (?:undefined|null)/i.test(msg)
    ) {
      return "This field is required";
    }
    if (issue.expected === "boolean" || /expected boolean/i.test(msg)) {
      return "Choose yes or no";
    }
    if (issue.expected === "array" || /expected array/i.test(msg)) {
      return "Expected a list of items";
    }
    if (issue.expected === "object" || /expected object/i.test(msg)) {
      return label && label !== "Form"
        ? `Check the fields in ${label}`
        : "Check all fields in this entry";
    }
    if (
      issue.expected === "number" ||
      issue.expected === "int" ||
      /expected (?:number|int)/i.test(msg)
    ) {
      return "Enter a valid number";
    }
    return "Enter a valid value";
  }

  if (issue.code === "invalid_union" || /^Invalid input$/i.test(msg)) {
    return label && label !== "Form"
      ? `Check the fields in ${label}`
      : "Choose one of the supported options";
  }

  if (issue.code === "unrecognized_keys" || /^Unrecognized key/i.test(msg)) {
    return label && label !== "Form"
      ? `${label} contains an unsupported field`
      : "Contains an unsupported field";
  }

  if (issue.code === "not_multiple_of" || /not a multiple of/i.test(msg)) {
    return issue.divisor !== undefined
      ? `Enter a multiple of ${String(issue.divisor)}`
      : "Enter a valid step value";
  }

  if (!msg) {
    return label && label !== "Form"
      ? `${label} is invalid`
      : "Enter a valid value";
  }

  return msg;
}

export function toFieldIssues(
  issues: ReadonlyArray<RawValidationIssue>,
  draftData?: unknown,
): FieldIssue[] {
  const resolveLabel: LabelResolver = (path) =>
    formatReadablePath(path, draftData);
  return issues.map((issue) => {
    const path = formatIssuePath(issue.path);
    return {
      path,
      label: resolveLabel(path),
      message: humanizeIssue(issue, resolveLabel),
    };
  });
}

export function mapIssuesToPaths(
  issues: ReadonlyArray<RawValidationIssue>,
  draftData?: unknown,
): Record<string, string> {
  const mapped: Record<string, string> = {};
  const resolved = toFieldIssues(issues, draftData);
  for (const issue of resolved) {
    if (mapped[issue.path] === undefined) {
      mapped[issue.path] = issue.message;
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
      const caption = cleanOptionalString(item.caption);
      const src = cleanOptionalString(item.src);
      const id = cleanOptionalString(item.id);
      if (item.provider === "drive" && id !== undefined) {
        return {
          type: "image",
          provider: "drive",
          id,
          alt: item.alt,
          ...(caption !== undefined ? { caption } : {}),
        };
      }
      return {
        type: "image",
        ...(src !== undefined ? { src } : {}),
        ...(item.provider !== undefined ? { provider: item.provider } : {}),
        ...(id !== undefined ? { id } : {}),
        alt: item.alt,
        ...(caption !== undefined ? { caption } : {}),
      };
    }
    if (item.type === "video") {
      const caption = cleanOptionalString(item.caption);
      return {
        type: "video",
        provider: item.provider,
        id: item.id,
        title: item.title,
        ...(caption !== undefined ? { caption } : {}),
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

function cleanBreakdown(
  breakdown: readonly CertificateBreakdownItem[] | undefined,
): CertificateBreakdownItem[] | undefined {
  if (!breakdown || breakdown.length === 0) {
    return undefined;
  }
  return breakdown.map((item) => ({ label: item.label, value: item.value }));
}

export function normalizeCertificateForSave(
  certificate: Certificate,
): Certificate {
  const issuer = cleanOptionalString(certificate.issuer);
  const issuedDate = cleanOptionalString(certificate.issuedDate);
  const description = cleanOptionalString(certificate.description);
  const fileUrl = cleanOptionalString(certificate.fileUrl);
  const label = cleanOptionalString(certificate.label);
  const shortNote = cleanOptionalString(certificate.shortNote);
  const note = cleanOptionalString(certificate.note);
  const session = cleanOptionalString(certificate.session);
  const duration = cleanOptionalString(certificate.duration);
  const grade = cleanOptionalString(certificate.grade);
  const score = cleanOptionalString(certificate.score);
  const breakdown = cleanBreakdown(certificate.breakdown);

  return {
    id: certificate.id,
    title: certificate.title,
    ...(issuer !== undefined ? { issuer } : {}),
    ...(issuedDate !== undefined ? { issuedDate } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(fileUrl !== undefined ? { fileUrl } : {}),
    ...(certificate.status !== undefined ? { status: certificate.status } : {}),
    ...(certificate.kind !== undefined ? { kind: certificate.kind } : {}),
    ...(label !== undefined ? { label } : {}),
    ...(shortNote !== undefined ? { shortNote } : {}),
    ...(note !== undefined ? { note } : {}),
    ...(session !== undefined ? { session } : {}),
    ...(duration !== undefined ? { duration } : {}),
    ...(grade !== undefined ? { grade } : {}),
    ...(score !== undefined ? { score } : {}),
    ...(breakdown !== undefined ? { breakdown } : {}),
  };
}

export function normalizeCertificatesFileForSave(
  file: CertificatesFile,
): CertificatesFile {
  return {
    certificates: file.certificates.map(normalizeCertificateForSave),
  };
}

export function normalizeTechnologyForSave(technology: Technology): Technology {
  const usedIn = cleanOptionalStringArray(technology.usedIn);
  const note = cleanOptionalString(technology.note);

  return {
    id: technology.id,
    name: technology.name,
    category: technology.category,
    ...(technology.group !== undefined ? { group: technology.group } : {}),
    ...(usedIn !== undefined ? { usedIn } : {}),
    ...(note !== undefined ? { note } : {}),
  };
}

export function normalizeTechnologiesFileForSave(
  file: TechnologiesFile,
): TechnologiesFile {
  return {
    technologies: file.technologies.map(normalizeTechnologyForSave),
  };
}

export function normalizeEducationEntryForSave(
  entry: EducationEntry,
): EducationEntry {
  const field = cleanOptionalString(entry.field);
  const expectedGraduation = cleanOptionalString(entry.expectedGraduation);
  const expectedYear = cleanOptionalString(entry.expectedYear);
  const cgpa = cleanOptionalString(entry.cgpa);
  const notes = cleanOptionalString(entry.notes);

  return {
    id: entry.id,
    institution: entry.institution,
    degree: entry.degree,
    ...(field !== undefined ? { field } : {}),
    ...(expectedGraduation !== undefined ? { expectedGraduation } : {}),
    ...(expectedYear !== undefined ? { expectedYear } : {}),
    ...(cgpa !== undefined ? { cgpa } : {}),
    ...(notes !== undefined ? { notes } : {}),
  };
}

export function normalizeEducationClimbItemForSave(
  item: EducationClimbItem,
): EducationClimbItem {
  const subtitle = cleanOptionalString(item.subtitle);
  const tags = cleanOptionalStringArray(item.tags);

  return {
    id: item.id,
    level: item.level,
    label: item.label,
    eyebrow: item.eyebrow,
    title: item.title,
    ...(subtitle !== undefined ? { subtitle } : {}),
    body: item.body,
    ...(tags !== undefined ? { tags } : {}),
  };
}

export function normalizeEducationFileForSave(
  file: EducationFile,
): EducationFile {
  return {
    education: file.education.map(normalizeEducationEntryForSave),
    climb: file.climb.map(normalizeEducationClimbItemForSave),
  };
}

/**
 * Returns every project whose technologyIds includes the given technology ID.
 */
export function findProjectsUsingTechnology(
  projects: readonly Project[],
  technologyId: string,
): Project[] {
  return projects.filter(
    (project) => project.technologyIds?.includes(technologyId) ?? false,
  );
}

export function getFieldElementId(path: string): string {
  return `admin-field-${path.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}
