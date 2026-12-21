export interface FpsCapState {
  introActive: boolean;
  hasTrail: boolean;
  hasClicks: boolean;
  maxFps: number;
  ambientFps: number;
}

export interface WeakDeviceEnv {
  prefersReducedMotion?: boolean;
  saveData?: boolean;
  deviceMemory?: number;
  hardwareConcurrency?: number;
}

/**
 * Selects the frame-rate cap for the current animation state:
 * maxFps (default 60) during intro or pointer/click interaction,
 * ambientFps (default 30) during slow ambient drift, never exceeding maxFps.
 */
export function selectGradientAsciiFpsCap(state: FpsCapState): number {
  const safeMax = state.maxFps > 0 ? state.maxFps : 60;
  const safeAmbient =
    state.ambientFps > 0
      ? Math.min(state.ambientFps, safeMax)
      : Math.min(30, safeMax);
  return state.introActive || state.hasTrail || state.hasClicks
    ? safeMax
    : safeAmbient;
}

/**
 * Returns true if less than one frame interval (minus 1 ms jitter tolerance)
 * has elapsed since the previous drawn frame.
 */
export function shouldSkipFrameForFpsCap(
  nowMs: number,
  lastDrawnMs: number,
  capFps: number,
): boolean {
  if (lastDrawnMs <= 0 || capFps <= 0) {
    return false;
  }
  return nowMs - lastDrawnMs < 1000 / capFps - 1;
}

/**
 * Returns true when reduced motion, Save-Data, low RAM (<= 2 GB),
 * or low CPU core count (<= 2 cores) indicates a static single-frame fallback should be used.
 */
export function shouldUseStaticHeroShader(env: WeakDeviceEnv): boolean {
  if (env.prefersReducedMotion) return true;
  if (env.saveData) return true;
  if (typeof env.deviceMemory === "number" && env.deviceMemory <= 2) {
    return true;
  }
  if (
    typeof env.hardwareConcurrency === "number" &&
    env.hardwareConcurrency <= 2
  ) {
    return true;
  }
  return false;
}

export function detectWeakDeviceFromBrowser(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const prefersReducedMotion =
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  return shouldUseStaticHeroShader({
    prefersReducedMotion,
    saveData: nav.connection?.saveData === true,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
  });
}
