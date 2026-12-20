"use client";

import {
  isSafeExternalOrLocalHref,
  type ProjectMedia,
} from "@portfolio/shared";
import { useReducedMotion } from "framer-motion";
import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  computeScrollArrows,
  detectSwipeDirection,
  getGalleryTileImageUrl,
  getMediaDescription,
  getViewerImageUrl,
  isLocalOriginImagePath,
} from "@/lib/media-gallery";

type InteractiveMediaItem = Extract<ProjectMedia, { type: "image" | "video" }>;

interface ProjectMediaGalleryProps {
  media: readonly ProjectMedia[];
  primaryVideoHref?: string;
  onViewerOpenChange?: (isOpen: boolean) => void;
}

const VIEWER_FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "iframe",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const SAFE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]+$/;

function buildVideoEmbedUrl(provider: "youtube" | "drive", id: string): string {
  if (provider === "youtube") {
    return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
  }
  return `https://drive.google.com/file/d/${id}/preview`;
}

function buildVideoWatchHref(
  provider: "youtube" | "drive",
  id: string,
  primaryVideoHref?: string,
): string {
  if (primaryVideoHref && isSafeExternalOrLocalHref(primaryVideoHref)) {
    return primaryVideoHref;
  }
  if (provider === "youtube") {
    return `https://youtu.be/${id}`;
  }
  return `https://drive.google.com/file/d/${id}/view`;
}

function MediaTile({
  item,
  index,
  onOpen,
}: {
  item: InteractiveMediaItem;
  index: number;
  onOpen: (interactiveIdx: number, trigger: HTMLButtonElement) => void;
}) {
  const imageUrl = getGalleryTileImageUrl(item);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (
      imgRef.current &&
      imgRef.current.complete &&
      imgRef.current.naturalWidth > 0 &&
      imageUrl
    ) {
      setLoadedUrl(imageUrl);
    }
  }, [imageUrl]);

  const description = getMediaDescription(item);
  const isLoaded = imageUrl !== null && loadedUrl === imageUrl;
  const isFailed = imageUrl === null || failedUrl === imageUrl;
  const isLocal =
    item.type === "image" && isLocalOriginImagePath(item.src);

  return (
    <button
      type="button"
      onClick={(event) => onOpen(index, event.currentTarget)}
      aria-label={
        item.type === "video"
          ? `Play video: ${description}`
          : `View screenshot: ${description}`
      }
      className={`group relative flex h-[200px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[6px] border border-border bg-surface text-left transition-colors hover:border-gold/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:h-[240px] ${
        !isLoaded && !isFailed ? "min-w-[280px]" : ""
      } ${isFailed ? "aspect-video min-w-[240px]" : ""}`}
    >
      {!isLoaded && !isFailed && (
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-bg/70 motion-reduce:animate-none"
        />
      )}

      {!isFailed && isLocal && item.type === "image" && item.src && (
        <Image
          src={item.src}
          alt={description}
          width={1600}
          height={900}
          onLoad={() => setLoadedUrl(imageUrl)}
          onError={() => setFailedUrl(imageUrl)}
          className="h-full w-auto object-contain"
        />
      )}

      {!isFailed && !isLocal && imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={imageUrl}
          alt={item.type === "video" ? "" : description}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoadedUrl(imageUrl)}
          onError={() => setFailedUrl(imageUrl)}
          className="block h-[200px] w-auto object-contain sm:h-[240px]"
        />
      )}

      {isFailed && item.type === "image" && (
        <span className="px-4 text-center font-mono text-xs text-muted">
          Image unavailable
        </span>
      )}

      {item.type === "video" && (
        <>
          <span
            aria-hidden="true"
            className="absolute top-2.5 left-2.5 rounded-sm border border-border bg-bg/90 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-gold"
          >
            Video
          </span>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/25 px-4 text-center"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-text shadow-md transition-transform group-hover:scale-105 motion-reduce:transition-none">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="ml-0.5 h-5 w-5"
              >
                <path d="M8 5.14v14l11-7-11-7z" />
              </svg>
            </span>
            {isFailed && (
              <span className="max-w-[200px] truncate font-mono text-xs text-text">
                {description}
              </span>
            )}
          </span>
        </>
      )}
    </button>
  );
}

