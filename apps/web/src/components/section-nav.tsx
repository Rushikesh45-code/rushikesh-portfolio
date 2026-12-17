"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import OptionWheel from "@/components/option-wheel";

interface SectionItem {
  label: string;
  id: string;
}

const SECTION_DEFINITIONS: readonly [label: string, id: string][] = [
  ["Home", "top"],
  ["About", "about"],
  ["Projects", "projects"],
  ["Arsenal", "technologies"],
  ["Education", "education"],
  ["Certifications", "certifications"],
  ["Contact", "contact"],
];

const PANEL_FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  '[role="listbox"]',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getVisibleSections(): SectionItem[] {
  return SECTION_DEFINITIONS.filter(
    ([, id]) => id === "top" || document.getElementById(id) !== null,
  ).map(([label, id]) => ({ label, id }));
}

function computeActiveSectionIndex(sections: SectionItem[]): number {
  if (sections.length === 0) {
    return 0;
  }

  if (window.scrollY <= 16) {
    return 0;
  }

  const scrollBottom = window.scrollY + window.innerHeight;
  const docHeight = document.documentElement.scrollHeight;
  if (scrollBottom >= docHeight - 4) {
    return sections.length - 1;
  }

  const threshold = window.innerHeight * 0.4;
  let active = 0;

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    if (!section) continue;
    if (section.id === "top") {
      active = 0;
      continue;
    }
    const el = document.getElementById(section.id);
    if (!el) continue;
    if (el.getBoundingClientRect().top <= threshold) {
      active = i;
    }
  }

  return active;
}

