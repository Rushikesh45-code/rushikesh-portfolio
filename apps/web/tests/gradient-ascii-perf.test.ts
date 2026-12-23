import { describe, expect, it } from "vitest";
import {
  selectGradientAsciiFpsCap,
  shouldDegradeFast,
  shouldDegradeFromFrameCosts,
  shouldSkipFrameForFpsCap,
  shouldUseStaticHeroShader,
} from "../src/lib/gradient-ascii-perf";

describe("gradient-ascii-perf helpers", () => {
  it("picks maxFps during intro, pointer trail, or active clicks, and ambientFps while probing or idle", () => {
    expect(
      selectGradientAsciiFpsCap({
        introActive: true,
        hasTrail: false,
        hasClicks: false,
        probing: true,
        maxFps: 60,
        ambientFps: 20,
      }),
    ).toBe(20);

    expect(
      selectGradientAsciiFpsCap({
        introActive: true,
        hasTrail: false,
        hasClicks: false,
        probing: false,
        maxFps: 60,
        ambientFps: 30,
      }),
    ).toBe(60);

    expect(
      selectGradientAsciiFpsCap({
        introActive: false,
        hasTrail: true,
        hasClicks: false,
        maxFps: 60,
        ambientFps: 30,
      }),
    ).toBe(60);

    expect(
      selectGradientAsciiFpsCap({
        introActive: false,
        hasTrail: false,
        hasClicks: true,
        maxFps: 60,
        ambientFps: 30,
      }),
    ).toBe(60);

    expect(
      selectGradientAsciiFpsCap({
        introActive: false,
        hasTrail: false,
        hasClicks: false,
        maxFps: 60,
        ambientFps: 30,
      }),
    ).toBe(30);
  });

  it("never exceeds maxFps even if ambientFps is configured higher", () => {
    expect(
      selectGradientAsciiFpsCap({
        introActive: false,
        hasTrail: false,
        hasClicks: false,
        maxFps: 60,
        ambientFps: 120,
      }),
    ).toBe(60);
  });

  it("skips frames faster than 1000/cap - 1 ms and draws once the interval passes", () => {
    expect(shouldSkipFrameForFpsCap(1000, 0, 30)).toBe(false);
    expect(shouldSkipFrameForFpsCap(1016, 1000, 30)).toBe(true);
    expect(shouldSkipFrameForFpsCap(1033, 1000, 30)).toBe(false);
    expect(shouldSkipFrameForFpsCap(1016, 1000, 60)).toBe(false);
  });

  it("detects weak devices or reduced-motion/save-data preferences safely", () => {
    expect(shouldUseStaticHeroShader({})).toBe(false);
    expect(
      shouldUseStaticHeroShader({
        prefersReducedMotion: false,
        saveData: false,
        deviceMemory: 4,
        hardwareConcurrency: 4,
      }),
    ).toBe(false);

    expect(shouldUseStaticHeroShader({ prefersReducedMotion: true })).toBe(true);
    expect(shouldUseStaticHeroShader({ saveData: true })).toBe(true);
    expect(shouldUseStaticHeroShader({ deviceMemory: 2 })).toBe(true);
    expect(shouldUseStaticHeroShader({ deviceMemory: 1 })).toBe(true);
    expect(shouldUseStaticHeroShader({ hardwareConcurrency: 2 })).toBe(true);
    expect(shouldUseStaticHeroShader({ hardwareConcurrency: 1 })).toBe(true);
  });

  it("handles fast-path (2 consecutive >50ms) and slow-path (4-sample median >12ms) rules", () => {
    // Too few samples -> false
    expect(shouldDegradeFromFrameCosts([])).toBe(false);
    expect(shouldDegradeFromFrameCosts([400])).toBe(false);
    expect(shouldDegradeFromFrameCosts([20, 22, 19])).toBe(false);

    // One 400 ms spike among fast samples -> false
    expect(shouldDegradeFromFrameCosts([3, 400, 4, 5])).toBe(false);
    expect(shouldDegradeFast([3, 400])).toBe(false);

    // Two consecutive 400 ms samples -> true immediately
    expect(shouldDegradeFast([400, 380])).toBe(true);
    expect(shouldDegradeFromFrameCosts([400, 380])).toBe(true);

    // Four moderate samples around 20 ms -> true by rolling median
    expect(shouldDegradeFast([18, 22, 19, 21])).toBe(false);
    expect(shouldDegradeFromFrameCosts([18, 22, 19, 21])).toBe(true);

    // Fast GPU samples (2-6 ms) -> false
    expect(shouldDegradeFromFrameCosts([2, 6, 4, 3])).toBe(false);
  });
});
