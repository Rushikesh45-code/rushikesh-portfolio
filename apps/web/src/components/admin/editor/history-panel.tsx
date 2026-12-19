"use client";

import type { ContentKey, ContentRevisionList } from "@portfolio/shared";
import { useCallback, useEffect, useState } from "react";
import {
  listRevisions,
  restoreRevision,
  type ApiErrorKind,
} from "@/lib/api-client";
import { useAdmin } from "../admin-provider";

interface HistoryPanelProps {
  contentKey: ContentKey;
  currentVersion: number | null;
  dirty: boolean;
  onRestored: () => Promise<void>;
  onClose: () => void;
  onUnauthorized: () => void;
}

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return DATE_FORMATTER.format(parsed);
}

function getRestoreErrorMessage(kind: ApiErrorKind): string {
  switch (kind) {
    case "conflict":
      return "This content changed somewhere else. Reload the latest version before restoring.";
    case "not_found":
      return "That revision could not be found.";
    case "validation_failed":
      return "That revision no longer matches the current schema.";
    case "bad_request":
      return "Could not restore. Refresh the page and sign in again.";
    case "rate_limited":
      return "Too many saves. Try again in a few minutes.";
    case "network":
    case "timeout":
      return "Can't reach the server right now. Try again shortly.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function HistoryPanel({
  contentKey,
  currentVersion,
  dirty,
  onRestored,
  onClose,
  onUnauthorized,
}: HistoryPanelProps) {
  const { csrfToken, slowHint, trackSlowRequest } = useAdmin();
  const [loading, setLoading] = useState(true);
  const [revisions, setRevisions] = useState<ContentRevisionList>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmVersion, setConfirmVersion] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    const res = await trackSlowRequest(() => listRevisions(contentKey));
    if (!res.ok) {
      if (res.kind === "unauthorized") {
        onUnauthorized();
        setLoading(false);
        return;
      }
      setErrorMessage(getRestoreErrorMessage(res.kind));
      setLoading(false);
      return;
    }

    setRevisions(res.data);
    setLoading(false);
  }, [contentKey, onUnauthorized, trackSlowRequest]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleConfirmRestore(versionToRestore: number) {
    if (currentVersion === null || restoring) {
      return;
    }
    if (!csrfToken) {
      onUnauthorized();
      return;
    }

    setRestoring(true);
    setErrorMessage(null);

    try {
      const res = await trackSlowRequest(() =>
        restoreRevision(
          contentKey,
          versionToRestore,
          currentVersion,
          csrfToken,
        ),
      );

      if (!res.ok) {
        if (res.kind === "unauthorized") {
          onUnauthorized();
          return;
        }
        setErrorMessage(getRestoreErrorMessage(res.kind));
        setConfirmVersion(null);
        return;
      }

      setConfirmVersion(null);
      await onRestored();
      onClose();
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-4 rounded-sm border border-border bg-bg/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="space-y-0.5">
          <h3 className="font-mono text-xs uppercase tracking-widest text-gold">
            Revision history
          </h3>
          <p className="text-xs text-muted">Up to the last 20 saves are kept.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-muted hover:text-text"
        >
          Back to editor
        </button>
      </div>

      {dirty && (
        <p className="rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gold">
          Save or discard your unsaved changes before restoring a revision.
        </p>
      )}

      {errorMessage && (
        <div className="space-y-2 rounded-sm border border-accent/50 bg-accent/10 p-3 text-xs text-text">
          <p>{errorMessage}</p>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold"
          >
            Retry
          </button>
        </div>
      )}

      {loading && (
        <div className="space-y-1.5 py-2">
          <p className="font-mono text-xs uppercase tracking-wider text-text">
            Loading history...
          </p>
          {slowHint && (
            <p className="text-xs text-muted">
              The server may be waking up. This can take up to a minute.
            </p>
          )}
        </div>
      )}

      {!loading && !errorMessage && revisions.length === 0 && (
        <p className="py-2 text-xs text-muted">
          No previous revisions saved yet. Revisions are recorded starting from
          your next save.
        </p>
      )}

      {!loading && revisions.length > 0 && (
        <ul className="divide-y divide-border rounded-sm border border-border bg-surface/60">
          {revisions.map((rev) => {
            const isConfirming = confirmVersion === rev.version;
            return (
              <li key={rev.version} className="space-y-2 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="block font-mono text-xs font-medium text-text">
                      Version {rev.version}
                    </span>
                    <span className="block text-xs text-muted">
                      {formatTimestamp(rev.savedAt)}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={dirty || restoring || currentVersion === null}
                    onClick={() => setConfirmVersion(rev.version)}
                    className="cursor-pointer rounded-sm border border-border bg-bg px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-gold transition-colors hover:border-gold/60 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Restore
                  </button>
                </div>

                {isConfirming && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-xs">
                    <span className="text-text">
                      Restore version {rev.version}? It will be saved as a new
                      version; your current content stays in history.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => setConfirmVersion(null)}
                        className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-muted hover:text-text"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void handleConfirmRestore(rev.version)}
                        className="cursor-pointer rounded-sm border border-gold bg-gold/20 px-2.5 py-1 font-mono text-[11px] text-gold disabled:opacity-60"
                      >
                        {restoring ? "Restoring..." : "Confirm restore"}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
