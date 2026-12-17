"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function computeActiveSectionIndex(sectionIds: readonly string[]): number {
  if (sectionIds.length === 0) {
    return 0;
  }

  if (window.scrollY <= 16) {
    return 0;
  }

  const scrollBottom = window.scrollY + window.innerHeight;
  const docHeight = document.documentElement.scrollHeight;
  if (scrollBottom >= docHeight - 4) {
    return sectionIds.length - 1;
  }

  const threshold = window.innerHeight * 0.4;
  let active = 0;

  for (let i = 0; i < sectionIds.length; i++) {
    const id = sectionIds[i];
    if (!id) continue;
    if (id === "top") {
      active = 0;
      continue;
    }
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.getBoundingClientRect().top <= threshold) {
      active = i;
    }
  }

  return active;
}

export function useSectionSpy(sectionIds: readonly string[]) {
  const [activeIndex, setActiveIndex] = useState(0);
  const sectionIdsRef = useRef(sectionIds);
  sectionIdsRef.current = sectionIds;

  const programmaticScrollRef = useRef(false);
  const scrollUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const clearProgrammaticLock = useCallback(() => {
    programmaticScrollRef.current = false;
    clearTimeout(scrollUnlockTimerRef.current);
  }, []);

  useEffect(() => {
    if (sectionIds.length === 0) {
      return undefined;
    }

    let rafId = 0;

    const syncFromScroll = () => {
      rafId = 0;
      if (programmaticScrollRef.current) {
        return;
      }
      const nextIndex = computeActiveSectionIndex(sectionIdsRef.current);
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
      if (target?.closest(".staggered-menu-panel")) {
        return;
      }
      clearProgrammaticLock();
    };

    syncFromScroll();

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
      clearTimeout(scrollUnlockTimerRef.current);
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("scrollend", handleScrollEnd);
      window.removeEventListener("wheel", handleUserInterrupt);
      window.removeEventListener("touchstart", handleUserInterrupt);
    };
  }, [sectionIds.length, clearProgrammaticLock]);

  const scrollToSection = useCallback((id: string) => {
    const ids = sectionIdsRef.current;
    const index = ids.indexOf(id);
    if (index >= 0) {
      setActiveIndex(index);
    }

    const prefersReducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const behavior: ScrollBehavior = prefersReducedMotion ? "auto" : "smooth";

    if (id === "top") {
      if (window.scrollY <= 2) {
        return;
      }
      if (!prefersReducedMotion) {
        programmaticScrollRef.current = true;
        clearTimeout(scrollUnlockTimerRef.current);
        scrollUnlockTimerRef.current = setTimeout(() => {
          programmaticScrollRef.current = false;
          setActiveIndex(computeActiveSectionIndex(sectionIdsRef.current));
        }, 950);
      }
      window.scrollTo({ top: 0, behavior });
      return;
    }

    const el = document.getElementById(id);
    if (!el) {
      return;
    }

    if (Math.abs(el.getBoundingClientRect().top) > 2 && !prefersReducedMotion) {
      programmaticScrollRef.current = true;
      clearTimeout(scrollUnlockTimerRef.current);
      scrollUnlockTimerRef.current = setTimeout(() => {
        programmaticScrollRef.current = false;
        setActiveIndex(computeActiveSectionIndex(sectionIdsRef.current));
      }, 950);
    }

    el.scrollIntoView({ behavior, block: "start" });
  }, []);

  return { activeIndex, scrollToSection };
}
