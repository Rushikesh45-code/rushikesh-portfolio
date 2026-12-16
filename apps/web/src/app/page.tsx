import {
  isTodoPlaceholder,
  type Technology,
  type TechnologyCategory,
} from "@portfolio/shared";
import { Reveal } from "@/components/reveal";
import { getPortfolioSnapshot } from "@/lib/content";

// Public pages use ISR and degrade gracefully to the last good validated snapshot.
export const revalidate = 60;

const CATEGORY_LABELS: Record<TechnologyCategory, string> = {
  languages: "Languages",
  backend: "Backend",
  databases: "Databases",
  tools: "Tools",
  foundations: "Foundations",
};

const CATEGORY_ORDER: TechnologyCategory[] = [
  "languages",
  "backend",
  "databases",
  "tools",
  "foundations",
];

function isSafeExternalOrLocalHref(href: string): boolean {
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

function PlaceholderBadge() {
  return (
    <span className="inline-flex items-center rounded-sm border border-gold/40 bg-gold/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
      TODO
    </span>
  );
}

export default async function HomePage() {
  const { content, meta } = await getPortfolioSnapshot();
  const { site, projects, technologies } = content;

  const technologyById = new Map<string, Technology>(
    technologies.map((tech) => [tech.id, tech]),
  );

  const groupedTechnologies = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    items: technologies.filter((tech) => tech.category === category),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="border-b border-border bg-surface/60">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-xs bg-accent"
            />
            <span className="font-heading text-xl font-bold uppercase tracking-wider text-text">
              {site.handle}
            </span>
          </div>

          <nav aria-label="Primary sections" className="flex items-center gap-6">
            {projects.length > 0 && (
              <a
                href="#projects"
                className="font-mono text-xs uppercase tracking-widest text-muted transition-colors hover:text-text"
              >
                Projects
              </a>
            )}
            {technologies.length > 0 && (
              <a
                href="#technologies"
                className="font-mono text-xs uppercase tracking-widest text-muted transition-colors hover:text-text"
              >
                Technologies
              </a>
            )}
            <a
              href="#contact"
              className="font-mono text-xs uppercase tracking-widest text-muted transition-colors hover:text-text"
            >
              Contact
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-5xl space-y-16 px-6 py-14">
        <Reveal>
          <section aria-labelledby="hero-heading" className="space-y-6">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-widest text-muted">
              <span className="inline-flex items-center gap-2 rounded-sm border border-border bg-surface px-2.5 py-1 text-text">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-accent"
                />
                {site.availability}
              </span>
              <span>{site.location}</span>
              {meta.stale && (
                <span className="rounded-sm border border-gold/40 bg-gold/10 px-2 py-1 text-gold">
                  Fallback: {meta.source}
                </span>
              )}
            </div>

            <div className="space-y-3">
              <h1
                id="hero-heading"
                className="font-heading text-5xl font-bold uppercase tracking-tight text-text sm:text-6xl"
              >
                {site.name}
              </h1>
              <p className="font-heading text-2xl font-semibold uppercase tracking-wide text-gold">
                {site.role}
              </p>
              <p className="max-w-2xl text-base leading-relaxed text-muted">
                {site.tagline}
              </p>
            </div>

            <div className="rounded-md border border-border bg-surface p-6">
              <div className="mb-2 flex items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-widest text-muted">
                  Overview
                </span>
                {isTodoPlaceholder(site.bio) && <PlaceholderBadge />}
              </div>
              <p className="max-w-3xl text-base leading-relaxed text-text">
                {site.bio}
              </p>
            </div>
          </section>
        </Reveal>

        {projects.length > 0 && (
          <Reveal delay={0.05}>
            <section
              id="projects"
              aria-labelledby="projects-heading"
              className="space-y-6"
            >
              <div className="flex items-baseline justify-between border-b border-border pb-3">
                <h2
                  id="projects-heading"
                  className="font-heading text-3xl font-bold uppercase tracking-wide text-text"
                >
                  Projects
                </h2>
                <span className="font-mono text-xs uppercase tracking-widest text-muted">
                  {projects.length} {projects.length === 1 ? "entry" : "entries"}
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {projects.map((project) => {
                  const linkedTechnologies = (project.technologyIds ?? [])
                    .map((id) => technologyById.get(id))
                    .filter((tech): tech is Technology => tech !== undefined);

                  return (
                    <article
                      key={project.id}
                      className="flex flex-col justify-between rounded-md border border-border bg-surface p-6"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-heading text-2xl font-semibold uppercase tracking-wide text-text">
                            {project.title}
                          </h3>
                          {isTodoPlaceholder(project.title) && (
                            <PlaceholderBadge />
                          )}
                        </div>

                        {(project.role || project.period) && (
                          <div className="flex flex-wrap gap-3 font-mono text-xs uppercase tracking-wider text-muted">
                            {project.role && <span>{project.role}</span>}
                            {project.role && project.period && (
                              <span aria-hidden="true">/</span>
                            )}
                            {project.period && <span>{project.period}</span>}
                          </div>
                        )}

                        <p className="text-sm leading-relaxed text-muted">
                          {project.summary}
                        </p>

                        {project.highlights.length > 0 && (
                          <ul className="list-disc space-y-1 pl-5 text-sm text-text/90">
                            {project.highlights.map((highlight, idx) => (
                              <li key={`${project.id}-highlight-${idx}`}>
                                {highlight}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="mt-5 space-y-3 border-t border-border pt-4">
                        {(project.tags.length > 0 ||
                          linkedTechnologies.length > 0) && (
                          <div className="flex flex-wrap gap-2">
                            {project.tags.map((tag, idx) => (
                              <span
                                key={`${project.id}-tag-${idx}`}
                                className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-xs text-muted"
                              >
                                {tag}
                              </span>
                            ))}
                            {linkedTechnologies.map((tech) => (
                              <span
                                key={`${project.id}-tech-${tech.id}`}
                                className="rounded-sm border border-gold/30 bg-bg px-2 py-0.5 font-mono text-xs text-gold"
                              >
                                {tech.name}
                              </span>
                            ))}
                          </div>
                        )}

                        {project.links && project.links.length > 0 && (
                          <div className="flex flex-wrap gap-3">
                            {project.links.map((link, idx) =>
                              isSafeExternalOrLocalHref(link.href) ? (
                                <a
                                  key={`${project.id}-link-${idx}`}
                                  href={link.href}
                                  className="font-mono text-xs uppercase tracking-wider text-gold underline underline-offset-4 hover:text-text"
                                >
                                  {link.label}
                                </a>
                              ) : (
                                <span
                                  key={`${project.id}-link-${idx}`}
                                  className="font-mono text-xs text-muted"
                                >
                                  {link.label} ({link.href})
                                </span>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </Reveal>
        )}

        {groupedTechnologies.length > 0 && (
          <Reveal delay={0.1}>
            <section
              id="technologies"
              aria-labelledby="technologies-heading"
              className="space-y-6"
            >
              <div className="flex items-baseline justify-between border-b border-border pb-3">
                <h2
                  id="technologies-heading"
                  className="font-heading text-3xl font-bold uppercase tracking-wide text-text"
                >
                  Technologies
                </h2>
                <span className="font-mono text-xs uppercase tracking-widest text-muted">
                  Stack &amp; Foundations
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {groupedTechnologies.map((group) => (
                  <div
                    key={group.category}
                    className="rounded-md border border-border bg-surface p-6"
                  >
                    <h3 className="font-heading text-xl font-semibold uppercase tracking-wide text-text">
                      {group.label}
                    </h3>
                    <ul className="mt-3 space-y-2">
                      {group.items.map((tech) => (
                        <li
                          key={tech.id}
                          className="rounded-sm border border-border bg-bg px-3 py-2"
                        >
                          <div className="font-mono text-xs text-text">
                            {tech.name}
                          </div>
                          {tech.note && (
                            <p className="mt-1 text-xs text-muted">
                              {tech.note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </Reveal>
        )}

        <Reveal delay={0.15}>
          <section
            id="contact"
            aria-labelledby="contact-heading"
            className="rounded-md border border-border bg-surface p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2
                  id="contact-heading"
                  className="font-heading text-2xl font-bold uppercase tracking-wide text-text"
                >
                  Contact
                </h2>
                {isTodoPlaceholder(site.email) ? (
                  <div className="flex items-center gap-2 font-mono text-xs text-muted">
                    <span>{site.email}</span>
                    <PlaceholderBadge />
                  </div>
                ) : (
                  <a
                    href={`mailto:${site.email}`}
                    className="font-mono text-sm text-gold underline underline-offset-4 hover:text-text"
                  >
                    {site.email}
                  </a>
                )}
              </div>

              {site.socials.length > 0 && (
                <ul className="flex flex-wrap items-center gap-4">
                  {site.socials.map((social, idx) => (
                    <li key={`social-${idx}`}>
                      {isSafeExternalOrLocalHref(social.href) ? (
                        <a
                          href={social.href}
                          className="font-mono text-xs uppercase tracking-wider text-text underline underline-offset-4 hover:text-gold"
                        >
                          {social.label}
                        </a>
                      ) : (
                        <span className="font-mono text-xs text-muted">
                          {social.label}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </Reveal>
      </main>

      <footer className="border-t border-border py-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-6 font-mono text-xs text-muted">
          <span>{site.name}</span>
          <span>Data source: {meta.source}</span>
        </div>
      </footer>
    </div>
  );
}
