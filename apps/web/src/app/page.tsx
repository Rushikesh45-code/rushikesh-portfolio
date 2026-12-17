import {
  isSafeExternalOrLocalHref,
  isTodoPlaceholder,
  type Project,
  type Technology,
  type TechnologyCategory,
} from "@portfolio/shared";
import { ContactEmail } from "@/components/contact-email";
import { HighlightedText } from "@/components/highlighted-text";
import { ProjectTechFolder } from "@/components/project-tech-folder";
import { ProjectsShowcase } from "@/components/projects-showcase";
import { Reveal } from "@/components/reveal";
import { ScrollIndicator } from "@/components/scroll-indicator";
import { SiteMenu } from "@/components/site-menu";
import TechText from "@/components/tech-text";
import { getPortfolioContent } from "@/lib/content";

// Public pages use ISR and degrade gracefully to the last good validated snapshot.
export const revalidate = 60;

const CATEGORY_ORDER: TechnologyCategory[] = [
  "languages",
  "backend",
  "databases",
  "tools",
  "foundations",
];

const CATEGORY_LABELS: Record<TechnologyCategory, string> = {
  languages: "Languages",
  backend: "Backend",
  databases: "Databases",
  tools: "Tools",
  foundations: "Foundations",
};

// Tyre-compound colors are visual group markers only and do not indicate skill level.
const CATEGORY_DOT_COLORS: Record<TechnologyCategory, string> = {
  languages: "#E8352B",
  backend: "#D9A441",
  databases: "#ECE8E1",
  tools: "#3FA56B",
  foundations: "#4C8DD9",
};

function PlaceholderBadge() {
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  return (
    <span className="inline-flex items-center rounded-sm border border-gold/40 bg-gold/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
      TODO
    </span>
  );
}

function buildProjectTechCaption(
  projectTechs: Technology[],
  projects: Project[],
): string {
  const titleById = new Map(projects.map((project) => [project.id, project.title]));
  const groups = new Map<string, string[]>();

  for (const tech of projectTechs) {
    if (!tech.usedIn || tech.usedIn.length === 0) {
      continue;
    }

    const projectNames = tech.usedIn
      .map((id) => titleById.get(id))
      .filter((title): title is string => Boolean(title));
    if (projectNames.length === 0) {
      continue;
    }

    const key = projectNames.join(", ");
    const existing = groups.get(key);
    if (existing) {
      existing.push(tech.name);
    } else {
      groups.set(key, [tech.name]);
    }
  }

  const sentences: string[] = [];
  for (const [projectsText, techNames] of groups.entries()) {
    const formattedTechs =
      techNames.length === 1
        ? (techNames[0] ?? "")
        : techNames.length === 2
          ? `${techNames[0]} and ${techNames[1]}`
          : `${techNames.slice(0, -1).join(", ")} and ${techNames[techNames.length - 1]}`;
    sentences.push(`${formattedTechs}: ${projectsText}.`);
  }

  return sentences.join(" ");
}

function encodeReversedBase64(value: string): string {
  return Buffer.from(value.split("").reverse().join(""), "utf8").toString(
    "base64",
  );
}

