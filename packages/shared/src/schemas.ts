import { z } from "zod";

export const SocialLinkSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
});

export const SiteConfigSchema = z.object({
  name: z.string().min(1),
  handle: z.string().min(1),
  role: z.string().min(1),
  tagline: z.string().min(1),
  bio: z.string().min(1),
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
  role: z.string().min(1),
  period: z.string().min(1),
  tags: z.array(z.string().min(1)),
  highlights: z.array(z.string().min(1)),
  links: z.array(ProjectLinkSchema),
  featured: z.boolean(),
});

export const ProjectsFileSchema = z.object({
  projects: z.array(ProjectSchema),
});

export const ExperienceItemSchema = z.object({
  id: z.string().min(1),
  organization: z.string().min(1),
  role: z.string().min(1),
  period: z.string().min(1),
  location: z.string().min(1),
  summary: z.string().min(1),
  highlights: z.array(z.string().min(1)),
});

export const ExperienceFileSchema = z.object({
  experience: z.array(ExperienceItemSchema),
});

// Intentionally contains only skill categories and item labels (no proficiency percentages).
export const SkillGroupSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  items: z.array(z.string().min(1)),
});

export const SkillsFileSchema = z.object({
  skillGroups: z.array(SkillGroupSchema),
});

export const PortfolioContentSchema = z.object({
  site: SiteConfigSchema,
  projects: z.array(ProjectSchema),
  experience: z.array(ExperienceItemSchema),
  skillGroups: z.array(SkillGroupSchema),
});

export type SocialLink = z.infer<typeof SocialLinkSchema>;
export type SiteConfig = z.infer<typeof SiteConfigSchema>;
export type ProjectLink = z.infer<typeof ProjectLinkSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type ProjectsFile = z.infer<typeof ProjectsFileSchema>;
export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;
export type ExperienceFile = z.infer<typeof ExperienceFileSchema>;
export type SkillGroup = z.infer<typeof SkillGroupSchema>;
export type SkillsFile = z.infer<typeof SkillsFileSchema>;
export type PortfolioContent = z.infer<typeof PortfolioContentSchema>;

export function isTodoPlaceholder(value: string): boolean {
  return value.trim().toUpperCase().startsWith("TODO:");
}
