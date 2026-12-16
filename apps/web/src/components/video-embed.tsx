"use client";

import { isSafeExternalOrLocalHref } from "@portfolio/shared";
import { useState } from "react";

interface VideoEmbedProps {
  provider: "youtube" | "drive";
  id: string;
  title: string;
  fallbackHref?: string;
}

const SAFE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]+$/;

function buildEmbedUrl(provider: "youtube" | "drive", id: string): string {
  if (provider === "youtube") {
    return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
  }
  return `https://drive.google.com/file/d/${id}/preview`;
}

function buildDefaultWatchHref(
  provider: "youtube" | "drive",
  id: string,
): string {
  if (provider === "youtube") {
    return `https://youtu.be/${id}`;
  }
  return `https://drive.google.com/file/d/${id}/view`;
}

export function VideoEmbed({
  provider,
  id,
  title,
  fallbackHref,
}: VideoEmbedProps) {
  const [isLoaded, setIsLoaded] = useState(false);

  if (!SAFE_VIDEO_ID_REGEX.test(id)) {
    return null;
  }

  const embedUrl = buildEmbedUrl(provider, id);
  const resolvedFallbackHref =
    fallbackHref && isSafeExternalOrLocalHref(fallbackHref)
      ? fallbackHref
      : buildDefaultWatchHref(provider, id);

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="aspect-video w-full overflow-hidden rounded-md border border-border bg-bg">
        {isLoaded ? (
          <iframe
            src={embedUrl}
            title={title}
            allow="autoplay; fullscreen"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setIsLoaded(true)}
            aria-label={`Play ${title}`}
            className="group flex h-full w-full cursor-pointer flex-col items-center justify-center gap-3 px-4 text-center transition-colors hover:bg-surface/60"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-accent/60 bg-accent/15 text-accent transition-transform group-hover:scale-105">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="ml-0.5 h-5 w-5"
              >
                <path d="M8 5.14v14l11-7-11-7z" />
              </svg>
            </span>
            <div className="space-y-1">
              <span className="block font-mono text-[11px] uppercase tracking-widest text-gold">
                Video demo
              </span>
              <span className="block text-sm font-medium text-text">
                {title}
              </span>
            </div>
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1.5 rounded-md border border-border bg-bg px-3.5 py-3 sm:w-44">
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
          Fallback link
        </span>
        <a
          href={resolvedFallbackHref}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-xs text-gold underline underline-offset-4 hover:text-text"
        >
          Watch video demo
        </a>
      </div>
    </div>
  );
}
