"use client";

import { useEffect, useState } from "react";
import { detectWeakDeviceFromBrowser } from "@/lib/gradient-ascii-perf";
import GradientASCII from "./gradient-ascii";

export function HeroAscii() {
  const [mountedShader, setMountedShader] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [staticFrame, setStaticFrame] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let idleHandle: number | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let rafHandle: number | null = null;

    const scheduleIdle = () => {
      if (cancelled) return;
      const win = window as Window & {
        requestIdleCallback?: (
          cb: IdleRequestCallback,
          opts?: IdleRequestOptions,
        ) => number;
      };

      const mountAndFade = () => {
        if (cancelled) return;
        setStaticFrame(detectWeakDeviceFromBrowser());
        setMountedShader(true);
        rafHandle = requestAnimationFrame(() => {
          if (!cancelled) {
            setRevealed(true);
          }
        });
      };

      if (typeof win.requestIdleCallback === "function") {
        idleHandle = win.requestIdleCallback(mountAndFade, { timeout: 1500 });
      } else {
        fallbackTimer = setTimeout(mountAndFade, 800);
      }
    };

    if (document.readyState === "complete") {
      scheduleIdle();
    } else {
      window.addEventListener("load", scheduleIdle, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", scheduleIdle);
      const win = window as Window & {
        cancelIdleCallback?: (handle: number) => void;
      };
      if (
        idleHandle !== null &&
        typeof win.cancelIdleCallback === "function"
      ) {
        win.cancelIdleCallback(idleHandle);
      }
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
      }
      if (rafHandle !== null) {
        cancelAnimationFrame(rafHandle);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 -z-10 transition-opacity duration-[600ms] ease-out motion-reduce:transition-none [mask-image:linear-gradient(to_bottom,#000_55%,transparent_100%)] ${
        revealed ? "opacity-100" : "opacity-0"
      }`}
    >
      {mountedShader && (
        <GradientASCII
          shape="horizon"
          colors={["#3d0a07", "#B3261E", "#E8352B", "#D9A441"]}
          characters=" .:-=+*#%@"
          cellSize={16}
          density={0.7}
          glyphOpacity={0.6}
          gradientOpacity={0.3}
          glow={0.12}
          flicker={0.2}
          softness={0.6}
          scale={1.1}
          flow={0.5}
          speed={0.6}
          grain={0.05}
          depthOfField={0}
          variation={0}
          mouseInteraction
          scrambleRadius={0.1}
          clickEffect="wave"
          intro
          lightMode={false}
          dpr={1}
          ambientFps={20}
          staticFrame={staticFrame}
          fontFamily={
            '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
          }
        />
      )}
    </div>
  );
}
