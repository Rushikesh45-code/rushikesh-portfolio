"use client";

import type { GithubStatus, GithubSyncResponse } from "@portfolio/shared";
import { useCallback, useEffect, useState } from "react";
import {
  getGithubStatus,
  syncGithub,
  type ApiErrorKind,
} from "@/lib/api-client";
import { useAdmin } from "./admin-provider";

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatLocalTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return DATE_TIME_FORMATTER.format(parsed);
}

function getGithubSyncErrorMessage(kind: ApiErrorKind): string {
  switch (kind) {
    case "not_configured":
      return "The GitHub token is not set on the server.";
    case "github_sync_failed":
      return "GitHub could not be reached or rejected the token. Try again later.";
    case "rate_limited":
      return "Too many sync requests. Try again in a few minutes.";
    case "bad_request":
      return "Could not sync. Refresh the page and sign in again.";
    case "network":
    case "timeout":
      return "Can't reach the server right now.";
    default:
      return "Could not sync GitHub activity. Try again later.";
  }
}

export function GithubSyncSection() {
  const { csrfToken, slowHint, expireSession, trackSlowRequest } = useAdmin();

  const [statusLoading, setStatusLoading] = useState(true);
  const [githubStatus, setGithubStatus] = useState<GithubStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<GithubSyncResponse | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);

    const res = await trackSlowRequest(() => getGithubStatus());
    if (!res.ok) {
      if (res.kind === "unauthorized") {
        expireSession();
        return;
      }
      setStatusError("Can't load GitHub status right now.");
      setStatusLoading(false);
      return;
    }

    setGithubStatus(res.data);
    setStatusLoading(false);
  }, [expireSession, trackSlowRequest]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleSyncNow() {
    if (syncing) return;
    if (!csrfToken) {
      expireSession();
      return;
    }

    setSyncing(true);
    setSyncResult(null);
    setSyncError(null);

    try {
      const res = await trackSlowRequest(() => syncGithub(csrfToken));
      if (!res.ok) {
        if (res.kind === "unauthorized") {
          expireSession();
          return;
        }
        setSyncError(getGithubSyncErrorMessage(res.kind));
        return;
      }

      setSyncResult(res.data);
      setGithubStatus((prev) =>
        prev
          ? {
              ...prev,
              syncedAt: res.data.syncedAt,
              lastErrorKind: undefined,
            }
          : prev,
      );
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-3 rounded-sm border border-border bg-bg/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs uppercase tracking-widest text-gold">
          GitHub sync
        </span>

        {!statusLoading && githubStatus && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="cursor-pointer rounded-sm border border-gold/50 bg-surface px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-gold transition-colors hover:border-gold hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncing ? "Syncing..." : "Sync now"}
          </button>
        )}
      </div>

      {statusLoading && (
        <div className="space-y-1">
          <p className="font-mono text-xs text-muted">
            Checking GitHub sync status...
          </p>
          {slowHint && (
            <p className="text-xs text-muted">
              The server may be waking up. This can take up to a minute.
            </p>
          )}
        </div>
      )}

      {!statusLoading && statusError && (
        <div className="space-y-2 text-xs">
          <p className="text-accent">{statusError}</p>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold"
          >
            Retry
          </button>
        </div>
      )}

      {!statusLoading && githubStatus && (
        <dl className="grid gap-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="font-mono text-muted">Token configured</dt>
            <dd className="font-mono text-text">
              {githubStatus.configured ? "yes" : "no"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-mono text-muted">Username</dt>
            <dd className="font-mono text-text">{githubStatus.username}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-mono text-muted">Last synced</dt>
            <dd className="font-mono text-text">
              {githubStatus.syncedAt
                ? formatLocalTimestamp(githubStatus.syncedAt)
                : "Never"}
            </dd>
          </div>
        </dl>
      )}

      {syncing && slowHint && (
        <p className="text-xs text-muted">
          The server may be waking up. This can take up to a minute.
        </p>
      )}

      {syncResult && (
        <p
          role="status"
          className="rounded-sm border border-gold/40 bg-gold/10 px-2.5 py-2 text-xs text-gold"
        >
          Synced {syncResult.pinnedCount} pinned{" "}
          {syncResult.pinnedCount === 1 ? "repository" : "repositories"} and{" "}
          {syncResult.totalContributions} contributions.
        </p>
      )}

      {syncError && (
        <p
          role="alert"
          className="rounded-sm border border-accent/50 bg-accent/10 px-2.5 py-2 text-xs text-accent"
        >
          {syncError}
        </p>
      )}
    </div>
  );
}
