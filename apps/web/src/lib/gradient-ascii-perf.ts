export interface FpsCapState {
  introActive: boolean;
  hasTrail: boolean;
  hasClicks: boolean;
  probing?: boolean;
  maxFps: number;
  ambientFps: number;
}

export interface WeakDeviceEnv {
  prefersReducedMotion?: boolean;
  saveData?: boolean;
  deviceMemory?: number;
  hardwareConcurrency?: number;
}

export interface FastDegradeOptions {
  fastMs?: number;
  consecutive?: number;
}

export interface FrameCostGovernorOptions {
  minSamples?: number;
  maxMedianMs?: number;
  fastMs?: number;
  fastConsecutive?: number;
}

/**
 * Selects the frame-rate cap for the current animation state:
 * uses ambientFps while the frame-cost governor is still probing,
 * maxFps (default 60) during intro or pointer/click interaction once settled,
 * and ambientFps (default 30) during slow ambient drift, never exceeding maxFps.
 */
export function selectGradientAsciiFpsCap(state: FpsCapState): number {
  const safeMax = state.maxFps > 0 ? state.maxFps : 60;
  const safeAmbient =
    state.ambientFps > 0
      ? Math.min(state.ambientFps, safeMax)
      : Math.min(30, safeMax);
  if (state.probing) {
    return safeAmbient;
  }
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
 * Computes the median of a numeric sample array (0 if empty).
 */
export function computeMedian(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  const left = sorted[mid - 1] ?? 0;
  const right = sorted[mid] ?? 0;
  return (left + right) / 2;
}

/**
 * Fast degrade path: triggers immediately when consecutive trailing samples
 * exceed fastMs (default 2 consecutive samples above 50 ms).
 */
export function shouldDegradeFast(
  samples: readonly number[],
  options?: FastDegradeOptions,
): boolean {
  const fastMs = options?.fastMs ?? 50;
  const consecutive = options?.consecutive ?? 2;
  if (consecutive <= 0 || samples.length < consecutive) {
    return false;
  }
  for (let i = samples.length - consecutive; i < samples.length; i += 1) {
    if ((samples[i] ?? 0) <= fastMs) {
      return false;
    }
  }
  return true;
}

/**
 * Decides whether sustained slow draw() calls (software WebGL / weak GPU)
 * should permanently degrade the hero shader to a single static frame:
 * either 2 consecutive samples > 50 ms (fast path) or rolling 4-sample
 * median > 12 ms (slow path).
 */
export function shouldDegradeFromFrameCosts(
  samples: readonly number[],
  options?: FrameCostGovernorOptions,
): boolean {
  if (
    shouldDegradeFast(samples, {
      fastMs: options?.fastMs ?? 50,
      consecutive: options?.fastConsecutive ?? 2,
    })
  ) {
    return true;
  }
  const minSamples = options?.minSamples ?? 4;
  const maxMedianMs = options?.maxMedianMs ?? 12;
  if (minSamples <= 0 || samples.length < minSamples) {
    return false;
  }
  return computeMedian(samples.slice(-minSamples)) > maxMedianMs;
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