function MediaViewerDialog({
  items,
  activeIndex,
  primaryVideoHref,
  onClose,
  onPrev,
  onNext,
}: {
  items: readonly InteractiveMediaItem[];
  activeIndex: number;
  primaryVideoHref?: string;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [failedImageKey, setFailedImageKey] = useState<string | null>(null);

  const item = items[activeIndex];
  const isFirst = activeIndex <= 0;
  const isLast = activeIndex >= items.length - 1;

  // Focus Close button when viewer opens.
  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  // Preload only neighboring images (+/- 1) after opening/navigating.
  useEffect(() => {
    const neighbors = [items[activeIndex - 1], items[activeIndex + 1]];
    for (const neighbor of neighbors) {
      if (!neighbor || neighbor.type !== "image") {
        continue;
      }
      const url = getViewerImageUrl(neighbor);
      if (!url) continue;
      const img = new window.Image();
      img.referrerPolicy = "no-referrer";
      img.src = url;
    }
  }, [activeIndex, items]);

  // Handle Escape, ArrowLeft/ArrowRight, and focus trap inside the viewer.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (!isFirst) {
          onPrev();
        }
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (!isLast) {
          onNext();
        }
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const viewerEl = viewerRef.current;
      if (!viewerEl) return;

      const focusable = Array.from(
        viewerEl.querySelectorAll<HTMLElement>(VIEWER_FOCUSABLE_SELECTOR),
      ).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

      if (focusable.length === 0) {
        event.preventDefault();
        viewerEl.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      const activeEl = document.activeElement;
      if (event.shiftKey) {
        if (activeEl === first || !viewerEl.contains(activeEl)) {
          event.preventDefault();
          last.focus();
        }
      } else if (activeEl === last || !viewerEl.contains(activeEl)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isFirst, isLast, onClose, onNext, onPrev]);

  if (!item) {
    return null;
  }

  const description = getMediaDescription(item);
  const viewerImageUrl = item.type === "image" ? getViewerImageUrl(item) : null;
  const itemKey = `${item.type}-${activeIndex}-${viewerImageUrl ?? (item.type === "video" ? item.id : "")}`;
  const isImageFailed =
    item.type === "image" &&
    (!viewerImageUrl || failedImageKey === itemKey);

  return createPortal(
    <div
      ref={viewerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
      tabIndex={-1}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          event.stopPropagation();
          onClose();
        }
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        if (touch) {
          touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        }
      }}
      onTouchEnd={(event) => {
        const start = touchStartRef.current;
        const touch = event.changedTouches[0];
        touchStartRef.current = null;
        if (!start || !touch) return;

        const dir = detectSwipeDirection(
          touch.clientX - start.x,
          touch.clientY - start.y,
          50,
        );
        if (dir === "left" && !isLast) {
          onNext();
        } else if (dir === "right" && !isFirst) {
          onPrev();
        }
      }}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-between bg-[#0B0B0C]/94 p-4 text-text backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex w-full max-w-5xl items-center justify-between gap-4"
      >
        <span className="font-mono text-xs tracking-wider text-muted">
          {activeIndex + 1} / {items.length}
        </span>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close media viewer"
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-sm border border-border bg-surface text-muted transition-colors hover:border-accent/60 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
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

      <div
        onClick={(event) => event.stopPropagation()}
        className="relative flex min-h-0 flex-1 items-center justify-center gap-3 py-3"
      >
        <button
          type="button"
          disabled={isFirst}
          onClick={onPrev}
          aria-label="Previous media"
          className="hidden h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-text transition-colors hover:border-gold/70 hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-30 sm:inline-flex"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="h-4 w-4"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 18l-6-6 6-6"
            />
          </svg>
        </button>

        <div className="flex max-h-[80vh] max-w-[92vw] items-center justify-center">
          {item.type === "image" && !isImageFailed && viewerImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={itemKey}
              src={viewerImageUrl}
              alt={description}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFailedImageKey(itemKey)}
              className="max-h-[80vh] max-w-[92vw] rounded-sm border border-border bg-surface object-contain"
            />
          )}

          {item.type === "image" && isImageFailed && (
            <div className="flex aspect-video w-[min(92vw,560px)] items-center justify-center rounded-sm border border-border bg-surface px-6 text-center font-mono text-xs text-muted">
              Image unavailable
            </div>
          )}

          {item.type === "video" && (
            <div className="w-[min(92vw,960px)] space-y-2.5">
              {SAFE_VIDEO_ID_REGEX.test(item.id) ? (
                <div className="aspect-video w-full overflow-hidden rounded-sm border border-border bg-bg">
                  <iframe
                    key={itemKey}
                    src={buildVideoEmbedUrl(item.provider, item.id)}
                    title={item.title}
                    allow="autoplay; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-sm border border-border bg-surface px-6 text-center font-mono text-xs text-muted">
                  Video unavailable
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs text-muted">
                <span>Having trouble with the player?</span>
                <a
                  href={buildVideoWatchHref(
                    item.provider,
                    item.id,
                    primaryVideoHref,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gold underline underline-offset-4 hover:text-text"
                >
                  Watch video demo
                </a>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={isLast}
          onClick={onNext}
          aria-label="Next media"
          className="hidden h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-text transition-colors hover:border-gold/70 hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-30 sm:inline-flex"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="h-4 w-4"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9 6l6 6-6 6"
            />
          </svg>
        </button>
      </div>

      <div
        onClick={(event) => event.stopPropagation()}
        className="flex w-full max-w-4xl flex-col items-center gap-2 text-center"
      >
        <p className="text-sm text-text/95">{description}</p>
        {item.caption && (
          <p className="text-xs text-muted">{item.caption}</p>
        )}
        <div className="flex items-center gap-3 sm:hidden">
          <button
            type="button"
            disabled={isFirst}
            onClick={onPrev}
            aria-label="Previous media"
            className="cursor-pointer rounded-sm border border-border bg-surface px-3 py-1 font-mono text-xs text-text disabled:cursor-not-allowed disabled:opacity-35"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={isLast}
            onClick={onNext}
            aria-label="Next media"
            className="cursor-pointer rounded-sm border border-border bg-surface px-3 py-1 font-mono text-xs text-text disabled:cursor-not-allowed disabled:opacity-35"
          >
            Next
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function ProjectMediaGallery({
  media,
  primaryVideoHref,
  onViewerOpenChange,
}: ProjectMediaGalleryProps) {
  const prefersReducedMotion = useReducedMotion();
  const stripRef = useRef<HTMLDivElement>(null);
  const triggerTileRef = useRef<HTMLButtonElement | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [arrowState, setArrowState] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });

  const interactiveItems = useMemo(
    () =>
      media.filter(
        (item): item is InteractiveMediaItem => item.type !== "placeholder",
      ),
    [media],
  );

  const interactiveIndexMap = useMemo(() => {
    const map = new Map<ProjectMedia, number>();
    let idx = 0;
    for (const item of media) {
      if (item.type !== "placeholder") {
        map.set(item, idx);
        idx += 1;
      }
    }
    return map;
  }, [media]);

  const updateScrollArrows = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const next = computeScrollArrows({
      scrollLeft: el.scrollLeft,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    });
    setArrowState((prev) =>
      prev.canScrollLeft === next.canScrollLeft &&
      prev.canScrollRight === next.canScrollRight
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return undefined;

    updateScrollArrows();

    const onScroll = () => updateScrollArrows();
    el.addEventListener("scroll", onScroll, { passive: true });

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updateScrollArrows())
        : null;
    observer?.observe(el);

    return () => {
      el.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, [media, updateScrollArrows]);

  useEffect(() => {
    onViewerOpenChange?.(viewerIndex !== null);
  }, [onViewerOpenChange, viewerIndex]);

  const handleOpenViewer = useCallback(
    (interactiveIdx: number, trigger: HTMLButtonElement) => {
      triggerTileRef.current = trigger;
      setViewerIndex(interactiveIdx);
    },
    [],
  );

  const handleCloseViewer = useCallback(() => {
    setViewerIndex(null);
    window.requestAnimationFrame(() => {
      triggerTileRef.current?.focus();
    });
  }, []);

  const scrollByStrip = useCallback(
    (direction: -1 | 1) => {
      const el = stripRef.current;
      if (!el) return;
      const delta = Math.max(200, Math.round(el.clientWidth * 0.8)) * direction;
      el.scrollBy({
        left: delta,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [prefersReducedMotion],
  );

  return (
    <div className="relative min-w-0">
      {arrowState.canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByStrip(-1)}
          aria-label="Scroll media left"
          className="absolute top-1/2 left-2 z-10 hidden h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-bg/90 text-text shadow-md transition-colors hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold md:inline-flex"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="h-4 w-4"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 18l-6-6 6-6"
            />
          </svg>
        </button>
      )}

      {arrowState.canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByStrip(1)}
          aria-label="Scroll media right"
          className="absolute top-1/2 right-2 z-10 hidden h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-bg/90 text-text shadow-md transition-colors hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold md:inline-flex"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="h-4 w-4"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9 6l6 6-6 6"
            />
          </svg>
        </button>
      )}

      <div
        ref={stripRef}
        role="list"
        aria-label={`Project media, ${media.length} ${media.length === 1 ? "item" : "items"}`}
        className="modal-scrollbar flex w-full min-w-0 snap-x snap-proximity gap-3 overflow-x-auto pb-2 [webkit-overflow-scrolling:touch]"
      >
        {media.map((item, idx) => {
          if (item.type === "placeholder") {
            return (
              <div
                key={`media-placeholder-${idx}`}
                role="listitem"
                className="flex h-[200px] min-w-[260px] shrink-0 snap-start items-center justify-center rounded-[6px] border border-dashed border-border bg-bg/60 px-4 text-center font-mono text-xs text-muted sm:h-[240px]"
              >
                {item.caption}
              </div>
            );
          }

          const interactiveIdx = interactiveIndexMap.get(item) ?? 0;

          return (
            <div
              key={`media-tile-${item.type}-${idx}`}
              role="listitem"
              className="shrink-0 snap-start"
            >
              <MediaTile
                item={item}
                index={interactiveIdx}
                onOpen={handleOpenViewer}
              />
            </div>
          );
        })}
      </div>

      {viewerIndex !== null && (
        <MediaViewerDialog
          items={interactiveItems}
          activeIndex={viewerIndex}
          primaryVideoHref={primaryVideoHref}
          onClose={handleCloseViewer}
          onPrev={() =>
            setViewerIndex((prev) =>
              prev === null ? null : Math.max(0, prev - 1),
            )
          }
          onNext={() =>
            setViewerIndex((prev) =>
              prev === null
                ? null
                : Math.min(interactiveItems.length - 1, prev + 1),
            )
          }
        />
      )}
    </div>
  );
}
