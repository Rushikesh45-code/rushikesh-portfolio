import { z } from "zod";

function checkUniqueField<T>(
  items: readonly T[],
  getKey: (item: T) => string,
  fieldName: string,
  ctx: z.RefinementCtx,
): void {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const key = getKey(item);
    if (seen.has(key)) {
      ctx.addIssue({
        code: "custom",
        path: [i, fieldName],
        message: `Duplicate ${fieldName} "${key}"`,
      });
    } else {
      seen.add(key);
    }
  }
}

export function isTodoPlaceholder(value: string): boolean {
  return value.trim().toUpperCase().startsWith("TODO:");
}

export function isSafeExternalOrLocalHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || isTodoPlaceholder(trimmed) || trimmed.startsWith("//")) {
    return false;
  }
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("#")
  );
}

export function isSafeContentUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!isSafeExternalOrLocalHref(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("/")) {
    return true;
  }
  if (trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  return false;
}

const SafeContentUrlSchema = z
  .string()
  .min(1)
  .refine(isSafeContentUrl, {
    error: "URL must be an https:// URL or a safe local path",
  });

export const SocialLinkSchema = z.object({
  label: z.string().min(1),
  href: SafeContentUrlSchema,
});

export const AboutSectionSchema = z.object({
  paragraphs: z.array(z.string().min(1)),
});

export const SiteConfigSchema = z.object({
  name: z.string().min(1),
  handle: z.string().min(1),
  role: z.string().min(1),
  tagline: z.string().min(1),
  bio: z.string().min(1),
  about: AboutSectionSchema,
  location: z.string().min(1),
  availability: z.string().min(1),
  email: z.string().min(1),
  socials: z.array(SocialLinkSchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.label, "label", ctx);
    checkUniqueField(items, (item) => item.href, "href", ctx);
  }),
});

export const ProjectLinkKindSchema = z.enum(["repo", "video", "live", "docs"]);

export const ProjectLinkSchema = z.object({
  kind: ProjectLinkKindSchema,
  label: z.string().min(1),
  href: SafeContentUrlSchema,
});

export const ProjectOwnershipSchema = z.enum(["solo", "team"]);

export const ProjectContributionSchema = z.object({
  summary: z.string().min(1),
  modules: z.array(z.string().min(1)).optional(),
});

const MediaIdSchema = z.string().regex(/^[A-Za-z0-9_-]{10,}$/, {
  error:
    "Media ID must be at least 10 letters, numbers, underscores, or hyphens",
});

export const ProjectMediaImageSchema = z
  .object({
    type: z.literal("image"),
    src: SafeContentUrlSchema.optional(),
    provider: z.literal("drive").optional(),
    id: MediaIdSchema.optional(),
    alt: z.string().min(1),
    caption: z.string().min(1).max(120).optional(),
  })
  .superRefine((val, ctx) => {
    const hasSrc = val.src !== undefined;
    const hasProvider = val.provider !== undefined;
    const hasId = val.id !== undefined;
    const hasDrive = hasProvider && hasId;

    if (hasSrc && (hasProvider || hasId)) {
      ctx.addIssue({
        code: "custom",
        path: ["src"],
        message: "Image cannot set both a URL (src) and a Drive provider/ID",
      });
      return;
    }

    if (!hasSrc && !hasDrive) {
      if (hasProvider && !hasId) {
        ctx.addIssue({
          code: "custom",
          path: ["id"],
          message: "Google Drive image requires a file ID",
        });
      } else if (!hasProvider && hasId) {
        ctx.addIssue({
          code: "custom",
          path: ["provider"],
          message: 'Google Drive image requires provider "drive"',
        });
      } else {
        ctx.addIssue({
          code: "custom",
          path: ["id"],
          message:
            "Image requires either a URL (src) or a Google Drive file ID",
        });
      }
    }
  });

