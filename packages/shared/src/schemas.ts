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

export const ProjectLinkSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
});

export const ProjectSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  role: z.string().min(1).optional(),
  period: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)),
  technologyIds: z.array(z.string().min(1)).optional(),
  highlights: z.array(z.string().min(1)),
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

// Intentionally omits proficiency levels or percentages.
export const TechnologySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: TechnologyCategorySchema,
  note: z.string().min(1).optional(),
});

export const TechnologiesFileSchema = z.object({
  technologies: z.array(TechnologySchema),
});

export const CertificateSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  issuer: z.string().min(1),
  issuedDate: z.string().min(1),
  description: z.string().min(1).optional(),
  fileUrl: z.string().min(1).optional(),
});

export const CertificatesFileSchema = z.object({
  certificates: z.array(CertificateSchema),
});

export const EducationEntrySchema = z.object({
  id: z.string().min(1),
  institution: z.string().min(1),
  degree: z.string().min(1),
  expectedYear: z.string().min(1),
  notes: z.string().min(1).optional(),
});

export const EducationFileSchema = z.object({
  education: z.array(EducationEntrySchema),
});

export const PortfolioContentSchema = z.object({
  site: SiteConfigSchema,
  projects: z.array(ProjectSchema),
  technologies: z.array(TechnologySchema),
  certificates: z.array(CertificateSchema),
  education: z.array(EducationEntrySchema),
});

export type SocialLink = z.infer<typeof SocialLinkSchema>;
export type AboutSection = z.infer<typeof AboutSectionSchema>;
export type SiteConfig = z.infer<typeof SiteConfigSchema>;
export type ProjectLink = z.infer<typeof ProjectLinkSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type ProjectsFile = z.infer<typeof ProjectsFileSchema>;
export type TechnologyCategory = z.infer<typeof TechnologyCategorySchema>;
export type Technology = z.infer<typeof TechnologySchema>;
export type TechnologiesFile = z.infer<typeof TechnologiesFileSchema>;
export type Certificate = z.infer<typeof CertificateSchema>;
export type CertificatesFile = z.infer<typeof CertificatesFileSchema>;
export type EducationEntry = z.infer<typeof EducationEntrySchema>;
export type EducationFile = z.infer<typeof EducationFileSchema>;
export type PortfolioContent = z.infer<typeof PortfolioContentSchema>;

export function isTodoPlaceholder(value: string): boolean {
  return value.trim().toUpperCase().startsWith("TODO:");
}
