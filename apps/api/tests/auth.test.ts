import { randomBytes } from "node:crypto";
import { ApiErrorSchema, AuthMeResponseSchema } from "@portfolio/shared";
import express from "express";
import pino from "pino";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/lib/password.js";
import { InMemorySessionStore } from "../src/lib/session-store.js";
import { requireCsrf, requireOwner } from "../src/middleware/auth.js";
import { FailedLoginTracker } from "../src/routes/auth.js";

const silentLogger = pino({ enabled: false });

function extractCookiePair(setCookieHeader: string[] | undefined): string {
  const first = setCookieHeader?.[0] ?? "";
  return first.split(";")[0] ?? "";
}

function extractCookieValue(cookiePair: string): string {
  const eq = cookiePair.indexOf("=");
  return eq >= 0 ? cookiePair.slice(eq + 1) : "";
}

describe("owner authentication", () => {
  let throwAwayPassword = "";
  let throwAwayHash = "";
  let throwAwaySecret = "";

  beforeAll(async () => {
    throwAwayPassword = randomBytes(18).toString("base64url");
    throwAwayHash = await hashPassword(throwAwayPassword);
    throwAwaySecret = randomBytes(32).toString("hex");
  });

  function buildAuthApp(options: {
    nodeEnv?: "development" | "test" | "production";
    ownerPasswordHash?: string;
    siteOrigin?: string;
    sessionStore?: InMemorySessionStore;
    now?: () => number;
    loginRateLimit?: { windowMs?: number; limit?: number };
    loginBackoffMs?: number;
    failedLoginTracker?: FailedLoginTracker;
    withProtectedRoute?: boolean;
  } = {}) {
    const sessionStore = options.sessionStore ?? new InMemorySessionStore();
    const nodeEnv = options.nodeEnv ?? "test";
    const app = createApp({
      logger: silentLogger,
      sessionStore,
      now: options.now,
      loginRateLimit: options.loginRateLimit,
      loginBackoffMs: options.loginBackoffMs ?? 0,
      failedLoginTracker: options.failedLoginTracker,
      env: {
        NODE_ENV: nodeEnv,
        OWNER_PASSWORD_HASH:
          "ownerPasswordHash" in options
            ? options.ownerPasswordHash
            : throwAwayHash,
        SESSION_SECRET: throwAwaySecret,
        SITE_ORIGIN:
          options.siteOrigin ??
          (nodeEnv === "production" ? "https://portfolio.example.com" : undefined),
      },
      registerTestRoutes: options.withProtectedRoute
        ? (instance) => {
            const testRouter = express.Router();
            testRouter.post(
              "/api/_test/protected",
              requireOwner,
              requireCsrf,
              (_req, res) => {
                res.status(200).json({ ok: true });
              },
            );
            instance.use(testRouter);
          }
        : undefined,
    });

    return { app, sessionStore };
  }

  it("login success sets HttpOnly SameSite=Strict cookie and returns csrfToken", async () => {
    const { app } = buildAuthApp();
    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://localhost:3000")
      .send({ password: throwAwayPassword });

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");

    const parsed = AuthMeResponseSchema.parse(res.body);
    expect(parsed.isOwner).toBe(true);
    if (parsed.isOwner) {
      expect(parsed.csrfToken.length).toBeGreaterThanOrEqual(32);
    }

    const setCookie = res.headers["set-cookie"] as unknown as string[] | undefined;
    expect(setCookie).toBeDefined();
    const cookieStr = setCookie?.[0] ?? "";
    expect(cookieStr).toContain("session=");
    expect(cookieStr).toContain("HttpOnly");
    expect(cookieStr).toContain("SameSite=Strict");
    expect(cookieStr).toContain("Path=/");
    expect(cookieStr).not.toContain("Domain=");
  });

  it("login success sets __Host-session with Secure in production", async () => {
    const { app } = buildAuthApp({
      nodeEnv: "production",
      siteOrigin: "https://portfolio.example.com",
    });

    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://portfolio.example.com")
      .send({ password: throwAwayPassword });

    expect(res.status).toBe(200);
    const setCookie = res.headers["set-cookie"] as unknown as string[] | undefined;
    const cookieStr = setCookie?.[0] ?? "";
    expect(cookieStr).toContain("__Host-session=");
    expect(cookieStr).toContain("HttpOnly");
    expect(cookieStr).toContain("Secure");
    expect(cookieStr).toContain("SameSite=Strict");
    expect(cookieStr).toContain("Path=/");
    expect(cookieStr).not.toContain("Domain=");
  });

  it("wrong password returns identical 401 body across different wrong inputs and sets no cookie", async () => {
    const { app } = buildAuthApp({
      loginRateLimit: { limit: 20 },
    });

    const shortWrong = await request(app)
      .post("/api/auth/login")
      .set("x-request-id", "fixed-req-id")
      .send({ password: "a" });

    const longWrong = await request(app)
      .post("/api/auth/login")
      .set("x-request-id", "fixed-req-id")
      .send({ password: "completely-different-wrong-password-12345" });

    expect(shortWrong.status).toBe(401);
    expect(longWrong.status).toBe(401);
    expect(shortWrong.headers["set-cookie"]).toBeUndefined();
    expect(longWrong.headers["set-cookie"]).toBeUndefined();

    const parsed = ApiErrorSchema.parse(shortWrong.body);
    expect(parsed.error.code).toBe("INVALID_CREDENTIALS");
    expect(shortWrong.body).toEqual(longWrong.body);
  });

  it("returns 503 AUTH_NOT_CONFIGURED when OWNER_PASSWORD_HASH is unset", async () => {
    const { app } = buildAuthApp({ ownerPasswordHash: undefined });
    const res = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });

    expect(res.status).toBe(503);
    const parsed = ApiErrorSchema.parse(res.body);
    expect(parsed.error.code).toBe("AUTH_NOT_CONFIGURED");
  });

  it("GET /api/auth/me returns isOwner:false for visitors and isOwner:true + csrfToken for owner", async () => {
    const { app } = buildAuthApp();

    const visitorRes = await request(app).get("/api/auth/me");
    expect(visitorRes.status).toBe(200);
    expect(visitorRes.headers["cache-control"]).toBe("no-store");
    expect(AuthMeResponseSchema.parse(visitorRes.body)).toEqual({
      isOwner: false,
    });

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const cookie = extractCookiePair(
      loginRes.headers["set-cookie"] as unknown as string[] | undefined,
    );

    const ownerRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookie);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.headers["cache-control"]).toBe("no-store");
    const parsed = AuthMeResponseSchema.parse(ownerRes.body);
    expect(parsed).toEqual(loginRes.body);
  });

  it("protected test route enforces session (401) and CSRF (403 without / wrong, 200 with both)", async () => {
    const { app } = buildAuthApp({ withProtectedRoute: true });

    const unauth = await request(app)
      .post("/api/_test/protected")
      .set("Origin", "http://localhost:3000")
      .send({});
    expect(unauth.status).toBe(401);
    expect(ApiErrorSchema.parse(unauth.body).error.code).toBe(
      "UNAUTHENTICATED",
    );

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const cookie = extractCookiePair(
      loginRes.headers["set-cookie"] as unknown as string[] | undefined,
    );
    const csrfToken = (loginRes.body as { csrfToken: string }).csrfToken;

    const missingCsrf = await request(app)
      .post("/api/_test/protected")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .send({});
    expect(missingCsrf.status).toBe(403);
    expect(ApiErrorSchema.parse(missingCsrf.body).error.code).toBe(
      "CSRF_FAILED",
    );

    const wrongCsrf = await request(app)
      .post("/api/_test/protected")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", "wrong-csrf-token")
      .send({});
    expect(wrongCsrf.status).toBe(403);
    expect(ApiErrorSchema.parse(wrongCsrf.body).error.code).toBe("CSRF_FAILED");

    const okRes = await request(app)
      .post("/api/_test/protected")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ ok: true });
  });

  it("Origin check rejects mismatched Origin with 403 BAD_ORIGIN", async () => {
    const { app } = buildAuthApp();
    const res = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example.com")
      .send({ password: throwAwayPassword });

    expect(res.status).toBe(403);
    expect(ApiErrorSchema.parse(res.body).error.code).toBe("BAD_ORIGIN");

    // Cookie-bearing state-changing request without Origin header must be rejected.
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const cookie = extractCookiePair(
      loginRes.headers["set-cookie"] as unknown as string[] | undefined,
    );
    const csrfToken = (loginRes.body as { csrfToken: string }).csrfToken;

    const noOriginLogout = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken);
    expect(noOriginLogout.status).toBe(403);
    expect(ApiErrorSchema.parse(noOriginLogout.body).error.code).toBe(
      "BAD_ORIGIN",
    );
  });

  it("logout deletes the session so the old cookie returns isOwner:false", async () => {
    const { app } = buildAuthApp();

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const cookie = extractCookiePair(
      loginRes.headers["set-cookie"] as unknown as string[] | undefined,
    );
    const csrfToken = (loginRes.body as { csrfToken: string }).csrfToken;

    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken);

    expect(logoutRes.status).toBe(200);
    expect(AuthMeResponseSchema.parse(logoutRes.body)).toEqual({
      isOwner: false,
    });

    const afterRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookie);
    expect(afterRes.status).toBe(200);
    expect(afterRes.body).toEqual({ isOwner: false });

    const visitorLogoutRes = await request(app).post("/api/auth/logout");
    expect(visitorLogoutRes.status).toBe(200);
    expect(visitorLogoutRes.body).toEqual({ isOwner: false });
  });

  it("rejects and removes expired sessions (idle and absolute)", async () => {
    let fakeNow = 1_700_000_000_000;
    const sessionStore = new InMemorySessionStore();
    const { app } = buildAuthApp({
      sessionStore,
      now: () => fakeNow,
    });

    // Idle expiry: default 120 minutes
    const loginIdle = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const idleCookie = extractCookiePair(
      loginIdle.headers["set-cookie"] as unknown as string[] | undefined,
    );
    expect(sessionStore.getStoredTokenHashes()).toHaveLength(1);

    fakeNow += 120 * 60_000 + 1;
    const afterIdleRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", idleCookie);
    expect(afterIdleRes.status).toBe(200);
    expect(afterIdleRes.body).toEqual({ isOwner: false });
    expect(sessionStore.getStoredTokenHashes()).toHaveLength(0);

    // Absolute expiry: default 24 hours, even when kept alive within idle timeout
    const loginAbs = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const absCookie = extractCookiePair(
      loginAbs.headers["set-cookie"] as unknown as string[] | undefined,
    );

    // Keep session active every 90 minutes up to 22.5 hours (15 * 90m)
    for (let i = 0; i < 15; i++) {
      fakeNow += 90 * 60_000;
      const keepAliveRes = await request(app)
        .get("/api/auth/me")
        .set("Cookie", absCookie);
      expect(keepAliveRes.body).toMatchObject({ isOwner: true });
    }

    // Advance 91 minutes -> total age 24h01m (> 24h absolute), even though idle is only 91m (< 120m)
    fakeNow += 91 * 60_000;
    const afterAbsRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", absCookie);
    expect(afterAbsRes.body).toEqual({ isOwner: false });
    expect(sessionStore.getStoredTokenHashes()).toHaveLength(0);
  });

  it("prevents session fixation by issuing a brand new token on login with an existing cookie", async () => {
    const { app } = buildAuthApp();

    const firstLogin = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const firstCookie = extractCookiePair(
      firstLogin.headers["set-cookie"] as unknown as string[] | undefined,
    );

    const secondLogin = await request(app)
      .post("/api/auth/login")
      .set("Cookie", firstCookie)
      .set("Origin", "http://localhost:3000")
      .send({ password: throwAwayPassword });
    const secondCookie = extractCookiePair(
      secondLogin.headers["set-cookie"] as unknown as string[] | undefined,
    );

    expect(secondLogin.status).toBe(200);
    expect(secondCookie).not.toBe("");
    expect(secondCookie).not.toBe(firstCookie);
  });

  it("evicts the oldest session when more than 5 active sessions are created", async () => {
    let fakeNow = 1_700_000_000_000;
    const sessionStore = new InMemorySessionStore();
    const { app } = buildAuthApp({
      sessionStore,
      now: () => fakeNow,
    });

    const cookies: string[] = [];
    for (let i = 0; i < 6; i++) {
      fakeNow += 1000;
      const res = await request(app)
        .post("/api/auth/login")
        .send({ password: throwAwayPassword });
      expect(res.status).toBe(200);
      cookies.push(
        extractCookiePair(
          res.headers["set-cookie"] as unknown as string[] | undefined,
        ),
      );
    }

    expect(sessionStore.getStoredTokenHashes()).toHaveLength(5);

    const firstMe = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookies[0] ?? "");
    expect(firstMe.body).toEqual({ isOwner: false });

    const sixthMe = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookies[5] ?? "");
    expect(sixthMe.body).toMatchObject({ isOwner: true });
  });

  it("rate limits on the 6th failed login within the window with 429 RATE_LIMITED", async () => {
    const { app } = buildAuthApp();

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ password: "wrong-password" });
      expect(res.status).toBe(401);
    }

    const sixth = await request(app)
      .post("/api/auth/login")
      .send({ password: "wrong-password" });
    expect(sixth.status).toBe(429);
    const parsed = ApiErrorSchema.parse(sixth.body);
    expect(parsed.error.code).toBe("RATE_LIMITED");
  });

  it("stores only the HMAC hash, never the raw session token", async () => {
    const sessionStore = new InMemorySessionStore();
    const { app } = buildAuthApp({ sessionStore });

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    const cookiePair = extractCookiePair(
      loginRes.headers["set-cookie"] as unknown as string[] | undefined,
    );
    const rawToken = extractCookieValue(cookiePair);

    const storedHashes = sessionStore.getStoredTokenHashes();
    expect(storedHashes).toHaveLength(1);
    expect(storedHashes[0]).not.toBe(rawToken);
    expect(storedHashes[0]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("applies global failed-login backoff after 10 failed attempts", async () => {
    let fakeNow = 1_700_000_000_000;
    const tracker = new FailedLoginTracker();
    for (let i = 0; i < 10; i++) {
      tracker.recordFailure(fakeNow);
    }

    const { app } = buildAuthApp({
      failedLoginTracker: tracker,
      now: () => fakeNow,
      loginBackoffMs: 40,
    });

    const start = Date.now();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ password: "wrong-password" });
    const elapsed = Date.now() - start;

    expect(res.status).toBe(401);
    expect(elapsed).toBeGreaterThanOrEqual(30);
  });
});