export default async function HomePage() {
  const { site, projects, technologies, education, certificates } =
    await getPortfolioContent();

  const hasAboutTodo = site.about.paragraphs.some(isTodoPlaceholder);

  const coreTechs = technologies.filter(
    (tech) => (tech.group ?? "core") === "core",
  );
  const projectTechs = technologies.filter((tech) => tech.group === "project");

  const coreRows = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    dotColor: CATEGORY_DOT_COLORS[category],
    items: coreTechs.filter((tech) => tech.category === category),
  })).filter((row) => row.items.length > 0);

  const projectTechCaption = buildProjectTechCaption(projectTechs, projects);

  const isProd = process.env.NODE_ENV === "production";
  const visibleCertificates = certificates.filter((cert) =>
    isProd ? (cert.status ?? "confirmed") === "confirmed" : true,
  );

  const hasEmail = !isTodoPlaceholder(site.email) && site.email.trim().length > 0;
  const encodedEmail = hasEmail ? encodeReversedBase64(site.email.trim()) : null;
  const menuSocials = site.socials
    .filter((social) => isSafeExternalOrLocalHref(social.href))
    .map((social) => ({ label: social.label, link: social.href }));

  return (
    <div className="min-h-screen overflow-x-clip bg-bg text-text">
      <main id="main-content">
        <section
          id="top"
          aria-labelledby="hero-heading"
          className="relative flex min-h-svh flex-col items-center justify-center px-6 py-16 text-center"
        >
          <h1 id="hero-heading" className="sr-only">
            {site.name}
          </h1>

          <div
            aria-hidden="true"
            className="h-[200px] w-full max-w-6xl sm:h-[280px] lg:h-[340px]"
          >
            {/* accentColor mirrors the --color-accent (#E8352B) racing-red design token for canvas rendering */}
            <TechText
              text={site.name.toUpperCase()}
              className="font-heading text-text"
              fontFamily=""
              fontWeight={700}
              fontSize={200}
              letterSpacing={-0.02}
              color="currentColor"
              accentColor="#E8352B"
              align="center"
              reveal="letter"
              intro="metrics"
              introDuration={2.2}
              specks={15}
              clickKick
              draggable
              sweep
            />
          </div>

          <p className="mt-4 font-heading text-2xl font-semibold uppercase tracking-wider text-gold sm:text-3xl">
            {site.role}
          </p>

          <div className="mt-3 flex max-w-2xl flex-wrap items-center justify-center gap-2">
            <p className="text-base leading-relaxed text-muted">
              {site.tagline}
            </p>
            {isTodoPlaceholder(site.tagline) && <PlaceholderBadge />}
          </div>

          <div className="absolute bottom-6 left-1/2 -translate-x-1/2">
            <ScrollIndicator />
          </div>
        </section>

        <section
          id="about"
          aria-labelledby="about-heading"
          className="relative overflow-hidden border-t border-border py-20"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_25%_30%,rgba(212,180,131,0.06),transparent_70%)]"
          />
          <div className="relative mx-auto max-w-5xl px-6">
            <Reveal>
              <div className="grid gap-8 md:grid-cols-12 md:gap-12">
                <div className="space-y-3 md:col-span-4">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs uppercase tracking-widest text-gold">
                      01 // About
                    </span>
                    {hasAboutTodo && <PlaceholderBadge />}
                  </div>
                  <h2
                    id="about-heading"
                    className="font-heading text-4xl font-bold uppercase tracking-wide text-text sm:text-5xl"
                  >
                    About
                  </h2>
                </div>

                <div className="space-y-4 md:col-span-8">
                  {site.about.paragraphs.map((paragraph, idx) => (
                    <div key={`about-p-${idx}`} className="space-y-2">
                      <p className="text-base leading-relaxed text-text/90 sm:text-lg">
                        <HighlightedText text={paragraph} />
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <div className="mx-auto max-w-5xl space-y-20 px-6 py-16">
          <ProjectsShowcase projects={projects} />

          {(coreRows.length > 0 || projectTechs.length > 0) && (
            <section
              id="technologies"
              aria-labelledby="technologies-heading"
              className="space-y-8"
            >
              <Reveal>
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3">
                  <div className="space-y-1">
                    <span className="block font-mono text-xs uppercase tracking-widest text-gold">
                      03 // Arsenal
                    </span>
                    <h2
                      id="technologies-heading"
                      className="min-w-0 font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
                    >
                      Arsenal
                    </h2>
                  </div>
                  <span className="min-w-0 font-mono text-xs uppercase tracking-widest text-muted">
                    Core technologies
                  </span>
                </div>
              </Reveal>

              <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start">
                {coreRows.length > 0 && (
                  <div className="divide-y divide-accent/25 rounded-md border border-border bg-surface">
                    {coreRows.map((row, rowIndex) => (
                      <Reveal key={row.category} delay={rowIndex * 0.04}>
                        <div className="group/row flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-6 sm:px-6 sm:py-5">
                          <div className="flex items-center gap-2.5 sm:w-40 sm:shrink-0 sm:pt-1">
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: row.dotColor }}
                            />
                            <span className="font-mono text-xs uppercase tracking-widest text-muted transition-colors group-has-[.arsenal-chip:hover]/row:text-text motion-reduce:transition-none">
                              {row.label}
                            </span>
                          </div>

                          <ul className="flex flex-wrap gap-2">
                            {row.items.map((tech) => (
                              <li
                                key={tech.id}
                                className="arsenal-chip rounded-sm border border-border bg-bg px-3 py-1 font-mono text-xs text-text transition-[transform,border-color] duration-150 hover:-translate-y-px hover:border-gold/70 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                              >
                                {tech.name}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </Reveal>
                    ))}
                  </div>
                )}

                {projectTechs.length > 0 && (
                  <Reveal delay={0.08}>
                    <ProjectTechFolder
                      items={projectTechs.map((tech) => tech.name)}
                      caption={projectTechCaption}
                    />
                  </Reveal>
                )}
              </div>
            </section>
          )}

          {education.length > 0 && (
            <section
              id="education"
              aria-labelledby="education-heading"
              className="space-y-6"
            >
              <Reveal>
                <div className="flex items-baseline justify-between border-b border-border pb-3">
                  <div className="space-y-1">
                    <span className="block font-mono text-xs uppercase tracking-widest text-gold">
                      04 // Education
                    </span>
                    <h2
                      id="education-heading"
                      className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
                    >
                      Education
                    </h2>
                  </div>
                </div>
              </Reveal>

              <div className="space-y-4">
                {education.map((entry) => {
                  const headingLine = entry.field
                    ? `${entry.degree}, ${entry.field}`
                    : entry.degree;
                  const graduationYear =
                    entry.expectedGraduation ?? entry.expectedYear;

                  return (
                    <Reveal key={entry.id} delay={0.04}>
                      <div className="rounded-md border border-border bg-surface p-6">
                        <h3 className="font-heading text-2xl font-bold uppercase tracking-wide text-text">
                          {headingLine}
                        </h3>
                        <p className="mt-1 text-base text-text/90">
                          {entry.institution}
                        </p>
                        {graduationYear && (
                          <p className="mt-3 font-mono text-xs uppercase tracking-wider text-muted">
                            Expected graduation: {graduationYear}
                          </p>
                        )}
                      </div>
                    </Reveal>
                  );
                })}
              </div>
            </section>
          )}

          {visibleCertificates.length > 0 && (
            <section
              id="certifications"
              aria-labelledby="certifications-heading"
              className="space-y-6"
            >
              <Reveal>
                <div className="flex items-baseline justify-between border-b border-border pb-3">
                  <div className="space-y-1">
                    <span className="block font-mono text-xs uppercase tracking-widest text-gold">
                      05 // Certifications
                    </span>
                    <h2
                      id="certifications-heading"
                      className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
                    >
                      Certifications
                    </h2>
                  </div>
                </div>
              </Reveal>

              <div className="grid gap-4 md:grid-cols-2">
                {visibleCertificates.map((cert, idx) => {
                  const hasResults = Boolean(
                    cert.score ||
                      cert.grade ||
                      (cert.breakdown && cert.breakdown.length > 0),
                  );
                  const isUnconfirmed = cert.status === "unconfirmed";

                  return (
                    <Reveal key={cert.id} delay={idx * 0.04}>
                      <article className="flex h-full flex-col justify-between rounded-md border border-border bg-surface p-6">
                        <div className="space-y-3">
                          {(cert.label || (!isProd && isUnconfirmed)) && (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {cert.label && (
                                <span className="font-mono text-xs uppercase tracking-wider text-gold">
                                  {cert.label}
                                </span>
                              )}
                              {!isProd && isUnconfirmed && (
                                <span className="rounded-sm border border-dashed border-gold/50 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
                                  Unconfirmed
                                </span>
                              )}
                            </div>
                          )}

                          <h3 className="font-heading text-2xl font-bold uppercase tracking-wide text-text">
                            {cert.title}
                          </h3>

                          {cert.issuer && (
                            <p className="text-sm text-text/90">
                              {cert.issuer}
                            </p>
                          )}

                          {(cert.session || cert.duration) && (
                            <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-muted">
                              {cert.session && <span>{cert.session}</span>}
                              {cert.session && cert.duration && (
                                <span aria-hidden="true">/</span>
                              )}
                              {cert.duration && <span>{cert.duration}</span>}
                            </div>
                          )}

                          {cert.note && (
                            <p className="text-sm leading-relaxed text-muted">
                              {cert.note}
                            </p>
                          )}
                        </div>

                        {hasResults && (
                          <div className="mt-5 space-y-2 border-t border-border pt-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              {cert.score && (
                                <span className="font-mono text-xs text-text">
                                  Consolidated score: {cert.score}
                                </span>
                              )}
                              {cert.grade && (
                                <span className="font-mono text-xs uppercase tracking-wider text-gold">
                                  {cert.grade}
                                </span>
                              )}
                            </div>

                            {cert.breakdown && cert.breakdown.length > 0 && (
                              <ul className="space-y-1 font-mono text-xs text-muted">
                                {cert.breakdown.map((item) => (
                                  <li
                                    key={`${cert.id}-${item.label}`}
                                    className="flex items-center justify-between gap-4"
                                  >
                                    <span>{item.label}</span>
                                    <span className="text-text">
                                      {item.value}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </article>
                    </Reveal>
                  );
                })}
              </div>
            </section>
          )}

          <Reveal delay={0.1}>
            <section
              id="contact"
              aria-labelledby="contact-heading"
              className="space-y-6"
            >
              <div className="flex items-baseline justify-between border-b border-border pb-3">
                <div className="space-y-1">
                  <span className="block font-mono text-xs uppercase tracking-widest text-gold">
                    06 // Contact
                  </span>
                  <h2
                    id="contact-heading"
                    className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
                  >
                    Contact
                  </h2>
                </div>
              </div>

              <div className="rounded-md border border-border bg-surface p-6">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-3">
                    <p className="text-sm leading-relaxed text-muted">
                      Connect on GitHub or LinkedIn, or reveal my email address
                      below.
                    </p>

                    {encodedEmail ? (
                      <ContactEmail encodedEmail={encodedEmail} />
                    ) : (
                      !isProd && (
                        <div className="flex items-center gap-2 font-mono text-xs text-muted">
                          <span>{site.email}</span>
                          <PlaceholderBadge />
                        </div>
                      )
                    )}
                  </div>

                  {site.socials.length > 0 && (
                    <ul className="flex flex-wrap items-center gap-3">
                      {site.socials.map((social, idx) => (
                        <li key={`social-${idx}`}>
                          {isSafeExternalOrLocalHref(social.href) ? (
                            <a
                              href={social.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center rounded-sm border border-border bg-bg px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:border-gold/60 hover:text-gold"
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
              </div>
            </section>
          </Reveal>
        </div>
      </main>

      <SiteMenu socialItems={menuSocials} />

      <footer className="border-t border-border py-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 font-mono text-xs text-muted">
          <span>{site.name}</span>
          <span>{site.role}</span>
        </div>
      </footer>
    </div>
  );
}
