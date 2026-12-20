"use client";

import {
  driveImageUrl,
  driveVideoThumbUrl,
  parseMediaLink,
  youtubeThumbUrl,
  type ProjectMedia,
} from "@portfolio/shared";
import { useEffect, useId, useState } from "react";
import { moveItem, removeItem } from "@/lib/form-utils";
import { TextField } from "./fields";

interface ProjectMediaEditorProps {
  fieldPrefix: string;
  items: readonly ProjectMedia[];
  errorsByPath: Record<string, string>;
  disabled?: boolean;
  onChange: (next: ProjectMedia[]) => void;
}

function getPreviewUrl(item: ProjectMedia): string | null {
  if (item.type === "image") {
    if (item.provider === "drive" && item.id) {
      return driveImageUrl(item.id, 400);
    }
    return item.src ?? null;
  }
  if (item.type === "video") {
    return item.provider === "youtube"
      ? youtubeThumbUrl(item.id)
      : driveVideoThumbUrl(item.id, 400);
  }
  return null;
}

function getTypeBadgeLabel(item: ProjectMedia): string {
  if (item.type === "image") {
    return item.provider === "drive" ? "Screenshot (Drive)" : "Image (URL)";
  }
  if (item.type === "video") {
    return item.provider === "youtube" ? "Video (YouTube)" : "Video (Drive)";
  }
  return "Placeholder (dev only)";
}

