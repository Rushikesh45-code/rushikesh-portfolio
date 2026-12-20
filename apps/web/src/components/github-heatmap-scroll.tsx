"use client";

import { useEffect, useRef, type ReactNode } from "react";

interface GithubHeatmapScrollProps {
  children: ReactNode;
}

/**
 * Horizontal scroll container for the contribution heatmap SVG that starts
 * scrolled to the right edge on narrow viewports so recent weeks are visible.
 */
export function GithubHeatmapScroll({ children }: GithubHeatmapScrollProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth;
    }
  }, []);

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      aria-label="Contribution heatmap timeline"
      className="modal-scrollbar w-full overflow-x-auto pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
    >
      {children}
    </div>
  );
}