export const ProjectMediaVideoSchema = z.object({
  type: z.literal("video"),
  provider: z.enum(["youtube", "drive"]),
  id: z.string().min(1),
  title: z.string().min(1),
  caption: z.string().min(1).max(120).optional(),
});

export const ProjectMediaPlaceholderSchema = z.object({
  type: z.literal("placeholder"),
  caption: z.string().min(1),
});

export const ProjectMediaSchema = z.discriminatedUnion("type", [
  ProjectMediaImageSchema,
  ProjectMediaVideoSchema,
  ProjectMediaPlaceholderSchema,
]);

export const ProjectSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  role: z.string().min(1).optional(),
  period: z.string().min(1).optional(),
  ownership: ProjectOwnershipSchema.optional(),
  tags: z.array(z.string().min(1)),
  technologyIds: z.array(z.string().min(1)).optional(),
  description: z.array(z.string().min(1)).optional(),
  problem: z.array(z.string().min(1)).optional(),
  architecture: z.array(z.string().min(1)).optional(),
  contribution: ProjectContributionSchema.optional(),
  features: z.array(z.string().min(1)).optional(),
  highlights: z.array(z.string().min(1)).optional(),
  limits: z.array(z.string().min(1)).optional(),
  stack: z.array(z.string().min(1)).optional(),
  media: z.array(ProjectMediaSchema).optional(),
  links: z.array(ProjectLinkSchema).optional(),
  featured: z.boolean(),
});

export const ProjectsFileSchema = z.object({
  projects: z.array(ProjectSchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
    checkUniqueField(items, (item) => item.slug, "slug", ctx);
  }),
});

export const TechnologyCategorySchema = z.enum([
  "languages",
  "backend",
  "databases",
  "tools",
  "foundations",
]);

export const TechnologyGroupSchema = z.enum(["core", "project"]);

// Intentionally omits proficiency levels or percentages.
export const TechnologySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: TechnologyCategorySchema,
  group: TechnologyGroupSchema.optional(),
  usedIn: z.array(z.string().min(1)).optional(),
  note: z.string().min(1).optional(),
});

export const TechnologiesFileSchema = z.object({
  technologies: z.array(TechnologySchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
});

export const CertificateStatusSchema = z.enum(["confirmed", "unconfirmed"]);
export const CertificateKindSchema = z.enum(["participation", "course"]);

export const CertificateBreakdownItemSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
});

export const CertificateSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  issuer: z.string().min(1).optional(),
  issuedDate: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  fileUrl: SafeContentUrlSchema.optional(),
  status: CertificateStatusSchema.optional(),
  kind: CertificateKindSchema.optional(),
  label: z.string().min(1).optional(),
  shortNote: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  session: z.string().min(1).optional(),
  duration: z.string().min(1).optional(),
  grade: z.string().min(1).optional(),
  score: z.string().min(1).optional(),
  breakdown: z.array(CertificateBreakdownItemSchema).optional(),
});

