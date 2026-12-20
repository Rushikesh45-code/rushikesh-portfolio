"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { listFeedback, type ApiErrorKind } from "@/lib/api-client";
import { useAdmin } from "./admin-provider";
import { CertificatesEditor } from "./editor/certificates-editor";
import { EducationEditor } from "./editor/education-editor";
import { ProjectsEditor } from "./editor/projects-editor";
import { SiteEditor } from "./editor/site-editor";
import { TechnologiesEditor } from "./editor/technologies-editor";
import { FeedbackInbox } from "./feedback-inbox";
import { GithubSyncSection } from "./github-sync-section";

type AdminView =
  | "menu"
  | "site"
  | "projects"
  | "certificates"
  | "technologies"
  | "education"
  | "feedback";
type PendingLeaveAction = "back" | "close" | null;

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const SECTION_ROWS: ReadonlyArray<{
  label: string;
  view: Exclude<AdminView, "menu" | "feedback">;
}> = [
  { label: "Projects", view: "projects" },
  { label: "Certificates", view: "certificates" },
  { label: "Skills", view: "technologies" },
  { label: "Journey", view: "education" },
  { label: "Site text", view: "site" },
];

const emptySubscribe = () => () => {};
const getClientMounted = () => true;
const getServerMounted = () => false;

