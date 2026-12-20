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
    expect(parsed.OWNER_PASSWORD_HASH).toBeUndefined();
    expect(parsed.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(parsed.SESSION_IDLE_MINUTES).toBe(120);
    expect(parsed.SESSION_ABSOLUTE_HOURS).toBe(24);
    expect(parsed.GITHUB_TOKEN).toBeUndefined();
    expect(parsed.GITHUB_USERNAME).toBe("Rushikesh45-code");
    expect(parsed.GITHUB_SYNC_TTL_MINUTES).toBe(360);
  });

  it("fails in production when MONGODB_URI is missing", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
      }),
    ).toThrow(/MONGODB_URI/);
  });

  it("fails in production when OWNER_PASSWORD_HASH is set without SESSION_SECRET or with short SESSION_SECRET, without leaking values", () => {
    const stubHash = "$argon2id$v=19$m=19456,t=2,p=1$stubSalt$stubDigest";
    const shortSecret = "too-short-secret-value";

    let missingSecretMsg = "";
    try {
      parseEnv({
        NODE_ENV: "production",
        MONGODB_URI: "stub-mongo-uri",
        OWNER_PASSWORD_HASH: stubHash,
        SITE_ORIGIN: "https://portfolio.example.com",
      });
    } catch (error) {
      missingSecretMsg = error instanceof Error ? error.message : String(error);
    }

    expect(missingSecretMsg).toContain("SESSION_SECRET");
    expect(missingSecretMsg).not.toContain(stubHash);

    let shortSecretMsg = "";
    try {
      parseEnv({
        NODE_ENV: "production",
        MONGODB_URI: "stub-mongo-uri",
        OWNER_PASSWORD_HASH: stubHash,
        SESSION_SECRET: shortSecret,
        SITE_ORIGIN: "https://portfolio.example.com",
      });
    } catch (error) {
      shortSecretMsg = error instanceof Error ? error.message : String(error);
    }

    expect(shortSecretMsg).toContain("SESSION_SECRET");
    expect(shortSecretMsg).not.toContain(shortSecret);
    expect(shortSecretMsg).not.toContain(stubHash);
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

  it("fails when REVALIDATE_SECRET is shorter than 32 characters without leaking its value", () => {
    const shortRevalidate = "too-short-revalidate-secret";
    let caughtMessage = "";
    try {
      parseEnv({
        NODE_ENV: "development",
        REVALIDATE_SECRET: shortRevalidate,
      });
    } catch (error) {
      caughtMessage = error instanceof Error ? error.message : String(error);
    }

    expect(caughtMessage).toContain("REVALIDATE_SECRET");
    expect(caughtMessage).not.toContain(shortRevalidate);
  });

  it("validates GITHUB_TOKEN min length and GITHUB_USERNAME format without leaking values", () => {
    const shortToken = "ghp_short_token";
    let tokenMsg = "";
    try {
      parseEnv({
        NODE_ENV: "development",
        GITHUB_TOKEN: shortToken,
      });
    } catch (error) {
      tokenMsg = error instanceof Error ? error.message : String(error);
    }
    expect(tokenMsg).toContain("GITHUB_TOKEN");
    expect(tokenMsg).not.toContain(shortToken);

    const badUsername = "bad user/name";
    let userMsg = "";
    try {
      parseEnv({
        NODE_ENV: "development",
        GITHUB_USERNAME: badUsername,
      });
    } catch (error) {
      userMsg = error instanceof Error ? error.message : String(error);
    }
    expect(userMsg).toContain("GITHUB_USERNAME");
    expect(userMsg).not.toContain(badUsername);
  });

  it("requires both RESEND_API_KEY and NOTIFY_EMAIL_TO when either is set and defaults NOTIFY_EMAIL_FROM", () => {
    const fakeKey = "re_test_fake_key_12345";
    let keyOnlyMsg = "";
    try {
      parseEnv({
        NODE_ENV: "development",
        RESEND_API_KEY: fakeKey,
      });
    } catch (error) {
      keyOnlyMsg = error instanceof Error ? error.message : String(error);
    }
    expect(keyOnlyMsg).toContain("NOTIFY_EMAIL_TO");
    expect(keyOnlyMsg).not.toContain(fakeKey);

    let emailOnlyMsg = "";
    try {
      parseEnv({
        NODE_ENV: "development",
        NOTIFY_EMAIL_TO: "owner@example.test",
      });
    } catch (error) {
      emailOnlyMsg = error instanceof Error ? error.message : String(error);
    }
    expect(emailOnlyMsg).toContain("RESEND_API_KEY");
    expect(emailOnlyMsg).not.toContain("owner@example.test");

    const parsed = parseEnv({
      NODE_ENV: "development",
      RESEND_API_KEY: fakeKey,
      NOTIFY_EMAIL_TO: "owner@example.test",
    });
    expect(parsed.NOTIFY_EMAIL_FROM).toBe(
      "Portfolio Feedback <onboarding@resend.dev>",
    );
  });
});