export function SectionNav() {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [mounted, setMounted] = useState(false);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPanelOpen, setIsPanelOpen] = useState(false);

  const sectionsRef = useRef<SectionItem[]>([]);
  const programmaticScrollRef = useRef(false);
  const scrollUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const pendingNavigateTimerRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined);
  const pillRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const wasPanelOpenRef = useRef(false);

  // Render wheel navigation only after mount so SSR HTML stays clean.
  useEffect(() => {
    const presentSections = getVisibleSections();
    sectionsRef.current = presentSections;
    setSections(presentSections);
    setActiveIndex(computeActiveSectionIndex(presentSections));
    setMounted(true);
  }, []);

  const clearProgrammaticLock = useCallback(() => {
    programmaticScrollRef.current = false;
    clearTimeout(scrollUnlockTimerRef.current);
  }, []);

  // Scroll spy (passive + rAF throttled).
  useEffect(() => {
    if (!mounted || sections.length === 0) {
      return undefined;
    }

    let rafId = 0;

    const syncFromScroll = () => {
      rafId = 0;
      if (programmaticScrollRef.current) {
        return;
      }
      const nextIndex = computeActiveSectionIndex(sectionsRef.current);
      setActiveIndex((prev) => (prev === nextIndex ? prev : nextIndex));
    };

    const scheduleSync = () => {
      if (rafId !== 0) {
        return;
      }
      rafId = window.requestAnimationFrame(syncFromScroll);
    };

    const handleScrollEnd = () => {
      if (programmaticScrollRef.current) {
        clearProgrammaticLock();
        scheduleSync();
      }
    };

    const handleUserInterrupt = (event: Event) => {
      if (!programmaticScrollRef.current) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="listbox"]')) {
        return;
      }
      clearProgrammaticLock();
    };

    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    window.addEventListener("scrollend", handleScrollEnd, { passive: true });
    window.addEventListener("wheel", handleUserInterrupt, { passive: true });
    window.addEventListener("touchstart", handleUserInterrupt, {
      passive: true,
    });

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("scrollend", handleScrollEnd);
      window.removeEventListener("wheel", handleUserInterrupt);
      window.removeEventListener("touchstart", handleUserInterrupt);
    };
  }, [mounted, sections.length, clearProgrammaticLock]);

  const navigateToSection = useCallback(
    (index: number) => {
      const section = sectionsRef.current[index];
      if (!section) {
        return;
      }

      setActiveIndex(index);

      const behavior: ScrollBehavior = prefersReducedMotion ? "auto" : "smooth";

      if (section.id === "top") {
        if (window.scrollY <= 2) {
          return;
        }
        if (!prefersReducedMotion) {
          programmaticScrollRef.current = true;
          clearTimeout(scrollUnlockTimerRef.current);
          scrollUnlockTimerRef.current = setTimeout(() => {
            programmaticScrollRef.current = false;
            setActiveIndex(computeActiveSectionIndex(sectionsRef.current));
          }, 950);
        }
        window.scrollTo({ top: 0, behavior });
        return;
      }

      const el = document.getElementById(section.id);
      if (!el) {
        return;
      }

      if (Math.abs(el.getBoundingClientRect().top) > 2 && !prefersReducedMotion) {
        programmaticScrollRef.current = true;
        clearTimeout(scrollUnlockTimerRef.current);
        scrollUnlockTimerRef.current = setTimeout(() => {
          programmaticScrollRef.current = false;
          setActiveIndex(computeActiveSectionIndex(sectionsRef.current));
        }, 950);
      }

      el.scrollIntoView({ behavior, block: "start" });
    },
    [prefersReducedMotion],
  );

  const handleDesktopChange = useCallback(
    (index: number) => {
      navigateToSection(index);
    },
    [navigateToSection],
  );

  const closePanel = useCallback(() => {
    setIsPanelOpen(false);
  }, []);

  const handleMobileChange = useCallback(
    (index: number) => {
      setActiveIndex(index);
      setIsPanelOpen(false);
      clearTimeout(pendingNavigateTimerRef.current);
      // Close the backdrop first, then scroll after ~250ms so body scroll is unlocked.
      pendingNavigateTimerRef.current = setTimeout(
        () => {
          navigateToSection(index);
        },
        prefersReducedMotion ? 50 : 250,
      );
    },
    [navigateToSection, prefersReducedMotion],
  );

  // Cleanup pending timers on unmount.
  useEffect(() => {
    return () => {
      clearTimeout(scrollUnlockTimerRef.current);
      clearTimeout(pendingNavigateTimerRef.current);
    };
  }, []);

  // Lock body scroll without layout jump while the small-viewport panel is open.
  useEffect(() => {
    if (!isPanelOpen) {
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
  }, [isPanelOpen]);

  // Focus the wheel on panel open; return focus to the pill on close.
  useEffect(() => {
    if (isPanelOpen) {
      wasPanelOpenRef.current = true;
      const frameId = window.requestAnimationFrame(() => {
        const listbox =
          dialogRef.current?.querySelector<HTMLElement>('[role="listbox"]');
        listbox?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    if (wasPanelOpenRef.current) {
      wasPanelOpenRef.current = false;
      const frameId = window.requestAnimationFrame(() => {
        pillRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    return undefined;
  }, [isPanelOpen]);

  // Escape & Tab focus trap inside the small-viewport panel.
  useEffect(() => {
    if (!isPanelOpen) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePanel();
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
        dialogEl.querySelectorAll<HTMLElement>(PANEL_FOCUSABLE_SELECTOR),
      ).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

      if (focusable.length === 0) {
        event.preventDefault();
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
  }, [isPanelOpen, closePanel]);

  if (!mounted || sections.length === 0) {
    return null;
  }

  const labels = sections.map((section) => section.label);
  const activeLabel = sections[activeIndex]?.label ?? sections[0]?.label ?? "Home";
  const wheelBlur = prefersReducedMotion ? 0 : 1.2;
  const wheelSmoothing = prefersReducedMotion ? 1 : 200;

  return (
    <>
      {/* Layout A (>=1280px): note that scrolling the mouse wheel over OptionWheel changes sections by component design. */}
      <nav
        aria-label="Sections"
        className="fixed right-0 top-1/2 z-40 hidden h-[360px] w-[190px] -translate-y-1/2 min-[1280px]:block"
      >
        <div className="h-full w-full rounded-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-gold">
          <OptionWheel
            items={labels}
            ariaLabel="Page sections"
            side="right"
            fontSize={1.1}
            spacing={1.7}
            curve={1}
            tilt={9}
            blur={wheelBlur}
            fade={0.3}
            inset={14}
            loop={false}
            draggable
            textColor="#8a867f"
            activeColor="#ECE8E1"
            smoothing={wheelSmoothing}
            selected={activeIndex}
            defaultSelected={activeIndex}
            onChange={handleDesktopChange}
          />
        </div>
      </nav>

      {/* Layout B (<1280px): bottom-right pill + dialog overlay */}
      {!isPanelOpen && (
        <button
          ref={pillRef}
          type="button"
          aria-haspopup="dialog"
          aria-label="Open section menu"
          onClick={() => setIsPanelOpen(true)}
          className="fixed bottom-5 right-4 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-surface/90 px-3.5 py-2 font-mono text-[11px] uppercase tracking-widest text-text backdrop-blur-md transition-colors hover:border-gold/60 min-[1280px]:hidden"
        >
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
          <span>{activeLabel}</span>
          <span aria-hidden="true" className="text-[10px] text-gold">
            ▲
          </span>
        </button>
      )}

      <AnimatePresence>
        {isPanelOpen && (
          <motion.div
            ref={dialogRef}
            key="section-nav-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Sections"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                closePanel();
              }
            }}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs min-[1280px]:hidden"
          >
            <button
              type="button"
              onClick={closePanel}
              className="fixed top-5 right-4 cursor-pointer rounded-sm border border-border bg-surface px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:border-gold/60 hover:text-gold"
            >
              Close
            </button>

            <div
              onClick={(event) => event.stopPropagation()}
              className="fixed right-0 top-1/2 h-[340px] w-[230px] -translate-y-1/2 rounded-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-gold"
            >
              <OptionWheel
                items={labels}
                ariaLabel="Page sections"
                side="right"
                fontSize={1.5}
                spacing={1.6}
                curve={1}
                tilt={9}
                blur={wheelBlur}
                fade={0.3}
                inset={14}
                loop={false}
                draggable
                textColor="#8a867f"
                activeColor="#ECE8E1"
                smoothing={wheelSmoothing}
                selected={activeIndex}
                defaultSelected={activeIndex}
                onChange={handleMobileChange}
              />
            </div>

            <p className="pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-xs uppercase tracking-widest text-muted">
              Drag or tap a section
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