export const CertificatesFileSchema = z.object({
  certificates: z.array(CertificateSchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
});

export const EducationEntrySchema = z.object({
  id: z.string().min(1),
  institution: z.string().min(1),
  degree: z.string().min(1),
  field: z.string().min(1).optional(),
  expectedGraduation: z.string().min(1).optional(),
  expectedYear: z.string().min(1).optional(),
  cgpa: z.string().min(1).optional(),
  notes: z.string().min(1).optional(),
});

export const EducationClimbLevelSchema = z.enum(["base", "summit"]);

export const EducationClimbItemSchema = z.object({
  id: z.string().min(1),
  level: EducationClimbLevelSchema,
  label: z.string().min(1),
  eyebrow: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  body: z.string().min(1),
  tags: z.array(z.string().min(1)).optional(),
});

export const EducationFileSchema = z.object({
  education: z.array(EducationEntrySchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
  climb: z
    .array(EducationClimbItemSchema)
    .superRefine((items, ctx) => {
      checkUniqueField(items, (item) => item.id, "id", ctx);
    })
    .default([]),
});

export const PortfolioContentSchema = z.object({
  site: SiteConfigSchema,
  projects: z.array(ProjectSchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
    checkUniqueField(items, (item) => item.slug, "slug", ctx);
  }),
  technologies: z.array(TechnologySchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
  certificates: z.array(CertificateSchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
  education: z.array(EducationEntrySchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
  climb: z.array(EducationClimbItemSchema).superRefine((items, ctx) => {
    checkUniqueField(items, (item) => item.id, "id", ctx);
  }),
});

export const CONTENT_KEYS = [
  "site",
  "projects",
  "technologies",
  "certificates",
  "education",
] as const;

export const ContentKeySchema = z.enum(CONTENT_KEYS);

export const CONTENT_SCHEMAS = {
  site: SiteConfigSchema,
  projects: ProjectsFileSchema,
  technologies: TechnologiesFileSchema,
  certificates: CertificatesFileSchema,
  education: EducationFileSchema,
} as const;

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  uptimeSeconds: z.number().nonnegative(),
});

export const ReadyResponseSchema = z.object({
  status: z.enum(["ready", "not_ready"]),
});

export const ApiErrorDetailSchema = z.object({
  path: z.string(),
  message: z.string().min(1),
});

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1),
    details: z.array(ApiErrorDetailSchema).max(20).optional(),
    currentVersion: z.number().int().min(1).optional(),
  }),
});

export const ContentVersionsSchema = z.object({
  site: z.number().int().min(1),
  projects: z.number().int().min(1),
  technologies: z.number().int().min(1),
  certificates: z.number().int().min(1),
  education: z.number().int().min(1),
});

export const ContentResponseSchema = z.object({
  content: PortfolioContentSchema,
  versions: ContentVersionsSchema,
  source: z.literal("database"),
});

export const ContentDocumentResponseSchema = z.object({
  key: ContentKeySchema,
  data: z.unknown(),
  version: z.number().int().min(1),
  updatedAt: z.string().min(1),
});

export const ContentWriteRequestSchema = z.object({
  data: z.unknown(),
  expectedVersion: z.number().int().min(1),
});

export const ContentWriteResponseSchema = z.object({
  key: ContentKeySchema,
  version: z.number().int().min(1),
  updatedAt: z.string().min(1),
});

export const ContentRevisionSummarySchema = z.object({
  version: z.number().int().min(1),
  savedAt: z.string().min(1),
});

export const ContentRevisionListSchema = z
  .array(ContentRevisionSummarySchema)
  .max(20);

export const ContentRestoreRequestSchema = z.object({
  version: z.number().int().min(1),
  expectedVersion: z.number().int().min(1),
});

export const LoginRequestSchema = z.object({
  password: z.string().min(1).max(200),
});

export const AuthMeResponseSchema = z.discriminatedUnion("isOwner", [
  z.object({
    isOwner: z.literal(false),
  }),
  z.object({
    isOwner: z.literal(true),
    csrfToken: z.string().min(1),
  }),
]);

export const GithubPrimaryLanguageSchema = z.object({
  name: z.string().min(1),
  color: z.string().min(1).optional(),
});

export const GithubPinnedRepoSchema = z.object({
  name: z.string().min(1),
  nameWithOwner: z.string().min(1),
  url: SafeContentUrlSchema,
  description: z.string().min(1).optional(),
  primaryLanguage: GithubPrimaryLanguageSchema.optional(),
  stargazerCount: z.number().int().min(0),
});

export const GithubContributionDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  count: z.number().int().min(0),
  level: z.number().int().min(0).max(4),
});

export const GithubContributionWeekSchema = z.object({
  days: z.array(GithubContributionDaySchema),
});

export const GithubContributionCalendarSchema = z.object({
  totalContributions: z.number().int().min(0),
  weeks: z.array(GithubContributionWeekSchema),
});

export const GithubSnapshotSchema = z.object({
  username: z.string().min(1),
  pinned: z.array(GithubPinnedRepoSchema).max(6),
  calendar: GithubContributionCalendarSchema,
  syncedAt: z.string().min(1),
});

