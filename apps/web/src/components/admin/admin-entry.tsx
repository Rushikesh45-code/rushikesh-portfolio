"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useAdmin } from "./admin-provider";

const LazyAdminPanel = dynamic(
  () => import("./admin-panel").then((mod) => mod.AdminPanel),
  { ssr: false },
);

export function AdminEntry() {
  const { isOpen, open } = useAdmin();
  const [hasOpened, setHasOpened] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      setHasOpened(true);
    }
  }, [isOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className="fixed bottom-4 left-4 z-30 cursor-pointer rounded-full border border-gold/40 border-l-2 border-l-accent bg-surface/90 px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-text backdrop-blur-sm transition-colors hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-bg sm:bottom-6 sm:left-6"
      >
        Admin
      </button>

      {hasOpened && <LazyAdminPanel returnFocusRef={triggerRef} />}
    </>
  );
}
