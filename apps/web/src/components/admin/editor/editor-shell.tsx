"use client";

import type { ContentKey } from "@portfolio/shared";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import type { ApiErrorKind } from "@/lib/api-client";
import { useAdmin } from "../admin-provider";
import { ValidationErrorSummary } from "./fields";
import { HistoryPanel } from "./history-panel";
import type { useContentDocument } from "./use-content-document";

interface EditorShellProps<T> {
  title: string;
  contentKey: ContentKey;
  doc: ReturnType<typeof useContentDocument<T>>;
  discardConfirmOpen: boolean;
  onRequestBack: () => void;
  onRequestClose: () => void;
  onKeepEditing: () => void;
  onConfirmDiscardAndLeave: () => void;
  onSelectIssue?: (path: string) => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
  children: ReactNode;
}

function getReauthErrorMessage(kind: ApiErrorKind | null): string | null {
  switch (kind) {
    case null:
      return null;
    case "unauthorized":
      return "Incorrect password.";
    case "rate_limited":
      return "Too many failed attempts. Try again in a few minutes.";
    case "not_configured":
      return "Admin sign-in is not set up on the server.";
    case "network":
      return "Can't reach the server right now.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function EditorShell<T>({
  title,
  contentKey,
  doc,
  discardConfirmOpen,
  onRequestBack,
  onRequestClose,
  onKeepEditing,
  onConfirmDiscardAndLeave,
  onSelectIssue,
  closeButtonRef,
  titleId,
  children,
}: EditorShellProps<T>) {
  const { slowHint, isSubmitting, signInError } = useAdmin();
  const [showHistory, setShowHistory] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [showReauthPassword, setShowReauthPassword] = useState(false);
  const reauthInputId = useId();

  // Warn before closing/reloading browser tab only when there are unsaved changes.
  useEffect(() => {
    if (!doc.dirty) {
      return undefined;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [doc.dirty]);

  const statusChipStyles =
    doc.statusChip === "Saved"
      ? "border-border bg-bg text-muted"
      : doc.statusChip === "Unsaved changes"
        ? "border-gold/50 bg-gold/10 text-gold"
        : doc.statusChip === "Saving..."
          ? "border-gold/50 bg-gold/10 text-text"
          : "border-accent/60 bg-accent/15 text-accent";

  async function handleReauthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = reauthPassword;
    setReauthPassword("");
    await doc.reauthenticateAndRetrySave(candidate);
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onRequestBack}
            className="cursor-pointer rounded-sm border border-border bg-bg px-2.5 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text"
          >
            Back
          </button>

          <div className="min-w-0">
            <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-gold">
              Editing{doc.version !== null ? ` · v${doc.version}` : ""}
            </span>
            <h2
              id={titleId}
              className="truncate font-heading text-xl font-bold uppercase tracking-wide text-text sm:text-2xl"
            >
              {title}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-sm border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider ${statusChipStyles}`}
          >
            {doc.statusChip}
          </span>

          <button
            type="button"
            disabled={doc.loading || doc.version === null}
            onClick={() => setShowHistory((prev) => !prev)}
            aria-pressed={showHistory}
            className="cursor-pointer rounded-sm border border-border bg-bg px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
          >
            History
          </button>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onRequestClose}
            aria-label="Close admin panel"
            className="cursor-pointer rounded-sm border border-border bg-bg px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text"
          >
            Close
          </button>
        </div>
      </div>

      {discardConfirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Discard unsaved changes?"
          className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-accent/50 bg-accent/15 px-4 py-3 text-xs sm:px-6"
        >
          <span className="font-medium text-text">
            Discard unsaved changes?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onKeepEditing}
              className="cursor-pointer rounded-sm border border-border bg-surface px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-text hover:border-gold/60"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={onConfirmDiscardAndLeave}
              className="cursor-pointer rounded-sm border border-accent bg-accent/25 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-text hover:bg-accent/35"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      <div className="modal-scrollbar flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
        {doc.loading && (
          <div className="space-y-2 rounded-sm border border-border bg-bg/70 p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-text">
              Loading {title.toLowerCase()}...
            </p>
            {slowHint && (
              <p className="text-xs text-muted">
                The server may be waking up. This can take up to a minute.
              </p>
            )}
          </div>
        )}

        {!doc.loading && doc.loadError !== null && (
          <div className="space-y-3 rounded-sm border border-accent/50 bg-accent/10 p-4 text-sm">
            {doc.loadError === "unauthorized" ? (
              <p className="text-text">
                Your session expired. Sign in again to edit.
              </p>
            ) : doc.loadError === "not_found" ? (
              <p className="text-text">
                This content key has not been seeded in the database yet.
              </p>
            ) : (
              <p className="text-text">Can&apos;t reach the server right now.</p>
            )}
            <button
              type="button"
              onClick={() => void doc.load()}
              className="cursor-pointer rounded-sm border border-gold/50 bg-surface px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-gold hover:border-gold"
            >
              Retry
            </button>
          </div>
        )}

        {!doc.loading && doc.loadError === null && showHistory && (
          <HistoryPanel
            contentKey={contentKey}
            currentVersion={doc.version}
            dirty={doc.dirty}
            onRestored={doc.reloadAfterRestore}
            onClose={() => setShowHistory(false)}
            onUnauthorized={() => {
              setShowHistory(false);
              doc.markSessionExpired();
            }}
          />
        )}

        {!doc.loading && doc.loadError === null && !showHistory && (
          <>
            {doc.hasTodoWarning && (
              <p className="rounded-sm border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-xs text-gold">
                Note: One or more fields start with TODO:. Those placeholders are
                hidden on the public production site.
              </p>
            )}

            {doc.savedMessage && (
              <p
                role="status"
                className="rounded-sm border border-gold/50 bg-gold/10 px-3.5 py-2.5 text-xs text-gold"
              >
                {doc.savedMessage}
              </p>
            )}

            {doc.saveErrorMessage && (
              <p
                role="alert"
                className="rounded-sm border border-accent/60 bg-accent/10 px-3.5 py-2.5 text-xs text-text"
              >
                {doc.saveErrorMessage}
              </p>
            )}

            {doc.conflictVersion !== null && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-gold/60 bg-gold/10 px-3.5 py-3 text-xs"
              >
                <span className="text-text">
                  This content changed somewhere else (another tab or device,
                  version {doc.conflictVersion}). Reload the latest version?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={doc.dismissConflict}
                    className="cursor-pointer rounded-sm border border-border bg-surface px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-text"
                  >
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={() => void doc.reloadLatest()}
                    className="cursor-pointer rounded-sm border border-gold bg-gold/20 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-gold"
                  >
                    Reload latest
                  </button>
                </div>
              </div>
            )}

            {doc.sessionExpiredForSave && (
              <form
                onSubmit={handleReauthSubmit}
                className="space-y-3 rounded-sm border border-gold/60 bg-gold/10 p-3.5 text-xs"
              >
                <p className="font-medium text-gold">
                  Your session expired. Sign in again to save.
                </p>
                <div className="flex flex-wrap items-stretch gap-2">
                  <label htmlFor={reauthInputId} className="sr-only">
                    Owner password
                  </label>
                  <input
                    id={reauthInputId}
                    type={showReauthPassword ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    maxLength={200}
                    required
                    disabled={isSubmitting || doc.saving}
                    value={reauthPassword}
                    onChange={(event) => setReauthPassword(event.target.value)}
                    placeholder="Enter owner password"
                    className="min-w-0 flex-1 rounded-sm border border-border bg-bg px-3 py-1.5 text-sm text-text focus:border-gold focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowReauthPassword((prev) => !prev)}
                    aria-label={
                      showReauthPassword ? "Hide password" : "Show password"
                    }
                    className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-muted hover:text-text"
                  >
                    {showReauthPassword ? "Hide" : "Show"}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || doc.saving}
                    className="cursor-pointer rounded-sm border border-accent bg-accent/20 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-text disabled:opacity-60"
                  >
                    {isSubmitting ? "Signing in..." : "Sign in and save"}
                  </button>
                </div>
                {signInError && (
                  <p aria-live="polite" className="text-xs text-accent">
                    {getReauthErrorMessage(signInError)}
                  </p>
                )}
              </form>
            )}

            <ValidationErrorSummary
              issues={doc.issues}
              onSelectIssue={onSelectIssue}
            />

            {children}
          </>
        )}
      </div>

      {!doc.loading && doc.loadError === null && !showHistory && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-4 py-3 sm:px-6">
          <div className="text-xs text-muted">
            {doc.saving && slowHint && (
              <span>
                The server may be waking up. This can take up to a minute.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!doc.dirty || doc.saving}
              onClick={doc.discardChanges}
              className="cursor-pointer rounded-sm border border-border bg-bg px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:text-text disabled:cursor-not-allowed disabled:opacity-45"
            >
              Discard changes
            </button>
            <button
              type="button"
              disabled={!doc.dirty || doc.saving}
              onClick={() => void doc.save()}
              className="cursor-pointer rounded-sm border border-accent bg-accent/20 px-4 py-2 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:bg-accent/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {doc.saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