function MediaThumbnail({
  item,
  altLabel,
}: {
  item: ProjectMedia;
  altLabel: string;
}) {
  const previewUrl = getPreviewUrl(item);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    setFailedUrl(null);
  }, [previewUrl]);

  if (item.type === "placeholder") {
    return (
      <div className="flex h-[102px] w-[180px] shrink-0 items-center justify-center rounded-sm border border-dashed border-border bg-bg/60 px-3 text-center font-mono text-[11px] text-muted">
        Reserved slot
      </div>
    );
  }

  const hasError = !previewUrl || failedUrl === previewUrl;

  if (hasError) {
    return (
      <div className="flex min-h-[102px] w-[180px] shrink-0 items-center justify-center rounded-sm border border-border bg-bg px-3 py-2 text-center text-[11px] leading-snug text-muted">
        Preview could not load. Check the file is shared as &apos;Anyone with
        the link can view&apos;.
      </div>
    );
  }

  return (
    <div className="flex h-[102px] w-[180px] shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-bg">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={previewUrl}
        alt={altLabel}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(previewUrl)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

export function ProjectMediaEditor({
  fieldPrefix,
  items,
  errorsByPath,
  disabled,
  onChange,
}: ProjectMediaEditorProps) {
  const linkInputId = useId();
  const descInputId = useId();
  const radioGroupName = useId();

  const [linkInput, setLinkInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [driveKind, setDriveKind] = useState<"image" | "video">("image");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [descError, setDescError] = useState<string | null>(null);

  const trimmedLink = linkInput.trim();
  const liveParsed = trimmedLink ? parseMediaLink(trimmedLink) : null;
  const listError = errorsByPath[fieldPrefix];

  function handleAdd() {
    const parsed = parseMediaLink(linkInput);
    const desc = descriptionInput.trim();

    let hasError = false;
    if (parsed.kind === "invalid") {
      setLinkError(parsed.reason);
      hasError = true;
    } else {
      setLinkError(null);
    }

    if (!desc) {
      setDescError("This field is required");
      hasError = true;
    } else {
      setDescError(null);
    }

    if (hasError || parsed.kind === "invalid") {
      return;
    }

    let nextItem: ProjectMedia;
    if (parsed.kind === "youtube") {
      nextItem = {
        type: "video",
        provider: "youtube",
        id: parsed.id,
        title: desc,
      };
    } else if (driveKind === "video") {
      nextItem = {
        type: "video",
        provider: "drive",
        id: parsed.id,
        title: desc,
      };
    } else {
      nextItem = {
        type: "image",
        provider: "drive",
        id: parsed.id,
        alt: desc,
      };
    }

    onChange([...items, nextItem]);
    setLinkInput("");
    setDescriptionInput("");
    setDriveKind("image");
    setLinkError(null);
    setDescError(null);
  }

  return (
    <fieldset className="space-y-4">
      <legend className="font-mono text-xs uppercase tracking-wider text-muted">
        Media ({items.length})
      </legend>

      <p className="rounded-sm border border-border/80 bg-surface/60 px-3 py-2 text-xs leading-relaxed text-muted">
        Share each file in Drive as &apos;Anyone with the link can view&apos;.
        Export screenshots about 1600px wide so the page stays fast. Check that
        screenshots do not show private data.
      </p>

      <div className="space-y-3 rounded-sm border border-border bg-bg/70 p-3.5">
        <div className="space-y-1.5">
          <label
            htmlFor={linkInputId}
            className="block font-mono text-xs uppercase tracking-wider text-muted"
          >
            Paste a Google Drive or YouTube link
          </label>
          <input
            id={linkInputId}
            type="text"
            disabled={disabled}
            value={linkInput}
            onChange={(event) => {
              setLinkInput(event.target.value);
              setLinkError(null);
            }}
            aria-invalid={linkError ? true : undefined}
            className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text focus:border-gold focus:outline-none disabled:opacity-60"
          />
          {linkError && <p className="text-xs text-accent">{linkError}</p>}
          {!linkError && liveParsed?.kind === "youtube" && (
            <p className="font-mono text-[11px] text-gold">
              Detected: YouTube video
            </p>
          )}
        </div>

        {liveParsed?.kind === "drive" && (
          <div className="flex flex-wrap items-center gap-4 rounded-sm border border-border/70 bg-surface/50 px-3 py-2 text-xs">
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              This file is a:
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-text">
              <input
                type="radio"
                name={radioGroupName}
                value="image"
                disabled={disabled}
                checked={driveKind === "image"}
                onChange={() => setDriveKind("image")}
                className="accent-gold"
              />
              <span>Screenshot / image</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-text">
              <input
                type="radio"
                name={radioGroupName}
                value="video"
                disabled={disabled}
                checked={driveKind === "video"}
                onChange={() => setDriveKind("video")}
                className="accent-gold"
              />
              <span>Video</span>
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor={descInputId}
            className="block font-mono text-xs uppercase tracking-wider text-muted"
          >
            Description <span className="text-accent">*</span>
          </label>
          <input
            id={descInputId}
            type="text"
            disabled={disabled}
            value={descriptionInput}
            onChange={(event) => {
              setDescriptionInput(event.target.value);
              setDescError(null);
            }}
            aria-invalid={descError ? true : undefined}
            className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text focus:border-gold focus:outline-none disabled:opacity-60"
          />
          <p className="text-xs text-muted">
            Describe what the screenshot or video shows, for screen readers.
          </p>
          {descError && <p className="text-xs text-accent">{descError}</p>}
        </div>

        <div>
          <button
            type="button"
            disabled={disabled}
            onClick={handleAdd}
            className="cursor-pointer rounded-sm border border-gold/60 bg-gold/15 px-3.5 py-1.5 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold hover:bg-gold/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>

      {listError && <p className="text-xs text-accent">{listError}</p>}

      {items.length === 0 ? (
        <p className="rounded-sm border border-dashed border-border px-3 py-2 text-xs text-muted">
          No media items yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item, idx) => {
            const itemPrefix = `${fieldPrefix}.${idx}`;
            const altLabel =
              item.type === "image"
                ? item.alt
                : item.type === "video"
                  ? item.title
                  : item.caption;

            return (
              <li
                key={`${itemPrefix}-${idx}`}
                className="space-y-3 rounded-sm border border-border bg-bg/60 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                      #{idx + 1}
                    </span>
                    <span className="rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-gold">
                      {getTypeBadgeLabel(item)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={disabled || idx === 0}
                      aria-label={`Move media item ${idx + 1} up`}
                      onClick={() => onChange(moveItem(items, idx, idx - 1))}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      disabled={disabled || idx === items.length - 1}
                      aria-label={`Move media item ${idx + 1} down`}
                      onClick={() => onChange(moveItem(items, idx, idx + 1))}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Remove media item ${idx + 1}`}
                      onClick={() => onChange(removeItem(items, idx))}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-accent hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <MediaThumbnail
                    item={item}
                    altLabel={altLabel || `Media ${idx + 1}`}
                  />

                  <div className="min-w-0 flex-1 space-y-3">
                    {item.type === "image" && (
                      <>
                        {item.provider === "drive" && item.id ? (
                          <p className="truncate font-mono text-[11px] text-muted">
                            Drive ID: <span className="text-text">{item.id}</span>
                          </p>
                        ) : (
                          <TextField
                            label="Image URL (legacy)"
                            fieldPath={`${itemPrefix}.src`}
                            type="url"
                            required
                            disabled={disabled}
                            value={item.src ?? ""}
                            error={errorsByPath[`${itemPrefix}.src`]}
                            onChange={(value) => {
                              const next = [...items];
                              next[idx] = { ...item, src: value };
                              onChange(next);
                            }}
                          />
                        )}

                        <TextField
                          label="Description (alt text)"
                          fieldPath={`${itemPrefix}.alt`}
                          required
                          disabled={disabled}
                          value={item.alt}
                          error={errorsByPath[`${itemPrefix}.alt`]}
                          onChange={(value) => {
                            const next = [...items];
                            next[idx] = { ...item, alt: value };
                            onChange(next);
                          }}
                        />

                        <TextField
                          label="Caption (optional)"
                          fieldPath={`${itemPrefix}.caption`}
                          maxLength={120}
                          disabled={disabled}
                          value={item.caption ?? ""}
                          error={errorsByPath[`${itemPrefix}.caption`]}
                          onChange={(value) => {
                            const next = [...items];
                            next[idx] = { ...item, caption: value };
                            onChange(next);
                          }}
                        />
                      </>
                    )}

                    {item.type === "video" && (
                      <>
                        <p className="truncate font-mono text-[11px] text-muted">
                          {item.provider === "youtube"
                            ? "YouTube ID: "
                            : "Drive ID: "}
                          <span className="text-text">{item.id}</span>
                        </p>

                        <TextField
                          label="Description (title)"
                          fieldPath={`${itemPrefix}.title`}
                          required
                          disabled={disabled}
                          value={item.title}
                          error={errorsByPath[`${itemPrefix}.title`]}
                          onChange={(value) => {
                            const next = [...items];
                            next[idx] = { ...item, title: value };
                            onChange(next);
                          }}
                        />

                        <TextField
                          label="Caption (optional)"
                          fieldPath={`${itemPrefix}.caption`}
                          maxLength={120}
                          disabled={disabled}
                          value={item.caption ?? ""}
                          error={errorsByPath[`${itemPrefix}.caption`]}
                          onChange={(value) => {
                            const next = [...items];
                            next[idx] = { ...item, caption: value };
                            onChange(next);
                          }}
                        />
                      </>
                    )}

                    {item.type === "placeholder" && (
                      <TextField
                        label="Placeholder caption"
                        fieldPath={`${itemPrefix}.caption`}
                        required
                        disabled={disabled}
                        value={item.caption}
                        error={errorsByPath[`${itemPrefix}.caption`]}
                        onChange={(value) => {
                          const next = [...items];
                          next[idx] = { type: "placeholder", caption: value };
                          onChange(next);
                        }}
                      />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