export const GithubPublicResponseSchema = z.object({
  pinned: z.array(GithubPinnedRepoSchema).max(6),
  calendar: GithubContributionCalendarSchema,
  syncedAt: z.string().min(1),
  stale: z.boolean(),
});

export const GithubErrorKindSchema = z.enum([
  "unauthorized",
  "rate_limited",
  "network",
  "bad_response",
  "not_found",
]);

export const GithubStatusSchema = z.object({
  configured: z.boolean(),
  username: z.string().min(1),
  syncedAt: z.string().min(1).optional(),
  lastErrorKind: GithubErrorKindSchema.optional(),
});

export const GithubSyncResponseSchema = z.object({
  syncedAt: z.string().min(1),
  pinnedCount: z.number().int().min(0),
  totalContributions: z.number().int().min(0),
});

export const FEEDBACK_RETENTION_DAYS = 180;

// eslint-disable-next-line no-control-regex
const DISALLOWED_MESSAGE_CONTROL_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
// eslint-disable-next-line no-control-regex
const ANY_CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

export const FeedbackSubmitSchema = z.strictObject({
  message: z
    .string({ error: "Please write at least 10 characters." })
    .refine((value) => !DISALLOWED_MESSAGE_CONTROL_REGEX.test(value), {
      error: "Message contains unsupported control characters.",
    })
    .transform((value) => value.trim())
    .pipe(
      z
        .string()
        .min(10, { error: "Please write at least 10 characters." })
        .max(1000, {
          error: "That message is too long (max 1000 characters).",
        }),
    ),
  name: z
    .preprocess(
      (value) => {
        if (typeof value !== "string") return value;
        if (ANY_CONTROL_CHAR_REGEX.test(value)) return value;
        const trimmed = value.trim();
        return trimmed === "" ? undefined : trimmed;
      },
      z
        .string()
        .refine((value) => !ANY_CONTROL_CHAR_REGEX.test(value), {
          error: "Name contains unsupported control characters.",
        })
        .min(1)
        .max(80, { error: "Name is too long (max 80 characters)." })
        .optional(),
    ),
  email: z.preprocess(
    (value) => {
      if (typeof value !== "string") return value;
      if (/[\r\n]/.test(value)) return value;
      const trimmed = value.trim();
      return trimmed === "" ? undefined : trimmed;
    },
    z
      .string({ error: "That email address does not look right." })
      .refine((value) => !/[\s\r\n]/.test(value), {
        error: "That email address does not look right.",
      })
      .max(254, { error: "That email address does not look right." })
      .pipe(z.email({ error: "That email address does not look right." }))
      .optional(),
  ),
  website: z.string().optional(),
  elapsedMs: z.number().finite().min(0).optional(),
});

export const FeedbackNotifyStatusSchema = z.enum([
  "sent",
  "failed",
  "skipped",
  "capped",
]);

export const FeedbackItemSchema = z.object({
  id: z.string().min(1),
  message: z.string().min(1),
  name: z.string().min(1).optional(),
  email: z.string().min(1).optional(),
  createdAt: z.string().min(1),
  readAt: z.string().min(1).nullable().optional(),
  notify: FeedbackNotifyStatusSchema,
});

export const FeedbackListResponseSchema = z.object({
  items: z.array(FeedbackItemSchema),
  unreadCount: z.number().int().min(0),
  nextCursor: z.string().min(1).optional(),
});

export const FeedbackPatchRequestSchema = z.strictObject({
  read: z.boolean(),
});

export const FeedbackSubmitResponseSchema = z.object({
  ok: z.literal(true),
});

