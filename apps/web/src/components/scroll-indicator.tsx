"use client";

import { motion, useReducedMotion } from "framer-motion";

export function ScrollIndicator() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none flex flex-col items-center gap-2"
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-muted">
        Scroll
      </span>
      <div className="relative h-8 w-px overflow-hidden bg-border">
        {prefersReducedMotion ? (
          <span className="block h-3 w-px bg-gold" />
        ) : (
          <motion.span
            className="block h-3 w-px bg-gold"
            initial={{ y: -12, opacity: 0 }}
            animate={{ y: [-12, 20, 32], opacity: [0, 1, 0] }}
            transition={{
              duration: 1.8,
              repeat: Number.POSITIVE_INFINITY,
              ease: "easeInOut",
            }}
          />
        )}
      </div>
    </div>
  );
}
