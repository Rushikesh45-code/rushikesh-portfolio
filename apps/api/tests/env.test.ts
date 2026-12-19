import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

describe("env validation", () => {
  it("passes in development without MONGODB_URI and sets expected defaults", () => {
    const parsed = parseEnv({
      NODE_ENV: "development",
    });

    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.PORT).toBe(4000);
    expect(parsed.LOG_LEVEL).toBe("debug");
    expect(parsed.TRUST_PROXY).toBe(1);
    expect(parsed.MONGODB_URI).toBeUndefined();
    expect(parsed.ALLOWED_ORIGIN).toBeUndefined();
  });

  it("fails in production when MONGODB_URI is missing", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
      }),
    ).toThrow(/MONGODB_URI/);
  });

  it("passes in production when MONGODB_URI is present without leaking values on invalid sibling vars", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      MONGODB_URI: "stub-mongo-uri",
    });

    expect(parsed.NODE_ENV).toBe("production");
    expect(parsed.LOG_LEVEL).toBe("info");
    expect(parsed.MONGODB_URI).toBe("stub-mongo-uri");

    const badOrigin = "http://localhost:3000/bad-path";
    let caughtMessage = "";
    try {
      parseEnv({
        NODE_ENV: "development",
        ALLOWED_ORIGIN: badOrigin,
      });
    } catch (error) {
      caughtMessage = error instanceof Error ? error.message : String(error);
    }

    expect(caughtMessage).toContain("ALLOWED_ORIGIN");
    expect(caughtMessage).not.toContain(badOrigin);
  });
});
