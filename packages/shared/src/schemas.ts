import { z } from "zod";

export const SocialLinkSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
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
  socials: z.array(SocialLinkSchema),
});

export const ProjectLinkKindSchema = z.enum(["repo", "video", "live", "docs"]);

export const ProjectLinkSchema = z.object({
  kind: ProjectLinkKindSchema,
  label: z.string().min(1),
  href: z.string().min(1),
});

export const ProjectOwnershipSchema = z.enum(["solo", "team"]);

export const ProjectContributionSchema = z.object({
  summary: z.string().min(1),
  modules: z.array(z.string().min(1)).optional(),
});

export const ProjectMediaSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("image"),
    src: z.string().min(1),
    alt: z.string().min(1),
  }),
  z.object({
    type: z.literal("video"),
    provider: z.enum(["youtube", "drive"]),
    id: z.string().min(1),
    title: z.string().min(1),
  }),
  z.object({
    type: z.literal("placeholder"),
    caption: z.string().min(1),
  }),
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
  projects: z.array(ProjectSchema),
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
  technologies: z.array(TechnologySchema),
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
  fileUrl: z.string().min(1).optional(),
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
  certificates: z.array(CertificateSchema),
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
  education: z.array(EducationEntrySchema),
  climb: z.array(EducationClimbItemSchema).default([]),
});

export const PortfolioContentSchema = z.object({
  site: SiteConfigSchema,
  projects: z.array(ProjectSchema),
  technologies: z.array(TechnologySchema),
  certificates: z.array(CertificateSchema),
  education: z.array(EducationEntrySchema),
  climb: z.array(EducationClimbItemSchema),
});

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  uptimeSeconds: z.number().nonnegative(),
});

export const ReadyResponseSchema = z.object({
  status: z.enum(["ready", "not_ready"]),
});

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1),
  }),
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
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type LoginRequest = z.infer<typeof LoginRequestSchema>;
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;

export function isTodoPlaceholder(value: string): boolean {
  return value.trim().toUpperCase().startsWith("TODO:");
}

export function isSafeExternalOrLocalHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || isTodoPlaceholder(trimmed)) {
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
