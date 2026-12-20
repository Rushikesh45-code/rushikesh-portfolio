"use client";

import {
  isSafeExternalOrLocalHref,
  isTodoPlaceholder,
  type GithubPinnedRepo,
  type Project,
  type ProjectLinkKind,
} from "@portfolio/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { VideoEmbed } from "@/components/video-embed";
import { findPinnedByHref } from "@/lib/repo-match";

interface ProjectModalProps {
  project: Project | null;
  pinnedRepos?: readonly GithubPinnedRepo[];
  onClose: () => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "iframe",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const LINK_KIND_LABELS: Record<ProjectLinkKind, string> = {
  repo: "Repository",
  video: "Video",
  docs: "Documentation",
  live: "Live project",
};

const emptySubscribe = () => () => {};
const getClientMounted = () => true;
const getServerMounted = () => false;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === "production";
}

function filterDisplayItems(items: string[] | undefined): string[] {
  if (!items || items.length === 0) {
    return [];
  }
  if (!isProductionEnv()) {
    return items;
  }
  return items.filter((item) => !isTodoPlaceholder(item));
}

export function ProjectModal({
  project,
  pinnedRepos = [],
  onClose,
  returnFocusRef,
}: ProjectModalProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    getClientMounted,
    getServerMounted,
  );
  const prefersReducedMotion = useReducedMotion();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  // Lock page scroll without layout shift while modal is open.
  useEffect(() => {
    if (!project) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, [project]);

  // Manage focus entry on open and focus restoration on close.
  useEffect(() => {
    if (project) {
      wasOpenRef.current = true;
      const frameId = window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      returnFocusRef.current?.focus();
    }

    return undefined;
  }, [project, returnFocusRef]);

  // Handle Escape and keep Tab / Shift+Tab trapped inside the dialog.
  useEffect(() => {
    if (!project) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const dialogEl = dialogRef.current;
      if (!dialogEl) {
        return;
      }

      const focusable = Array.from(
        dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

      if (focusable.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }

      const activeEl = document.activeElement;
      if (event.shiftKey) {
        if (activeEl === first || !dialogEl.contains(activeEl)) {
          event.preventDefault();
          last.focus();
        }
      } else if (activeEl === last || !dialogEl.contains(activeEl)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [project, onClose]);

  if (!isMounted) {
    return null;
  }

  const showDevTodo = !isProductionEnv();
  const descriptionParagraphs = project
    ? filterDisplayItems(project.description)
    : [];
  const problemParagraphs = project ? filterDisplayItems(project.problem) : [];
  const architectureParagraphs = project
    ? filterDisplayItems(project.architecture)
    : [];
  const featureItems = project ? filterDisplayItems(project.features) : [];
  const highlightItems = project ? filterDisplayItems(project.highlights) : [];
  const limitItems = project ? filterDisplayItems(project.limits) : [];
  const stackItems = project
    ? filterDisplayItems(
        project.stack && project.stack.length > 0
          ? project.stack
          : project.tags,
      )
    : [];
  const safeLinks = project
    ? (project.links ?? []).filter((link) =>
        isSafeExternalOrLocalHref(link.href),
      )
    : [];
  const primaryVideoHref = safeLinks.find((link) => link.kind === "video")?.href;
  const mediaItems = project
    ? (project.media ?? []).filter((item) => {
        if (item.type === "placeholder") {
          return showDevTodo;
        }
        if (item.type === "image") {
          return isSafeExternalOrLocalHref(item.src);
        }
        return true;
      })
    : [];
  const hasVideoMedia = mediaItems.some((item) => item.type === "video");
  const displayLinks = hasVideoMedia
    ? safeLinks.filter((link) => link.kind !== "video")
    : safeLinks;

  const ownershipLabel =
    project?.ownership === "solo"
      ? "Solo project"
      : project?.ownership === "team"
        ? "Team project"
        : null;

  const featuresHeading = project?.contribution
    ? "What the project does"
    : "Features";

  return createPortal(
    <AnimatePresence>
      {project && (
        <motion.div
          key="project-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.2 }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <motion.div
            ref={dialogRef}
            key={project.id}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.98 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 8, scale: 0.98 }
            }
            transition={{
              duration: prefersReducedMotion ? 0.12 : 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative flex max-h-[88svh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-border border-t-2 border-t-accent bg-surface text-text shadow-2xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-7">
              <div className="min-w-0 space-y-1.5">
                <h2
                  id={titleId}
                  className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
                >
                  {project.title}
                </h2>
                {(project.role || project.period || ownershipLabel) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs uppercase tracking-wider text-muted">
                    {project.role && (
                      <span className="text-gold">{project.role}</span>
                    )}
                    {project.role && project.period && (
                      <span aria-hidden="true">/</span>
                    )}
                    {project.period && <span>{project.period}</span>}
                    {ownershipLabel && (
                      <span className="rounded-sm border border-border bg-bg px-2 py-0.5 text-[11px] text-text">
                        {ownershipLabel}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close project details"
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border bg-bg text-muted transition-colors hover:border-accent/60 hover:text-text"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  className="h-5 w-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 6l12 12M18 6L6 18"
                  />
                </svg>
              </button>
            </div>

            <div className="modal-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7">
              <div className="space-y-7">
                {project.contribution && (
                  <section
                    aria-label="My contribution"
                    className="rounded-md border border-gold/30 bg-bg p-4"
                  >
                    <h3 className="font-mono text-xs uppercase tracking-widest text-gold">
                      My contribution
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-text">
                      {project.contribution.summary}
                    </p>
                  </section>
                )}

                {descriptionParagraphs.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Overview
                    </h3>
                    <div className="space-y-3">
                      {descriptionParagraphs.map((paragraph, idx) => (
                        <p
                          key={`desc-${idx}`}
                          className="text-sm leading-relaxed text-text/90 sm:text-base"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </section>
                )}

                {problemParagraphs.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Problem
                    </h3>
                    <div className="space-y-3">
                      {problemParagraphs.map((paragraph, idx) => (
                        <p
                          key={`problem-${idx}`}
                          className="text-sm leading-relaxed text-text/90 sm:text-base"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </section>
                )}

                {architectureParagraphs.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      How it works
                    </h3>
                    <div className="space-y-3">
                      {architectureParagraphs.map((paragraph, idx) => (
                        <p
                          key={`arch-${idx}`}
                          className="text-sm leading-relaxed text-text/90 sm:text-base"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </section>
                )}

                {featureItems.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      {featuresHeading}
                    </h3>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-text/90">
                      {featureItems.map((feature, idx) => (
                        <li key={`feature-${idx}`}>{feature}</li>
                      ))}
                    </ul>
                  </section>
                )}

                {highlightItems.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Technical highlights
                    </h3>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-text/90">
                      {highlightItems.map((highlight, idx) => (
                        <li key={`highlight-${idx}`}>{highlight}</li>
                      ))}
                    </ul>
                  </section>
                )}

                {limitItems.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Known limits
                    </h3>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
                      {limitItems.map((limit, idx) => (
                        <li key={`limit-${idx}`}>{limit}</li>
                      ))}
                    </ul>
                  </section>
                )}

                {stackItems.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Technologies
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {stackItems.map((item, idx) => (
                        <span
                          key={`stack-${idx}`}
                          className="rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-xs text-text"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                {mediaItems.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Media
                    </h3>
                    <div className="space-y-4">
                      {mediaItems.map((item, idx) => {
                        if (item.type === "video") {
                          return (
                            <VideoEmbed
                              key={`media-video-${item.provider}-${item.id}-${idx}`}
                              provider={item.provider}
                              id={item.id}
                              title={item.title}
                              fallbackHref={primaryVideoHref}
                            />
                          );
                        }

                        if (item.type === "image") {
                          return (
                            <div
                              key={`media-image-${idx}`}
                              className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-bg"
                            >
                              <Image
                                src={item.src}
                                alt={item.alt}
                                fill
                                sizes="(max-width: 768px) 100vw, 768px"
                                className="object-cover"
                              />
                            </div>
                          );
                        }

                        return (
                          <div
                            key={`media-placeholder-${idx}`}
                            className="flex aspect-video w-full items-center justify-center rounded-md border border-dashed border-border bg-bg/60 px-4 text-center font-mono text-xs text-muted"
                          >
                            {item.caption}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {displayLinks.length > 0 && (
                  <section className="space-y-3 border-t border-border pt-5">
                    <h3 className="font-mono text-xs uppercase tracking-widest text-muted">
                      Links
                    </h3>
                    <div className="flex flex-wrap gap-3">
                      {displayLinks.map((link, idx) => {
                        const matchedRepo = findPinnedByHref(
                          link.href,
                          pinnedRepos,
                        );
                        const chipParts: string[] = [];
                        if (matchedRepo?.primaryLanguage?.name) {
                          chipParts.push(matchedRepo.primaryLanguage.name);
                        }
                        if (matchedRepo && matchedRepo.stargazerCount > 0) {
                          chipParts.push(`★ ${matchedRepo.stargazerCount}`);
                        }
                        const repoChipText = chipParts.join(" · ");

                        return (
                          <div
                            key={`modal-link-${link.kind}-${idx}`}
                            className="inline-flex flex-wrap items-center gap-2"
                          >
                            <a
                              href={link.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 rounded-sm border border-border bg-bg px-3.5 py-2 font-mono text-xs text-text transition-colors hover:border-gold/60 hover:text-gold"
                            >
                              <span className="text-[10px] uppercase tracking-wider text-muted">
                                {LINK_KIND_LABELS[link.kind]}
                              </span>
                              <span aria-hidden="true" className="text-border">
                                |
                              </span>
                              <span>{link.label}</span>
                            </a>
                            {repoChipText && (
                              <span className="rounded-sm border border-border bg-bg px-2.5 py-1.5 font-mono text-[11px] text-muted">
                                {repoChipText}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
