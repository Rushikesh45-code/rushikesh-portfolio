"use client";

import {
  isSafeExternalOrLocalHref,
  isTodoPlaceholder,
  type Certificate,
} from "@portfolio/shared";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import BorderGlow from "@/components/border-glow";
import { Reveal } from "@/components/reveal";

const CertificateModal = dynamic(
  () =>
    import("@/components/certificate-modal").then(
      (mod) => mod.CertificateModal,
    ),
  { ssr: false },
);

const BORDER_GLOW_COLORS = ["#E8352B", "#D9A441", "#ECE8E1"];

interface CertificationsShowcaseProps {
  certificates: Certificate[];
}

interface CertificateCardProps {
  certificate: Certificate;
  onSelect: (certificateId: string, trigger: HTMLButtonElement) => void;
}

function CertificateCard({ certificate, onSelect }: CertificateCardProps) {
  const cardWrapperRef = useRef<HTMLDivElement>(null);
  const [shouldAnimateSweep, setShouldAnimateSweep] = useState(false);

  const isProd = process.env.NODE_ENV === "production";
  const isUnconfirmed = certificate.status === "unconfirmed";
  const hasValidFile = Boolean(
    certificate.fileUrl && isSafeExternalOrLocalHref(certificate.fileUrl),
  );
  const cardNote = certificate.shortNote ?? certificate.note;
  const courseHighlight =
    certificate.kind === "course"
      ? [certificate.grade, certificate.score]
          .filter((part): part is string => Boolean(part))
          .join("  /  ")
      : "";

  // On touch-only devices, trigger the BorderGlow sweep once when entering view.
  useEffect(() => {
    const el = cardWrapperRef.current;
    if (!el) {
      return undefined;
    }

    const isTouchOnly =
      window.matchMedia?.("(hover: none)")?.matches ?? false;
    const prefersReducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    if (!isTouchOnly || prefersReducedMotion) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          setShouldAnimateSweep(true);
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={cardWrapperRef} className="h-full">
      <BorderGlow
        className="h-full has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bg"
        backgroundColor="#151517"
        borderRadius={10}
        glowColor="4 80 54"
        colors={BORDER_GLOW_COLORS}
        glowRadius={28}
        glowIntensity={0.8}
        edgeSensitivity={30}
        coneSpread={25}
        animated={shouldAnimateSweep}
      >
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => onSelect(certificate.id, event.currentTarget)}
          className="group relative flex h-full w-full flex-1 cursor-pointer flex-col justify-between rounded-[10px] p-6 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              {certificate.label ? (
                <span className="font-mono text-xs uppercase tracking-wider text-gold">
                  {certificate.label}
                </span>
              ) : (
                <span />
              )}

              <div className="flex shrink-0 items-center gap-2">
                {!isProd && isUnconfirmed && (
                  <span className="rounded-sm border border-dashed border-gold/50 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-gold">
                    Unconfirmed
                  </span>
                )}
                {hasValidFile && (
                  <span className="inline-flex items-center gap-1 rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      className="h-3 w-3"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4.5 2.5h4.75L12.5 5.75V13a.5.5 0 0 1-.5.5h-7.5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5Z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 2.5V6h3.5"
                      />
                    </svg>
                    CERTIFICATE
                  </span>
                )}
              </div>
            </div>

            <h3 className="font-heading text-2xl font-bold uppercase tracking-wide text-text">
              {certificate.title}
            </h3>

            {certificate.issuer && (
              <p className="truncate text-sm text-muted">
                {certificate.issuer}
              </p>
            )}

            {courseHighlight && (
              <p className="font-mono text-xs uppercase tracking-wider text-text">
                {courseHighlight}
              </p>
            )}

            {cardNote && (
              <p className="line-clamp-2 text-sm leading-relaxed text-muted">
                {cardNote}
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center justify-end border-t border-border pt-4">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-gold transition-transform duration-200 group-hover:translate-x-0.5">
              <span>View details</span>
              <span aria-hidden="true">→</span>
            </span>
          </div>
        </button>
      </BorderGlow>
    </div>
  );
}

export function CertificatesShowcase({
  certificates,
}: CertificationsShowcaseProps) {
  const [selectedCertId, setSelectedCertId] = useState<string | null>(null);
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);

  const visibleCertificates =
    process.env.NODE_ENV === "production"
      ? certificates.filter(
          (cert) =>
            (cert.status ?? "confirmed") === "confirmed" &&
            !isTodoPlaceholder(cert.title),
        )
      : certificates;

  const handleSelect = useCallback(
    (certificateId: string, trigger: HTMLButtonElement) => {
      triggerButtonRef.current = trigger;
      setSelectedCertId(certificateId);
    },
    [],
  );

  const handleClose = useCallback(() => {
    setSelectedCertId(null);
  }, []);

  if (visibleCertificates.length === 0) {
    return null;
  }

  const selectedCertificate =
    visibleCertificates.find((cert) => cert.id === selectedCertId) ?? null;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        {visibleCertificates.map((cert, idx) => (
          <Reveal key={cert.id} delay={idx * 0.04} className="h-full">
            <CertificateCard certificate={cert} onSelect={handleSelect} />
          </Reveal>
        ))}
      </div>

      <CertificateModal
        certificate={selectedCertificate}
        onClose={handleClose}
        returnFocusRef={triggerButtonRef}
      />
    </>
  );
}