function getSignInErrorMessage(kind: ApiErrorKind | null): string | null {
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

function LockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className="h-3.5 w-3.5 shrink-0 text-muted"
    >
      <rect
        x="3"
        y="7"
        width="10"
        height="7"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5 7V5a3 3 0 0 1 6 0v2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AdminPanel() {
  const {
    status,
    isOpen,
    slowHint,
    isSubmitting,
    signInError,
    sessionExpiredNote,
    signOutFailedNote,
    close,
    expireSession,
    getReturnFocusTarget,
    signIn,
    signOut,
    retry,
  } = useAdmin();

  const isMounted = useSyncExternalStore(
    emptySubscribe,
    getClientMounted,
    getServerMounted,
  );
  const prefersReducedMotion = useReducedMotion();
  const titleId = useId();
  const passwordInputId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [activeView, setActiveView] = useState<AdminView>("menu");
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<PendingLeaveAction>(null);
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState<number | null>(
    null,
  );

  const isSubView = status === "owner" && activeView !== "menu";
  const isEditing =
    status === "owner" &&
    activeView !== "menu" &&
    activeView !== "feedback";

  const requestLeave = useCallback(
    (action: "back" | "close") => {
      if (isEditing && editorDirty) {
        setPendingLeave(action);
        return;
      }
      setPendingLeave(null);
      setEditorDirty(false);
      if (action === "back") {
        setActiveView("menu");
      } else {
        setActiveView("menu");
        close();
      }
    },
    [close, editorDirty, isEditing],
  );

  const confirmDiscardAndLeave = useCallback(() => {
    const action = pendingLeave;
    setPendingLeave(null);
    setEditorDirty(false);
    setActiveView("menu");
    if (action === "close") {
      close();
    }
  }, [close, pendingLeave]);

  // Reset editor view when signed out.
  useEffect(() => {
    if (status !== "owner") {
      setActiveView("menu");
      setEditorDirty(false);
      setPendingLeave(null);
      setUnreadFeedbackCount(null);
    }
  }, [status]);

  // Fetch unread feedback count only when signed-in owner opens the menu view.
  useEffect(() => {
    if (status !== "owner" || !isOpen || activeView !== "menu") {
      return undefined;
    }

    let cancelled = false;
    void (async () => {
      const result = await listFeedback({ limit: 1 });
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        if (result.kind === "unauthorized") {
          expireSession();
        }
        return;
      }
      setUnreadFeedbackCount(result.data.unreadCount);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeView, expireSession, isOpen, status]);

  // Lock page scroll without layout shift while modal is open.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, [isOpen]);

  // Focus dialog on open and return focus to the Admin trigger button on close.
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      const frameId = window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      setPassword("");
      setShowPassword(false);
      setActiveView("menu");
      setEditorDirty(false);
      setPendingLeave(null);
      getReturnFocusTarget()?.focus();
    }

    return undefined;
  }, [getReturnFocusTarget, isOpen]);

  // Handle Escape and trap Tab / Shift+Tab inside the dialog.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (pendingLeave !== null) {
          setPendingLeave(null);
          return;
        }
        requestLeave("close");
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const dialogEl = dialogRef.current;
      if (!dialogEl) {
        return;
      }

      const focusable = Array.from(
        dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

      if (focusable.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }

      const activeEl = document.activeElement;
      if (event.shiftKey) {
        if (activeEl === first || !dialogEl.contains(activeEl)) {
          event.preventDefault();
          last.focus();
        }
      } else if (activeEl === last || !dialogEl.contains(activeEl)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, pendingLeave, requestLeave]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = password;
    setPassword("");
    await signIn(candidate);
  }

  if (!isMounted) {
    return null;
  }

  const errorMessage = getSignInErrorMessage(signInError);
  const dialogSizeClasses = isSubView
    ? "h-dvh max-h-dvh w-screen rounded-none md:h-[90svh] md:max-h-[90svh] md:w-[94vw] md:max-w-[960px] md:rounded-md"
    : "max-h-[85svh] w-full max-w-lg rounded-md";

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="admin-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.2 }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              requestLeave("close");
            }
          }}
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs ${
            isSubView ? "p-0 md:p-4" : "p-4"
          }`}
        >
          <motion.div
            ref={dialogRef}
            key="admin-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.98 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 8, scale: 0.98 }
            }
            transition={{
              duration: prefersReducedMotion ? 0.12 : 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={`relative flex flex-col overflow-hidden border border-border border-t-2 border-t-accent bg-surface text-text shadow-2xl ${dialogSizeClasses}`}
          >
            {isEditing && activeView === "site" && (
              <SiteEditor
                discardConfirmOpen={pendingLeave !== null}
                onDirtyChange={setEditorDirty}
                onRequestBack={() => requestLeave("back")}
                onRequestClose={() => requestLeave("close")}
                onKeepEditing={() => setPendingLeave(null)}
                onConfirmDiscardAndLeave={confirmDiscardAndLeave}
                closeButtonRef={closeButtonRef}
                titleId={titleId}
              />
            )}

            {isEditing && activeView === "projects" && (
              <ProjectsEditor
                discardConfirmOpen={pendingLeave !== null}
                onDirtyChange={setEditorDirty}
                onRequestBack={() => requestLeave("back")}
                onRequestClose={() => requestLeave("close")}
                onKeepEditing={() => setPendingLeave(null)}
                onConfirmDiscardAndLeave={confirmDiscardAndLeave}
                closeButtonRef={closeButtonRef}
                titleId={titleId}
              />
            )}

            {isEditing && activeView === "certificates" && (
              <CertificatesEditor
                discardConfirmOpen={pendingLeave !== null}
                onDirtyChange={setEditorDirty}
                onRequestBack={() => requestLeave("back")}
                onRequestClose={() => requestLeave("close")}
                onKeepEditing={() => setPendingLeave(null)}
                onConfirmDiscardAndLeave={confirmDiscardAndLeave}
                closeButtonRef={closeButtonRef}
                titleId={titleId}
              />
            )}

            {isEditing && activeView === "technologies" && (
              <TechnologiesEditor
                discardConfirmOpen={pendingLeave !== null}
                onDirtyChange={setEditorDirty}
                onRequestBack={() => requestLeave("back")}
                onRequestClose={() => requestLeave("close")}
                onKeepEditing={() => setPendingLeave(null)}
                onConfirmDiscardAndLeave={confirmDiscardAndLeave}
                closeButtonRef={closeButtonRef}
                titleId={titleId}
              />
            )}

            {isEditing && activeView === "education" && (
              <EducationEditor
                discardConfirmOpen={pendingLeave !== null}
                onDirtyChange={setEditorDirty}
                onRequestBack={() => requestLeave("back")}
                onRequestClose={() => requestLeave("close")}
                onKeepEditing={() => setPendingLeave(null)}
                onConfirmDiscardAndLeave={confirmDiscardAndLeave}
                closeButtonRef={closeButtonRef}
                titleId={titleId}
              />
            )}

            {isSubView && activeView === "feedback" && (
              <FeedbackInbox
                onRequestBack={() => requestLeave("back")}
                onRequestClose={() => requestLeave("close")}
                onUnreadCountChange={setUnreadFeedbackCount}
                closeButtonRef={closeButtonRef}
                titleId={titleId}
              />
            )}

            {!isSubView && (
              <>
                <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
                  <div className="space-y-0.5">
                    <span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-gold">
                      Site control
                    </span>
                    <h2
                      id={titleId}
                      className="font-heading text-2xl font-bold uppercase tracking-wide text-text sm:text-3xl"
                    >
                      Admin
                    </h2>
                  </div>

                  <button
                    ref={closeButtonRef}
                    type="button"
                    onClick={() => requestLeave("close")}
                    aria-label="Close admin panel"
                    className="shrink-0 cursor-pointer rounded-sm border border-border bg-bg px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text"
                  >
                    Close
                  </button>
                </div>

                <div className="modal-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                  {status === "checking" && (
                    <div className="space-y-2 rounded-sm border border-border bg-bg/70 p-4">
                      <p className="font-mono text-xs uppercase tracking-wider text-text">
                        Checking session...
                      </p>
                      {slowHint && (
                        <p className="text-xs leading-relaxed text-muted">
                          The server may be waking up. This can take up to a
                          minute.
                        </p>
                      )}
                    </div>
                  )}

                  {status === "error" && (
                    <div className="space-y-4 rounded-sm border border-border bg-bg/70 p-4">
                      <p className="text-sm text-text">
                        Can&apos;t reach the server right now.
                      </p>
                      <button
                        type="button"
                        onClick={() => void retry()}
                        className="cursor-pointer rounded-sm border border-gold/50 bg-surface px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold hover:text-text"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {(status === "visitor" || status === "idle") && (
                    <>
                      <div className="space-y-2">
                        <p className="text-sm leading-relaxed text-muted">
                          You are viewing the read-only panel. Only the site
                          owner can edit.
                        </p>
                        {sessionExpiredNote && (
                          <p
                            role="status"
                            className="rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gold"
                          >
                            Your session expired. Sign in again.
                          </p>
                        )}
                        {signOutFailedNote && (
                          <p
                            role="status"
                            className="rounded-sm border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-text"
                          >
                            Sign-out request failed; close this tab to be safe.
                          </p>
                        )}
                      </div>

                      <ul
                        aria-label="Admin sections"
                        className="divide-y divide-border rounded-sm border border-border bg-bg/60"
                      >
                        {SECTION_ROWS.map((section) => (
                          <li key={section.label}>
                            <button
                              type="button"
                              disabled
                              className="flex w-full cursor-not-allowed items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm text-muted/85 opacity-75"
                            >
                              <span>{section.label}</span>
                              <LockIcon />
                            </button>
                          </li>
                        ))}
                        <li>
                          <button
                            type="button"
                            disabled
                            className="flex w-full cursor-not-allowed items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm text-muted/85 opacity-75"
                          >
                            <span>Feedback</span>
                            <LockIcon />
                          </button>
                        </li>
                        <li>
                          <button
                            type="button"
                            disabled
                            className="flex w-full cursor-not-allowed items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm text-muted/85 opacity-75"
                          >
                            <span>GitHub sync</span>
                            <LockIcon />
                          </button>
                        </li>
                      </ul>

                      <form
                        onSubmit={handleSubmit}
                        className="space-y-3 border-t border-border pt-4"
                      >
                        <h3 className="font-mono text-xs uppercase tracking-widest text-gold">
                          Owner sign in
                        </h3>

                        <div className="space-y-1.5">
                          <label
                            htmlFor={passwordInputId}
                            className="block font-mono text-xs uppercase tracking-wider text-muted"
                          >
                            Password
                          </label>
                          <div className="flex items-stretch gap-2">
                            <input
                              id={passwordInputId}
                              type={showPassword ? "text" : "password"}
                              name="password"
                              autoComplete="current-password"
                              maxLength={200}
                              required
                              disabled={isSubmitting}
                              value={password}
                              onChange={(event) =>
                                setPassword(event.target.value)
                              }
                              className="min-w-0 flex-1 rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:border-gold focus:outline-none disabled:opacity-60"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={
                                showPassword ? "Hide password" : "Show password"
                              }
                              aria-pressed={showPassword}
                              disabled={isSubmitting}
                              className="shrink-0 cursor-pointer rounded-sm border border-border bg-bg px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-muted transition-colors hover:border-gold/60 hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {showPassword ? "Hide" : "Show"}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="cursor-pointer rounded-sm border border-accent/60 bg-accent/15 px-4 py-2 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:border-accent hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isSubmitting ? "Signing in..." : "Sign in"}
                          </button>

                          {isSubmitting && slowHint && (
                            <span className="text-xs text-muted">
                              The server may be waking up. This can take up to a
                              minute.
                            </span>
                          )}
                        </div>

                        <div
                          aria-live="polite"
                          className="min-h-5 text-xs text-accent"
                        >
                          {errorMessage}
                        </div>
                      </form>
                    </>
                  )}

                  {status === "owner" && (
                    <>
                      <p className="rounded-sm border border-gold/40 bg-gold/10 px-3.5 py-2.5 font-mono text-xs uppercase tracking-wider text-gold">
                        Signed in as owner.
                      </p>

                      <ul
                        aria-label="Admin sections"
                        className="divide-y divide-border rounded-sm border border-border bg-bg/60"
                      >
                        {SECTION_ROWS.map((section) => (
                          <li key={section.label}>
                            <button
                              type="button"
                              onClick={() => setActiveView(section.view)}
                              className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm text-text transition-colors hover:bg-surface hover:text-gold"
                            >
                              <span>{section.label}</span>
                              <span className="font-mono text-[11px] uppercase tracking-wider text-gold">
                                Edit &rarr;
                              </span>
                            </button>
                          </li>
                        ))}
                        <li>
                          <button
                            type="button"
                            onClick={() => setActiveView("feedback")}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm text-text transition-colors hover:bg-surface hover:text-gold"
                          >
                            <span className="flex items-center gap-2">
                              <span>Feedback</span>
                              {unreadFeedbackCount !== null &&
                                unreadFeedbackCount > 0 && (
                                  <span className="rounded-sm border border-gold/50 bg-gold/15 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-gold">
                                    {unreadFeedbackCount} unread
                                  </span>
                                )}
                            </span>
                            <span className="font-mono text-[11px] uppercase tracking-wider text-gold">
                              Open &rarr;
                            </span>
                          </button>
                        </li>
                      </ul>

                      <GithubSyncSection />

                      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => void signOut()}
                          className="cursor-pointer rounded-sm border border-border bg-bg px-4 py-2 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:border-gold/60 hover:text-gold disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSubmitting ? "Signing out..." : "Sign out"}
                        </button>

                        {isSubmitting && slowHint && (
                          <span className="text-xs text-muted">
                            The server may be waking up. This can take up to a
                            minute.
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
