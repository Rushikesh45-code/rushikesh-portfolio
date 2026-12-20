import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import {
  ApiErrorSchema,
  GithubPublicResponseSchema,
  GithubStatusSchema,
  GithubSyncResponseSchema,
} from "@portfolio/shared";
import pino from "pino";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  GithubClientError,
  HttpGithubClient,
  parseGithubGraphqlResponse,
  type GithubClient,
  type GithubSnapshotInput,
} from "../src/lib/github-client.js";
import {
  InMemoryGithubStore,
  type StoredGithubSnapshot,
} from "../src/lib/github-store.js";
import { hashPassword } from "../src/lib/password.js";
import { InMemorySessionStore } from "../src/lib/session-store.js";
import type { SiteNotifier } from "../src/lib/site-notifier.js";

const silentLogger = pino({ enabled: false });

function extractCookiePair(setCookieHeader: string[] | undefined): string {
  const first = setCookieHeader?.[0] ?? "";
  return first.split(";")[0] ?? "";
}

function makeFixtureInput(username = "Rushikesh45-code"): GithubSnapshotInput {
  return {
    username,
    pinned: [
      {
        name: "SwiftSearch",
        nameWithOwner: `${username}/SwiftSearch`,
        url: `https://github.com/${username}/SwiftSearch`,
        description: "Local search engine in Python.",
        primaryLanguage: { name: "Python", color: "#3572A5" },
        stargazerCount: 3,
      },
    ],
    calendar: {
      totalContributions: 42,
      weeks: [
        {
          days: [
            { date: "2026-12-13", count: 0, level: 0 },
            { date: "2026-12-14", count: 3, level: 2 },
          ],
        },
      ],
    },
  };
}