export type SocialLink = z.infer<typeof SocialLinkSchema>;
export type AboutSection = z.infer<typeof AboutSectionSchema>;
export type SiteConfig = z.infer<typeof SiteConfigSchema>;
export type ProjectLinkKind = z.infer<typeof ProjectLinkKindSchema>;
export type ProjectLink = z.infer<typeof ProjectLinkSchema>;
export type ProjectOwnership = z.infer<typeof ProjectOwnershipSchema>;
export type ProjectContribution = z.infer<typeof ProjectContributionSchema>;
export type ProjectMedia = z.infer<typeof ProjectMediaSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type ProjectsFile = z.infer<typeof ProjectsFileSchema>;
export type TechnologyCategory = z.infer<typeof TechnologyCategorySchema>;
export type TechnologyGroup = z.infer<typeof TechnologyGroupSchema>;
export type Technology = z.infer<typeof TechnologySchema>;
export type TechnologiesFile = z.infer<typeof TechnologiesFileSchema>;
export type CertificateStatus = z.infer<typeof CertificateStatusSchema>;
export type CertificateKind = z.infer<typeof CertificateKindSchema>;
export type CertificateBreakdownItem = z.infer<
  typeof CertificateBreakdownItemSchema
>;
export type Certificate = z.infer<typeof CertificateSchema>;
export type CertificatesFile = z.infer<typeof CertificatesFileSchema>;
export type EducationEntry = z.infer<typeof EducationEntrySchema>;
export type EducationClimbLevel = z.infer<typeof EducationClimbLevelSchema>;
export type EducationClimbItem = z.infer<typeof EducationClimbItemSchema>;
export type EducationFile = z.infer<typeof EducationFileSchema>;
export type PortfolioContent = z.infer<typeof PortfolioContentSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type ReadyResponse = z.infer<typeof ReadyResponseSchema>;
export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type ContentKey = z.infer<typeof ContentKeySchema>;
export type ContentVersions = z.infer<typeof ContentVersionsSchema>;
export type ContentResponse = z.infer<typeof ContentResponseSchema>;
export type ContentDocumentResponse = z.infer<
  typeof ContentDocumentResponseSchema
>;
export type ContentWriteRequest = z.infer<typeof ContentWriteRequestSchema>;
export type ContentWriteResponse = z.infer<typeof ContentWriteResponseSchema>;
export type ContentRevisionSummary = z.infer<
  typeof ContentRevisionSummarySchema
>;
export type ContentRevisionList = z.infer<typeof ContentRevisionListSchema>;
export type ContentRestoreRequest = z.infer<typeof ContentRestoreRequestSchema>;
export type LoginRequest = z.infer<typeof LoginRequestSchema>;
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;
export type GithubPrimaryLanguage = z.infer<typeof GithubPrimaryLanguageSchema>;
export type GithubPinnedRepo = z.infer<typeof GithubPinnedRepoSchema>;
export type GithubContributionDay = z.infer<typeof GithubContributionDaySchema>;
export type GithubContributionWeek = z.infer<typeof GithubContributionWeekSchema>;
export type GithubContributionCalendar = z.infer<
  typeof GithubContributionCalendarSchema
>;
export type GithubSnapshot = z.infer<typeof GithubSnapshotSchema>;
export type GithubPublicResponse = z.infer<typeof GithubPublicResponseSchema>;
export type GithubErrorKind = z.infer<typeof GithubErrorKindSchema>;
export type GithubStatus = z.infer<typeof GithubStatusSchema>;
export type GithubSyncResponse = z.infer<typeof GithubSyncResponseSchema>;
export type FeedbackSubmitInput = z.input<typeof FeedbackSubmitSchema>;
export type FeedbackSubmitData = z.infer<typeof FeedbackSubmitSchema>;
export type FeedbackNotifyStatus = z.infer<typeof FeedbackNotifyStatusSchema>;
export type FeedbackItem = z.infer<typeof FeedbackItemSchema>;
export type FeedbackListResponse = z.infer<typeof FeedbackListResponseSchema>;
export type FeedbackPatchRequest = z.infer<typeof FeedbackPatchRequestSchema>;
export type FeedbackSubmitResponse = z.infer<
  typeof FeedbackSubmitResponseSchema
>;
