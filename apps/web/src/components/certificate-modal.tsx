"use client";

import {
  isSafeExternalOrLocalHref,
  type Certificate,
} from "@portfolio/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

interface CertificateModalProps {
  certificate: Certificate | null;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "iframe",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const SAFE_DRIVE_ID_REGEX = /^[A-Za-z0-9_-]+$/;
const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp)$/i;

const emptySubscribe = () => () => {};
const getClientMounted = () => true;
const getServerMounted = () => false;

function extractDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname !== "drive.google.com") {
      return null;
    }

    const pathMatch = parsed.pathname.match(/^\/file\/d\/([^/]+)/);
    const id = pathMatch?.[1] ?? parsed.searchParams.get("id");
    if (!id || !SAFE_DRIVE_ID_REGEX.test(id)) {
      return null;
    }
    return id;
  } catch {
    return null;
  }
}

function isImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, "https://example.invalid");
    return IMAGE_EXT_REGEX.test(parsed.pathname);
  } catch {
    return false;
  }
}

function CertificatePreview({
  fileUrl,
  title,
}: {
  fileUrl: string;
  title: string;
}) {
  const [showDrivePreview, setShowDrivePreview] = useState(false);

  const driveId = extractDriveFileId(fileUrl);
  const imageMatch = !driveId && isImageUrl(fileUrl);

  return (
    <section className="space-y-3 border-t border-border pt-4">
      {driveId && (
        <div className="aspect-[16/10] w-full overflow-hidden rounded-md border border-border bg-bg">
          {showDrivePreview ? (
            <iframe
              src={`https://drive.google.com/file/d/${driveId}/preview`}
              title={`${title} certificate`}
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-popups"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center">
              <span className="font-mono text-[11px] uppercase tracking-widest text-muted">
                Certificate file
              </span>
              <button
                type="button"
                onClick={() => setShowDrivePreview(true)}
                className="inline-flex cursor-pointer items-center rounded-sm border border-border bg-surface px-4 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold/60 hover:text-text"
              >
                Show certificate
              </button>
            </div>
          )}
        </div>
      )}

      {imageMatch && (
        <div className="overflow-hidden rounded-md border border-border bg-bg">
          <Image
            src={fileUrl}
            alt={`${title} certificate`}
            width={1200}
            height={750}
            unoptimized
            className="h-auto w-full object-contain"
          />
        </div>
      )}

      <div>
        <a
          href={fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center rounded-sm border border-border bg-bg px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold/60 hover:text-text"
        >
          Open certificate
        </a>
      </div>
    </section>
  );
}

export function CertificateModal({
  certificate,
  onClose,
  returnFocusRef,
}: CertificateModalProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    getClientMounted,
    getServerMounted,
  );
  const prefersReducedMotion = useReducedMotion();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  // Lock page scroll without layout shift while modal is open.
  useEffect(() => {
    if (!certificate) {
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
  }, [certificate]);

  // Move focus into the dialog on open; return focus to the clicked card on close.
  useEffect(() => {
    if (certificate) {
      wasOpenRef.current = true;
      const frameId = window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      returnFocusRef.current?.focus();
    }

    return undefined;
  }, [certificate, returnFocusRef]);

  // Handle Escape and trap Tab / Shift+Tab inside the dialog.
  useEffect(() => {
    if (!certificate) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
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
  }, [certificate, onClose]);

  if (!isMounted) {
    return null;
  }

  const isProd = process.env.NODE_ENV === "production";
  const isUnconfirmed = certificate?.status === "unconfirmed";
  const metaParts = certificate
    ? [certificate.session, certificate.duration, certificate.issuedDate].filter(
        (part): part is string => Boolean(part),
      )
    : [];
  const hasResults = Boolean(
    certificate &&
      (certificate.grade ||
        certificate.score ||
        (certificate.breakdown && certificate.breakdown.length > 0)),
  );
  const noteText = certificate?.note ?? certificate?.description;
  const validFileUrl =
    certificate?.fileUrl && isSafeExternalOrLocalHref(certificate.fileUrl)
      ? certificate.fileUrl.trim()
      : null;

  return createPortal(
    <AnimatePresence>
      {certificate && (
        <motion.div
          key="certificate-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.2 }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <motion.div
            ref={dialogRef}
            key={certificate.id}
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
            className="relative flex max-h-[85svh] w-full max-w-xl flex-col overflow-hidden rounded-md border border-border border-t-2 border-t-accent bg-surface text-text shadow-2xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-7">
              <div className="min-w-0 space-y-1.5">
                {(certificate.label || (!isProd && isUnconfirmed)) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {certificate.label && (
                      <span className="font-mono text-xs uppercase tracking-wider text-gold">
                        {certificate.label}
                      </span>
                    )}
                    {!isProd && isUnconfirmed && (
                      <span className="rounded-sm border border-dashed border-gold/50 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
                        Unconfirmed
                      </span>
                    )}
                  </div>
                )}

                <h2
                  id={titleId}
                  className="font-heading text-2xl font-bold uppercase tracking-wide text-text sm:text-3xl"
                >
                  {certificate.title}
                </h2>

                {certificate.issuer && (
                  <p className="text-sm text-text/90">{certificate.issuer}</p>
                )}
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close certificate details"
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border bg-bg text-muted transition-colors hover:border-accent/60 hover:text-text"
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

            <div className="modal-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7">
              <div className="space-y-6">
                {metaParts.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-muted">
                    {metaParts.map((part, idx) => (
                      <span
                        key={`${certificate.id}-meta-${idx}`}
                        className="inline-flex items-center gap-3"
                      >
                        {idx > 0 && <span aria-hidden="true">/</span>}
                        <span>{part}</span>
                      </span>
                    ))}
                  </div>
                )}

                {hasResults && (
                  <section className="space-y-3 rounded-md border border-border bg-bg p-4">
                    {(certificate.grade || certificate.score) && (
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        {certificate.score && (
                          <span className="font-mono text-xs text-text">
                            Consolidated score: {certificate.score}
                          </span>
                        )}
                        {certificate.grade && (
                          <span className="font-mono text-xs uppercase tracking-wider text-gold">
                            {certificate.grade}
                          </span>
                        )}
                      </div>
                    )}

                    {certificate.breakdown &&
                      certificate.breakdown.length > 0 && (
                        <ul className="space-y-1.5 border-t border-border pt-3 font-mono text-xs text-muted">
                          {certificate.breakdown.map((item) => (
                            <li
                              key={`${certificate.id}-${item.label}`}
                              className="flex items-center justify-between gap-4"
                            >
                              <span>{item.label}</span>
                              <span className="text-text">{item.value}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                  </section>
                )}

                {noteText && (
                  <p className="text-sm leading-relaxed text-text/90">
                    {noteText}
                  </p>
                )}

                {validFileUrl && (
                  <CertificatePreview
                    key={certificate.id}
                    fileUrl={validFileUrl}
                    title={certificate.title}
                  />
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