describe("GitHub sync API & GraphQL mapping", () => {
  let throwAwayPassword = "";
  let throwAwayHash = "";
  let throwAwaySecret = "";
  const fakeToken = "fake-test-github-token-1234567890abcdef";

  beforeAll(async () => {
    throwAwayPassword = randomBytes(18).toString("base64url");
    throwAwayHash = await hashPassword(throwAwayPassword);
    throwAwaySecret = randomBytes(32).toString("hex");
  });

  function buildApp(options: {
    githubStore?: InMemoryGithubStore;
    githubClient?: GithubClient;
    siteNotifier?: SiteNotifier;
    logger?: pino.Logger;
    token?: string;
    ttlMinutes?: number;
    now?: () => number;
    syncRateLimit?: { windowMs?: number; limit?: number };
  } = {}) {
    const githubStore = options.githubStore ?? new InMemoryGithubStore();
    const sessionStore = new InMemorySessionStore();
    const app = createApp({
      logger: options.logger ?? silentLogger,
      githubStore,
      githubClient: options.githubClient,
      siteNotifier: options.siteNotifier,
      sessionStore,
      now: options.now,
      githubSyncRateLimit: options.syncRateLimit,
      loginBackoffMs: 0,
      env: {
        NODE_ENV: "test",
        OWNER_PASSWORD_HASH: throwAwayHash,
        SESSION_SECRET: throwAwaySecret,
        GITHUB_TOKEN: options.token,
        GITHUB_USERNAME: "Rushikesh45-code",
        GITHUB_SYNC_TTL_MINUTES: options.ttlMinutes ?? 360,
      },
    });
    return { app, githubStore };
  }

  async function loginAsOwner(app: ReturnType<typeof createApp>) {
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    expect(loginRes.status).toBe(200);
    const cookie = extractCookiePair(
      loginRes.headers["set-cookie"] as unknown as string[] | undefined,
    );
    const csrfToken = (loginRes.body as { csrfToken: string }).csrfToken;
    return { cookie, csrfToken };
  }

  it("maps GraphQL fixture response, skips private repos, maps levels 0..4, and trims descriptions to 200 chars", () => {
    const longDescription = "A".repeat(250);
    const fixture = {
      data: {
        user: {
          pinnedItems: {
            nodes: [
              {
                name: "PrivateSecret",
                nameWithOwner: "Rushikesh45-code/PrivateSecret",
                url: "https://github.com/Rushikesh45-code/PrivateSecret",
                description: "Should be skipped",
                isPrivate: true,
                stargazerCount: 99,
                primaryLanguage: { name: "Rust", color: "#dea584" },
              },
              {
                name: "SwiftSearch",
                nameWithOwner: "Rushikesh45-code/SwiftSearch",
                url: "https://github.com/Rushikesh45-code/SwiftSearch",
                description: longDescription,
                isPrivate: false,
                stargazerCount: 5,
                primaryLanguage: { name: "Python", color: "#3572A5" },
              },
            ],
          },
          contributionsCollection: {
            contributionCalendar: {
              totalContributions: 15,
              weeks: [
                {
                  contributionDays: [
                    { date: "2026-12-06", contributionCount: 0, contributionLevel: "NONE" },
                    { date: "2026-12-07", contributionCount: 1, contributionLevel: "FIRST_QUARTILE" },
                    { date: "2026-12-08", contributionCount: 2, contributionLevel: "SECOND_QUARTILE" },
                    { date: "2026-12-09", contributionCount: 4, contributionLevel: "THIRD_QUARTILE" },
                    { date: "2026-12-10", contributionCount: 8, contributionLevel: "FOURTH_QUARTILE" },
                  ],
                },
              ],
            },
          },
        },
      },
    };

    const parsed = parseGithubGraphqlResponse(fixture, "Rushikesh45-code");
    expect(parsed.pinned).toHaveLength(1);
    expect(parsed.pinned[0]?.name).toBe("SwiftSearch");
    expect(parsed.pinned[0]?.description).toHaveLength(200);
    expect(parsed.calendar.totalContributions).toBe(15);
    expect(parsed.calendar.weeks[0]?.days.map((d) => d.level)).toEqual([
      0, 1, 2, 3, 4,
    ]);
  });

  it("returns 503 GITHUB_NOT_READY when empty and unconfigured, and syncs on manual POST then serves public GET", async () => {
    const unconfigured = buildApp();
    const emptyRes = await request(unconfigured.app).get("/api/github");
    expect(emptyRes.status).toBe(503);
    expect(ApiErrorSchema.parse(emptyRes.body).error.code).toBe(
      "GITHUB_NOT_READY",
    );

    let notifyCount = 0;
    const fakeClient: GithubClient = {
      async fetchProfileData(username) {
        return makeFixtureInput(username);
      },
    };
    const configured = buildApp({
      token: fakeToken,
      githubClient: fakeClient,
      siteNotifier: {
        async notifyContentChanged() {
          notifyCount += 1;
        },
      },
    });
    const { cookie, csrfToken } = await loginAsOwner(configured.app);

    const syncRes = await request(configured.app)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken);

    expect(syncRes.status).toBe(200);
    const syncBody = GithubSyncResponseSchema.parse(syncRes.body);
    expect(syncBody.pinnedCount).toBe(1);
    expect(syncBody.totalContributions).toBe(42);
    expect(notifyCount).toBe(1);

    const publicRes = await request(configured.app).get("/api/github");
    expect(publicRes.status).toBe(200);
    const publicBody = GithubPublicResponseSchema.parse(publicRes.body);
    expect(publicBody.stale).toBe(false);
    expect(publicBody.pinned[0]?.name).toBe("SwiftSearch");
  });

  it("returns stale snapshot immediately and performs single-flight background refresh at most once per 5 minutes", async () => {
    let clockMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const initialSnapshot: StoredGithubSnapshot = {
      ...makeFixtureInput(),
      syncedAt: new Date(clockMs - 8 * 60 * 60_000), // 8 hours old (> 360m TTL)
    };
    const githubStore = new InMemoryGithubStore(initialSnapshot);

    let fetchCalls = 0;
    const fakeClient: GithubClient = {
      async fetchProfileData(username) {
        fetchCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return {
          ...makeFixtureInput(username),
          calendar: {
            totalContributions: 99,
            weeks: initialSnapshot.calendar.weeks,
          },
        };
      },
    };

    const { app } = buildApp({
      githubStore,
      githubClient: fakeClient,
      token: fakeToken,
      ttlMinutes: 360,
      now: () => clockMs,
    });

    // Two concurrent requests when stale: both return old data immediately, 1 background sync runs.
    const [r1, r2] = await Promise.all([
      request(app).get("/api/github"),
      request(app).get("/api/github"),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(GithubPublicResponseSchema.parse(r1.body).stale).toBe(true);
    expect(GithubPublicResponseSchema.parse(r1.body).calendar.totalContributions).toBe(42);

    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(fetchCalls).toBe(1);

    // Subsequent GET sees fresh data saved by background sync.
    const afterRefresh = await request(app).get("/api/github");
    expect(GithubPublicResponseSchema.parse(afterRefresh.body).stale).toBe(false);
    expect(
      GithubPublicResponseSchema.parse(afterRefresh.body).calendar.totalContributions,
    ).toBe(99);

    // Now test 5-minute floor when background sync fails & keeps snapshot stale:
    let failingCalls = 0;
    const failingStore = new InMemoryGithubStore(initialSnapshot);
    const failingClient: GithubClient = {
      async fetchProfileData() {
        failingCalls += 1;
        throw new GithubClientError("network");
      },
    };
    const appFail = buildApp({
      githubStore: failingStore,
      githubClient: failingClient,
      token: fakeToken,
      ttlMinutes: 360,
      now: () => clockMs,
    }).app;

    await request(appFail).get("/api/github");
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(failingCalls).toBe(1);

    // Still within 5 minutes -> no new background attempt.
    clockMs += 2 * 60_000;
    const keptOld = await request(appFail).get("/api/github");
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(failingCalls).toBe(1);
    expect(
      GithubPublicResponseSchema.parse(keptOld.body).calendar.totalContributions,
    ).toBe(42);

    // Past 5 minutes -> allowed again.
    clockMs += 4 * 60_000;
    await request(appFail).get("/api/github");
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(failingCalls).toBe(2);
  });

  it("enforces auth/CSRF/Origin, returns 503 without token, 502 without leaking upstream text, and 429 rate limit", async () => {
    const noTokenApp = buildApp({ syncRateLimit: { windowMs: 60_000, limit: 10 } }).app;

    const unauthStatus = await request(noTokenApp).get("/api/github/status");
    expect(unauthStatus.status).toBe(401);

    const unauthSync = await request(noTokenApp)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000");
    expect(unauthSync.status).toBe(401);

    const { cookie: c1, csrfToken: csrf1 } = await loginAsOwner(noTokenApp);

    const statusRes = await request(noTokenApp)
      .get("/api/github/status")
      .set("Cookie", c1);
    expect(statusRes.status).toBe(200);
    expect(GithubStatusSchema.parse(statusRes.body)).toEqual({
      configured: false,
      username: "Rushikesh45-code",
    });

    const noCsrfSync = await request(noTokenApp)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", c1);
    expect(noCsrfSync.status).toBe(403);

    const badOriginSync = await request(noTokenApp)
      .post("/api/github/sync")
      .set("Origin", "https://evil.example.com")
      .set("Cookie", c1)
      .set("x-csrf-token", csrf1);
    expect(badOriginSync.status).toBe(403);

    const noTokenSync = await request(noTokenApp)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", c1)
      .set("x-csrf-token", csrf1);
    expect(noTokenSync.status).toBe(503);
    expect(ApiErrorSchema.parse(noTokenSync.body).error.code).toBe(
      "GITHUB_NOT_CONFIGURED",
    );

    // Configured client returning raw upstream error text + rate limit check + log redaction
    const upstreamLeakMarker = "RAW_UPSTREAM_SENSITIVE_STACK_TRACE_XYZ";
    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, cb) {
        logLines.push(chunk.toString());
        cb();
      },
    });
    const capturedLogger = pino({ level: "info" }, logStream);

    let notifyCount = 0;
    const httpClient = new HttpGithubClient({
      token: fakeToken,
      fetchImpl: async () =>
        new Response(upstreamLeakMarker, { status: 401 }),
    });

    const failApp = buildApp({
      token: fakeToken,
      githubClient: httpClient,
      logger: capturedLogger,
      syncRateLimit: { windowMs: 60_000, limit: 2 },
      siteNotifier: {
        async notifyContentChanged() {
          notifyCount += 1;
        },
      },
    }).app;
    const { cookie: c2, csrfToken: csrf2 } = await loginAsOwner(failApp);

    const failSync = await request(failApp)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", c2)
      .set("x-csrf-token", csrf2);
    expect(failSync.status).toBe(502);
    expect(ApiErrorSchema.parse(failSync.body).error.code).toBe(
      "GITHUB_SYNC_FAILED",
    );
    expect(JSON.stringify(failSync.body)).not.toContain(upstreamLeakMarker);
    expect(JSON.stringify(failSync.body)).not.toContain(fakeToken);
    expect(notifyCount).toBe(0);

    // Check status records lastErrorKind
    const afterFailStatus = await request(failApp)
      .get("/api/github/status")
      .set("Cookie", c2);
    expect(afterFailStatus.status).toBe(200);
    expect(GithubStatusSchema.parse(afterFailStatus.body).lastErrorKind).toBe(
      "unauthorized",
    );

    // Second request hits 502, third hits 429 rate limit
    const secondSync = await request(failApp)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", c2)
      .set("x-csrf-token", csrf2);
    expect(secondSync.status).toBe(502);

    const rateLimited = await request(failApp)
      .post("/api/github/sync")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", c2)
      .set("x-csrf-token", csrf2);
    expect(rateLimited.status).toBe(429);
    expect(ApiErrorSchema.parse(rateLimited.body).error.code).toBe(
      "RATE_LIMITED",
    );

    const logsText = logLines.join("\n");
    expect(logsText).toContain("github.sync.failed");
    expect(logsText).not.toContain(fakeToken);
    expect(logsText).not.toContain(upstreamLeakMarker);
  });
});
