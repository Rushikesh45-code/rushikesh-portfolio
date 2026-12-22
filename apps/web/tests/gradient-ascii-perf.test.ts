import { describe, expect, it } from "vitest";
import {
  selectGradientAsciiFpsCap,
  shouldDegradeFromFrameCosts,
  shouldSkipFrameForFpsCap,
  shouldUseStaticHeroShader,
} from "../src/lib/gradient-ascii-perf";

describe("gradient-ascii-perf helpers", () => {
  it("picks maxFps during intro, pointer trail, or active clicks, and ambientFps otherwise", () => {
    expect(
      selectGradientAsciiFpsCap({
        introActive: true,
        hasTrail: false,
        hasClicks: false,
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

  it("degrades only when full rolling window median draw cost exceeds threshold", () => {
    // Too few samples -> false even if slow
    expect(shouldDegradeFromFrameCosts([45, 50, 48])).toBe(false);

    // Fast GPU samples -> false
    expect(
      shouldDegradeFromFrameCosts([0.4, 0.8, 1.1, 0.6, 0.9, 1.2, 0.5, 0.7]),
    ).toBe(false);

    // Slow software-GL samples -> true
    expect(
      shouldDegradeFromFrameCosts([32, 41, 38, 29, 35, 44, 31, 36]),
    ).toBe(true);

    // One slow outlier among fast samples -> false because median stays low
    expect(
      shouldDegradeFromFrameCosts([0.5, 0.7, 0.6, 65, 0.8, 0.9, 0.4, 0.7]),
    ).toBe(false);
  });
});
