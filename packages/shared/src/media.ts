export type ParsedMediaLink =
  | { kind: "drive"; id: string }
  | { kind: "youtube"; id: string }
  | { kind: "invalid"; reason: string };

export const MEDIA_ID_REGEX = /^[A-Za-z0-9_-]{10,}$/;

const ALLOWED_DRIVE_HOSTS = new Set([
  "drive.google.com",
  "drive.usercontent.google.com",
]);

const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
]);

const EXPLICIT_SCHEME_REGEX = /^[A-Za-z][A-Za-z0-9+.-]*:/;

/**
 * Parses a pasted Google Drive or YouTube link (or bare Drive ID) into a
 * normalized provider kind and ID, or a short human-readable rejection reason.
 */
export function parseMediaLink(input: string): ParsedMediaLink {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      kind: "invalid",
      reason: "Paste a Google Drive or YouTube link.",
    };
  }

  // Allow bare Drive IDs (no scheme, slashes, dots, or query punctuation).
  if (
    !EXPLICIT_SCHEME_REGEX.test(trimmed) &&
    !/[/.:?&#\s]/.test(trimmed)
  ) {
    if (MEDIA_ID_REGEX.test(trimmed)) {
      return { kind: "drive", id: trimmed };
    }
    return {
      kind: "invalid",
      reason: "That ID is too short or contains unsupported characters.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      kind: "invalid",
      reason: "Enter a full https:// Google Drive or YouTube link.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      kind: "invalid",
      reason: "Only Google Drive and YouTube links are supported.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (host === "docs.google.com") {
    if (/\/folders(?:\/|$)/i.test(pathname)) {
      return {
        kind: "invalid",
        reason:
          "That is a folder link. Open the file itself and copy its link.",
      };
    }
    return {
      kind: "invalid",
      reason:
        "Google Docs, Sheets, and Slides links are not supported. Share an image or video file in Drive instead.",
    };
  }

  if (ALLOWED_DRIVE_HOSTS.has(host)) {
    if (/\/folders(?:\/|$)/i.test(pathname)) {
      return {
        kind: "invalid",
        reason:
          "That is a folder link. Open the file itself and copy its link.",
      };
    }

    const filePathMatch = pathname.match(
      /^\/file(?:\/u\/\d+)?\/d\/([^/]+)/,
    );
    const candidateId =
      filePathMatch?.[1] ??
      (pathname === "/open" ||
      pathname === "/uc" ||
      (host === "drive.usercontent.google.com" && pathname === "/download")
        ? parsed.searchParams.get("id")
        : null);

    if (candidateId === null) {
      return {
        kind: "invalid",
        reason: "Could not find a Google Drive file ID in that link.",
      };
    }

    if (!MEDIA_ID_REGEX.test(candidateId)) {
      return {
        kind: "invalid",
        reason: "That Google Drive file ID looks invalid.",
      };
    }

    return { kind: "drive", id: candidateId };
  }

  if (ALLOWED_YOUTUBE_HOSTS.has(host)) {
    let candidateId: string | null = null;

    if (host === "youtu.be") {
      const seg = pathname.replace(/^\/+/, "").split("/")[0];
      candidateId = seg || null;
    } else if (pathname === "/watch") {
      candidateId = parsed.searchParams.get("v");
    } else {
      const pathMatch = pathname.match(/^\/(?:shorts|embed)\/([^/]+)/);
      candidateId = pathMatch?.[1] ?? null;
    }

    if (!candidateId) {
      return {
        kind: "invalid",
        reason: "Could not find a YouTube video ID in that link.",
      };
    }

    if (!MEDIA_ID_REGEX.test(candidateId)) {
      return {
        kind: "invalid",
        reason: "That YouTube video ID looks invalid.",
      };
    }

    return { kind: "youtube", id: candidateId };
  }

  return {
    kind: "invalid",
    reason: "Only Google Drive and YouTube links are supported.",
  };
}

/**
 * Extracts a Google Drive file ID from a URL or bare ID; returns null for
 * folders, YouTube links, Docs/Sheets/Slides, or invalid links.
 */
export function extractDriveFileId(input: string): string | null {
  const result = parseMediaLink(input);
  return result.kind === "drive" ? result.id : null;
}

export function driveImageUrl(id: string, width: number): string {
  const safeWidth = Math.max(1, Math.round(width));
  return `https://lh3.googleusercontent.com/d/${id}=w${safeWidth}`;
}

export function driveVideoThumbUrl(id: string, width: number): string {
  const safeWidth = Math.max(1, Math.round(width));
  return `https://drive.google.com/thumbnail?id=${id}&sz=w${safeWidth}`;
}

export function youtubeThumbUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}
