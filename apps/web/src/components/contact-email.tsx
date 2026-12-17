"use client";

import { useEffect, useRef, useState } from "react";

interface ContactEmailProps {
  encodedEmail: string;
}

// Note: reversing + base64 only slows basic scrapers; it does not make the address secret.
function decodeReversedBase64(encoded: string): string {
  try {
    const reversed = window.atob(encoded);
    return reversed.split("").reverse().join("");
  } catch {
    return "";
  }
}

export function ContactEmail({ encodedEmail }: ContactEmailProps) {
  const [revealedEmail, setRevealedEmail] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => {
    return () => {
      clearTimeout(resetTimerRef.current);
    };
  }, []);

  if (!revealedEmail) {
    return (
      <button
        type="button"
        onClick={() => {
          const decoded = decodeReversedBase64(encodedEmail);
          if (decoded) {
            setRevealedEmail(decoded);
          }
        }}
        className="inline-flex cursor-pointer items-center rounded-sm border border-border bg-bg px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold/60 hover:text-text"
      >
        Show email
      </button>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(revealedEmail);
      setCopied(true);
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        href={`mailto:${revealedEmail}`}
        className="font-mono text-sm text-gold underline underline-offset-4 hover:text-text"
      >
        {revealedEmail}
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex cursor-pointer items-center rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:border-gold/60 hover:text-gold"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Email address copied to clipboard" : ""}
      </span>
    </div>
  );
}
