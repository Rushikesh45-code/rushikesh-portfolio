import { describe, expect, it } from "vitest";
import { isAuthorizedRevalidate } from "@/lib/revalidate-auth";

describe("isAuthorizedRevalidate", () => {
  const validSecret = "0123456789abcdef0123456789abcdef";

  it("returns true when header matches secret exactly", () => {
    expect(isAuthorizedRevalidate(validSecret, validSecret)).toBe(true);
  });

  it("returns false for wrong secret of equal length", () => {
    const wrongSameLength = "ffffffffffffffffffffffffffffffff";
    expect(wrongSameLength.length).toBe(validSecret.length);
    expect(isAuthorizedRevalidate(wrongSameLength, validSecret)).toBe(false);
  });

  it("returns false for different lengths", () => {
    expect(isAuthorizedRevalidate("short", validSecret)).toBe(false);
    expect(isAuthorizedRevalidate(`${validSecret}extra`, validSecret)).toBe(
      false,
    );
  });

  it("returns false when header is missing or empty", () => {
    expect(isAuthorizedRevalidate(undefined, validSecret)).toBe(false);
    expect(isAuthorizedRevalidate(null, validSecret)).toBe(false);
    expect(isAuthorizedRevalidate("", validSecret)).toBe(false);
  });

  it("returns false when configured secret is missing or empty", () => {
    expect(isAuthorizedRevalidate(validSecret, undefined)).toBe(false);
    expect(isAuthorizedRevalidate(validSecret, "")).toBe(false);
    expect(isAuthorizedRevalidate(validSecret, "   ")).toBe(false);
    expect(isAuthorizedRevalidate("", "")).toBe(false);
  });
});
