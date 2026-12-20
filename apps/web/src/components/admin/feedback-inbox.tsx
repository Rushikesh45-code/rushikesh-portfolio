"use client";

import type { RefObject } from "react";
import { useCallback, useEffect, useState } from "react";
import type { FeedbackItem } from "@portfolio/shared";
import {
  deleteFeedback,
  listFeedback,
  setFeedbackRead,
} from "@/lib/api-client";
import { getFeedbackNotifyLabel } from "@/lib/feedback-utils";
import { useAdmin } from "./admin-provider";

interface FeedbackInboxProps {
  onRequestBack: () => void;
  onRequestClose: () => void;
  onUnreadCountChange: (count: number) => void;
  closeButtonRef: RefObject<HTMLButtonElement | null>;
  titleId: string;
}

function formatFeedbackDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getNotifyChipClasses(notify: FeedbackItem["notify"]): string {
  switch (notify) {
    case "sent":
      return "border-gold/40 bg-gold/10 text-gold";
    case "failed":
      return "border-accent/40 bg-accent/10 text-accent";
    case "capped":
      return "border-gold/30 bg-bg text-muted";
    case "skipped":
      return "border-border bg-bg text-muted";
  }
}

function getInboxErrorMessage(kind: string): string {
  switch (kind) {
    case "network":
      return "Can't reach the server right now.";
    case "timeout":
      return "Request timed out. Please try again.";
    case "rate_limited":
      return "Too many requests. Please wait a moment.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function FeedbackInbox({
  onRequestBack,
  onRequestClose,
  onUnreadCountChange,
  closeButtonRef,
  titleId,
}: FeedbackInboxProps) {
  const { csrfToken, slowHint, expireSession, trackSlowRequest } = useAdmin();

  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setActionError(null);

    const result = await trackSlowRequest(() => listFeedback({ limit: 20 }));

    if (!result.ok) {
      setIsLoading(false);
      if (result.kind === "unauthorized") {
        expireSession();
        return;
      }
      setLoadError(getInboxErrorMessage(result.kind));
      return;
    }

    setItems(result.data.items);
    setUnreadCount(result.data.unreadCount);
    setNextCursor(result.data.nextCursor);
    onUnreadCountChange(result.data.unreadCount);
    setIsLoading(false);
  }, [expireSession, onUnreadCountChange, trackSlowRequest]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  async function handleLoadMore() {
    if (!nextCursor || isLoadingMore) {
      return;
    }
    setIsLoadingMore(true);
    setActionError(null);

    const result = await trackSlowRequest(() =>
      listFeedback({ limit: 20, cursor: nextCursor }),
    );
    setIsLoadingMore(false);

    if (!result.ok) {
      if (result.kind === "unauthorized") {
        expireSession();
        return;
      }
      setActionError(getInboxErrorMessage(result.kind));
      return;
    }

    setItems((prev) => {
      const seen = new Set(prev.map((entry) => entry.id));
      const appended = result.data.items.filter((entry) => !seen.has(entry.id));
      return [...prev, ...appended];
    });
    setUnreadCount(result.data.unreadCount);
    setNextCursor(result.data.nextCursor);
    onUnreadCountChange(result.data.unreadCount);
  }

  async function handleToggleRead(item: FeedbackItem) {
    if (!csrfToken || busyId) {
      return;
    }
    const nextRead = !item.readAt;
    setBusyId(item.id);
    setActionError(null);

    const result = await trackSlowRequest(() =>
      setFeedbackRead(item.id, nextRead, csrfToken),
    );
    setBusyId(null);

    if (!result.ok) {
      if (result.kind === "unauthorized") {
        expireSession();
        return;
      }
      setActionError(getInboxErrorMessage(result.kind));
      return;
    }

    const updated = result.data;
    setItems((prev) =>
      prev.map((entry) => (entry.id === updated.id ? updated : entry)),
    );
    const delta = nextRead ? (item.readAt ? 0 : -1) : item.readAt ? 1 : 0;
    setUnreadCount((prev) => {
      const nextCount = Math.max(0, prev + delta);
      onUnreadCountChange(nextCount);
      return nextCount;
    });
  }

  async function handleDelete(item: FeedbackItem) {
    if (!csrfToken || busyId) {
      return;
    }
    setBusyId(item.id);
    setActionError(null);

    const result = await trackSlowRequest(() =>
      deleteFeedback(item.id, csrfToken),
    );
    setBusyId(null);

    if (!result.ok) {
      if (result.kind === "unauthorized") {
        expireSession();
        return;
      }
      setActionError(getInboxErrorMessage(result.kind));
      return;
    }

    setConfirmDeleteId(null);
    setItems((prev) => prev.filter((entry) => entry.id !== item.id));
    if (!item.readAt) {
      setUnreadCount((prev) => {
        const nextCount = Math.max(0, prev - 1);
        onUnreadCountChange(nextCount);
        return nextCount;
      });
    }
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onRequestBack}
            className="shrink-0 cursor-pointer rounded-sm border border-border bg-bg px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text"
          >
            &larr; Back
          </button>

          <div className="min-w-0">
            <span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-gold">
              Owner inbox
            </span>
            <div className="flex items-center gap-2">
              <h2
                id={titleId}
                className="truncate font-heading text-xl font-bold uppercase tracking-wide text-text sm:text-2xl"
              >
                Feedback
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-sm border border-gold/50 bg-gold/15 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
                  {unreadCount} unread
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadInitial()}
            disabled={isLoading || busyId !== null}
            className="shrink-0 cursor-pointer rounded-sm border border-border bg-bg px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
          >
            Refresh
          </button>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onRequestClose}
            aria-label="Close admin panel"
            className="shrink-0 cursor-pointer rounded-sm border border-border bg-bg px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text"
          >
            Close
          </button>
        </div>
      </div>

      <div className="modal-scrollbar flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
        {actionError && (
          <div
            role="status"
            className="rounded-sm border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-xs text-text"
          >
            {actionError}
          </div>
        )}

        {isLoading ? (
          <div className="space-y-2 rounded-sm border border-border bg-bg/70 p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-text">
              Loading feedback...
            </p>
            {slowHint && (
              <p className="text-xs leading-relaxed text-muted">
                The server may be waking up. This can take up to a minute.
              </p>
            )}
          </div>
        ) : loadError ? (
          <div className="space-y-3 rounded-sm border border-border bg-bg/70 p-4">
            <p className="text-sm text-text">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadInitial()}
              className="cursor-pointer rounded-sm border border-gold/50 bg-surface px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold hover:text-text"
            >
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-sm border border-border bg-bg/60 p-6 text-center">
            <p className="text-sm text-muted">No feedback yet.</p>
          </div>
        ) : (
          <ul className="space-y-3" aria-label="Feedback messages">
            {items.map((item) => {
              const isUnread = !item.readAt;
              const isBusy = busyId === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              const notifyLabel = getFeedbackNotifyLabel(item.notify);

              return (
                <li
                  key={item.id}
                  className={`rounded-sm border p-4 transition-colors ${
                    isUnread
                      ? "border-gold/45 bg-bg/90"
                      : "border-border bg-bg/55"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {isUnread && (
                        <span
                          aria-label="Unread"
                          title="Unread"
                          className="inline-block h-2 w-2 rounded-full bg-gold"
                        />
                      )}
                      <time
                        dateTime={item.createdAt}
                        title={item.createdAt}
                        className="font-mono text-[11px] uppercase tracking-wider text-muted"
                      >
                        {formatFeedbackDate(item.createdAt)}
                      </time>
                      {item.name && (
                        <span className="font-medium text-text">
                          {item.name}
                        </span>
                      )}
                      {item.email && (
                        <a
                          href={`mailto:${item.email}`}
                          className="font-mono text-[11px] text-gold underline decoration-gold/40 underline-offset-2 hover:text-text"
                        >
                          {item.email}
                        </a>
                      )}
                    </div>

                    <span
                      className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${getNotifyChipClasses(
                        item.notify,
                      )}`}
                    >
                      {notifyLabel}
                    </span>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-text">
                    {item.message}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border/50 pt-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleRead(item)}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isUnread ? "Mark read" : "Mark unread"}
                    </button>

                    {isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(item)}
                          className="cursor-pointer rounded-sm border border-accent/70 bg-accent/20 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-text transition-colors hover:border-accent hover:bg-accent/30 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isBusy ? "Deleting..." : "Confirm delete"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="cursor-pointer rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-muted transition-colors hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-muted transition-colors hover:border-accent/60 hover:text-accent disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {nextCursor && !isLoading && !loadError && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void handleLoadMore()}
              className="cursor-pointer rounded-sm border border-border bg-bg px-4 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoadingMore ? "Loading..." : "Load more"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
