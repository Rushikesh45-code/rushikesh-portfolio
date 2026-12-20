"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useAdmin } from "./admin-provider";

const LazyAdminPanel = dynamic(
  () => import("./admin-panel").then((mod) => mod.AdminPanel),
  { ssr: false },
);

export function AdminFooterButton() {
  const { isOpen, open } = useAdmin();

  return (
    <button
      type="button"
      onClick={(event) => open(event.currentTarget)}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      className="cursor-pointer rounded-sm border border-border/80 bg-surface/60 px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest text-muted transition-colors hover:border-gold/60 hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      Admin
    </button>
  );
}

export function AdminEntry() {
  const { isOpen } = useAdmin();
  const [hasOpened, setHasOpened] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setHasOpened(true);
    }
  }, [isOpen]);

  return hasOpened ? <LazyAdminPanel /> : null;
}
