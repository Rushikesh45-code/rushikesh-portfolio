import {
  driveImageUrl,
  driveVideoThumbUrl,
  youtubeThumbUrl,
  type ProjectMedia,
} from "@portfolio/shared";

export interface ScrollMetrics {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

export interface ScrollArrowState {
  canScrollLeft: boolean;
  canScrollRight: boolean;
}

/**
 * Determines which desktop horizontal scroll arrows should be visible based on
 * container dimensions, tolerating sub-pixel rounding up to 2px.
 */
export function computeScrollArrows(metrics: ScrollMetrics): ScrollArrowState {
  const tolerance = 2;
  const maxScroll = metrics.scrollWidth - metrics.clientWidth;
  if (maxScroll <= tolerance) {
    return { canScrollLeft: false, canScrollRight: false };
  }

  return {
    canScrollLeft: metrics.scrollLeft > tolerance,
    canScrollRight: metrics.scrollLeft < maxScroll - tolerance,
  };
}

/**
 * Detects horizontal swipe direction for touch gestures above the pixel
 * threshold, ignoring mostly-vertical swipes.
 */
export function detectSwipeDirection(
  deltaX: number,
  deltaY: number,
  threshold = 50,
): "left" | "right" | null {
  if (Math.abs(deltaX) < threshold) {
    return null;
  }
  if (Math.abs(deltaY) >= Math.abs(deltaX)) {
    return null;
  }
  return deltaX < 0 ? "left" : "right";
}

export function isLocalOriginImagePath(src: string | undefined): boolean {
  if (!src) {
    return false;
  }
  const trimmed = src.trim();
  return trimmed.startsWith("/") && !trimmed.startsWith("//");
}

export function getGalleryTileImageUrl(
  item: Extract<ProjectMedia, { type: "image" | "video" }>,
): string | null {
  if (item.type === "image") {
    if (item.provider === "drive" && item.id) {
      return driveImageUrl(item.id, 600);
    }
    return item.src?.trim() || null;
  }
  return item.provider === "youtube"
    ? youtubeThumbUrl(item.id)
    : driveVideoThumbUrl(item.id, 600);
}

export function getViewerImageUrl(
  item: Extract<ProjectMedia, { type: "image" }>,
): string | null {
  if (item.provider === "drive" && item.id) {
    return driveImageUrl(item.id, 1600);
  }
  return item.src?.trim() || null;
}

export function getMediaDescription(
  item: Extract<ProjectMedia, { type: "image" | "video" }>,
): string {
  return item.type === "image" ? item.alt : item.title;
}
