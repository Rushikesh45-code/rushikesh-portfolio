"use client";

import { isTodoPlaceholder, type Project } from "@portfolio/shared";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Reveal } from "@/components/reveal";

const ProjectModal = dynamic(
  () => import("@/components/project-modal").then((mod) => mod.ProjectModal),
  { ssr: false },
);

interface ProjectsShowcaseProps {
  projects: Project[];
}

interface ProjectCardProps {
  project: Project;
  featured?: boolean;
  onSelect: (projectId: string, trigger: HTMLButtonElement) => void;
}

function ProjectCard({ project, featured = false, onSelect }: ProjectCardProps) {
  const visibleTags = (
    process.env.NODE_ENV === "production"
      ? project.tags.filter((tag) => !isTodoPlaceholder(tag))
      : project.tags
  ).slice(0, 4);

  const showDevTodo =
    process.env.NODE_ENV !== "production" && isTodoPlaceholder(project.title);

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => onSelect(project.id, event.currentTarget)}
      className={`group relative flex h-full w-full cursor-pointer flex-col justify-between overflow-hidden rounded-md border border-border bg-surface text-left transition-colors hover:border-accent/60 ${
        featured ? "p-7 sm:p-8" : "p-6"
      }`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
      />

      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h3
            className={`font-heading font-bold uppercase tracking-wide text-text ${
              featured ? "text-3xl sm:text-4xl" : "text-2xl"
            }`}
          >
            {project.title}
          </h3>
          {showDevTodo && (
            <span className="inline-flex items-center rounded-sm border border-gold/40 bg-gold/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
              TODO
            </span>
          )}
        </div>

        <p
          className={`leading-relaxed text-muted ${
            featured ? "max-w-3xl text-base" : "text-sm"
          }`}
        >
          {project.summary}
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
        <div className="flex flex-wrap gap-2">
          {visibleTags.map((tag, idx) => (
            <span
              key={`${project.id}-tag-${idx}`}
              className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-xs text-muted"
            >
              {tag}
            </span>
          ))}
        </div>

        <span className="font-mono text-xs uppercase tracking-wider text-gold transition-transform duration-200 group-hover:translate-x-0.5">
          View details
        </span>
      </div>
    </button>
  );
}

export function ProjectsShowcase({ projects }: ProjectsShowcaseProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null,
  );
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);

  const visibleProjects =
    process.env.NODE_ENV === "production"
      ? projects.filter((project) => !isTodoPlaceholder(project.title))
      : projects;

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      return;
    }
    const featuredCount = visibleProjects.filter((p) => p.featured).length;
    if (featuredCount !== 1) {
      console.warn(
        `[ProjectsShowcase] Expected exactly 1 featured project, found ${featuredCount}. Using the first featured entry.`,
      );
    }
  }, [visibleProjects]);

  const handleSelect = useCallback(
    (projectId: string, trigger: HTMLButtonElement) => {
      triggerButtonRef.current = trigger;
      setSelectedProjectId(projectId);
    },
    [],
  );

  const handleClose = useCallback(() => {
    setSelectedProjectId(null);
  }, []);

  if (visibleProjects.length === 0) {
    return null;
  }

  const featuredProject =
    visibleProjects.find((project) => project.featured) ?? visibleProjects[0];
  const supportingProjects = featuredProject
    ? visibleProjects.filter((project) => project.id !== featuredProject.id)
    : [];
  const selectedProject =
    visibleProjects.find((project) => project.id === selectedProjectId) ?? null;

  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="space-y-6"
    >
      <Reveal>
        <div className="flex items-baseline justify-between border-b border-border pb-3">
          <div className="space-y-1">
            <span className="block font-mono text-xs uppercase tracking-widest text-gold">
              02 // Projects
            </span>
            <h2
              id="projects-heading"
              className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
            >
              Projects
            </h2>
          </div>
          <span className="font-mono text-xs uppercase tracking-widest text-muted">
            {visibleProjects.length}{" "}
            {visibleProjects.length === 1 ? "entry" : "entries"}
          </span>
        </div>
      </Reveal>

      <div className="space-y-4">
        {featuredProject && (
          <Reveal delay={0.04}>
            <ProjectCard
              project={featuredProject}
              featured
              onSelect={handleSelect}
            />
          </Reveal>
        )}

        {supportingProjects.length > 0 && (
          <Reveal delay={0.08}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {supportingProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onSelect={handleSelect}
                />
              ))}
            </div>
          </Reveal>
        )}
      </div>

      <ProjectModal
        project={selectedProject}
        onClose={handleClose}
        returnFocusRef={triggerButtonRef}
      />
    </section>
  );
}
