import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import {
  ApiErrorSchema,
  FEEDBACK_RETENTION_DAYS,
  FeedbackItemSchema,
  FeedbackListResponseSchema,
  FeedbackSubmitResponseSchema,
} from "@portfolio/shared";
import pino from "pino";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { ResendFeedbackNotifier } from "../src/lib/feedback-notifier.js";
import {
  InMemoryFeedbackStore,
  hashFeedbackIp,
} from "../src/lib/feedback-store.js";
import { hashPassword } from "../src/lib/password.js";
import { InMemorySessionStore } from "../src/lib/session-store.js";
import {
  FEEDBACK_RETENTION_SECONDS,
  FeedbackModel,
  ensureFeedbackIndexes,
} from "../src/models/feedback.js";

const silentLogger = pino({ enabled: false });

function extractCookiePair(setCookieHeader: string[] | undefined): string {
  const first = setCookieHeader?.[0] ?? "";
  return first.split(";")[0] ?? "";
}

describe("feedback API and Resend notifier", () => {
  let throwAwayPassword = "";
  let throwAwayHash = "";
  let throwAwaySecret = "";

  beforeAll(async () => {
    throwAwayPassword = randomBytes(18).toString("base64url");
    throwAwayHash = await hashPassword(throwAwayPassword);
    throwAwaySecret = randomBytes(32).toString("hex");
  });

  function buildFeedbackApp(options: {
    nodeEnv?: "development" | "test" | "production";
    siteOrigin?: string;
    feedbackStore?: InMemoryFeedbackStore;
    feedbackRateLimit?: { windowMs?: number; limit?: number };
    feedbackLimits?: { maxPerIpDay?: number; maxGlobalDay?: number };
    now?: () => number;
    logger?: pino.Logger;
    notifyResult?: "sent" | "failed" | "skipped" | "capped";
  } = {}) {
    const feedbackStore = options.feedbackStore ?? new InMemoryFeedbackStore();
    const sessionStore = new InMemorySessionStore();
    const notifyCalls: Array<{ id: string; message: string; email?: string }> =
      [];
    const notifyResult = options.notifyResult ?? "sent";
    const feedbackNotifier = {
      notify: vi.fn(
        async (input: { id: string; message: string; email?: string }) => {
          notifyCalls.push(input);
          return notifyResult;
        },
      ),
    };
    const nodeEnv = options.nodeEnv ?? "test";

    const app = createApp({
      logger: options.logger ?? silentLogger,
      sessionStore,
      feedbackStore,
      feedbackNotifier,
      feedbackRateLimit: options.feedbackRateLimit ?? {
        windowMs: 60_000,
        limit: 50,
      },
      feedbackLimits: options.feedbackLimits,
      now: options.now,
      loginBackoffMs: 0,
      env: {
        NODE_ENV: nodeEnv,
        OWNER_PASSWORD_HASH: throwAwayHash,
        SESSION_SECRET: throwAwaySecret,
        SITE_ORIGIN:
          options.siteOrigin ??
          (nodeEnv === "production"
            ? "https://portfolio.example.test"
            : undefined),
      },
    });

    return { app, feedbackStore, feedbackNotifier, notifyCalls };
  }

  async function signInOwner(app: ReturnType<typeof createApp>) {
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ password: throwAwayPassword });
    expect(loginRes.status).toBe(200);
    const cookie = extractCookiePair(
      loginRes.headers["set-cookie"] as string[] | undefined,
    );
    const csrfToken = (loginRes.body as { csrfToken: string }).csrfToken;
    return { cookie, csrfToken };
  }

  it("accepts valid visitor feedback, hashes client IP with HMAC-SHA256, and runs notifier", async () => {
    const { app, feedbackStore, notifyCalls } = buildFeedbackApp();

    const res = await request(app)
      .post("/api/feedback")
      .set("X-Forwarded-For", "198.51.100.42")
      .send({
        message: "Clean layout and the interactive heatmap works well.",
        name: "Alex",
        email: "alex@example.test",
        elapsedMs: 4200,
      });

    expect(res.status).toBe(201);
    expect(FeedbackSubmitResponseSchema.parse(res.body)).toEqual({ ok: true });

    // Wait one tick for fire-and-forget notification update.
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(notifyCalls).toHaveLength(1);
    const stored = await feedbackStore.list({ limit: 10 });
    expect(stored.items).toHaveLength(1);
    const entry = stored.items[0]!;
    expect(entry.message).toBe(
      "Clean layout and the interactive heatmap works well.",
    );
    expect(entry.name).toBe("Alex");
    expect(entry.email).toBe("alex@example.test");
    expect(entry.notify).toBe("sent");

    const expectedIpHash = hashFeedbackIp("198.51.100.42", throwAwaySecret);
    expect(expectedIpHash).toMatch(/^[a-f0-9]{32}$/);
    expect(JSON.stringify(entry)).not.toContain("198.51.100.42");
  });

  it("silently discards honeypot and fast-submit bots with 201 without storing or emailing", async () => {
    const { app, feedbackStore, notifyCalls } = buildFeedbackApp();

    const honeyRes = await request(app).post("/api/feedback").send({
      message: "Buy discounted racing helmets online today!",
      website: "https://spam.example.test",
      elapsedMs: 5000,
    });
    expect(honeyRes.status).toBe(201);
    expect(honeyRes.body).toEqual({ ok: true });

    const fastRes = await request(app).post("/api/feedback").send({
      message: "Automated bot submission sent immediately on mount.",
      elapsedMs: 1200,
    });
    expect(fastRes.status).toBe(201);
    expect(fastRes.body).toEqual({ ok: true });

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(notifyCalls).toHaveLength(0);
    const stored = await feedbackStore.list({ limit: 10 });
    expect(stored.items).toHaveLength(0);
  });

  it("rejects invalid payloads and payloads larger than 8kb", async () => {
    const { app } = buildFeedbackApp();

    const shortRes = await request(app).post("/api/feedback").send({
      message: "Too short",
      elapsedMs: 4000,
    });
    expect(shortRes.status).toBe(400);
    expect(ApiErrorSchema.parse(shortRes.body).error.code).toBe(
      "VALIDATION_FAILED",
    );

    const ctrlRes = await request(app).post("/api/feedback").send({
      message: "Hello\u0000 this contains a null byte",
      elapsedMs: 4000,
    });
    expect(ctrlRes.status).toBe(400);

    const hugeRes = await request(app)
      .post("/api/feedback")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ message: "a".repeat(9000), elapsedMs: 4000 }));
    expect(hugeRes.status).toBe(413);
    expect(ApiErrorSchema.parse(hugeRes.body).error.code).toBe(
      "PAYLOAD_TOO_LARGE",
    );
  });

  it("enforces Origin check in production mode when SITE_ORIGIN is set", async () => {
    const { app } = buildFeedbackApp({
      nodeEnv: "production",
      siteOrigin: "https://portfolio.example.test",
    });

    const badOriginRes = await request(app)
      .post("/api/feedback")
      .set("Origin", "https://evil.example.test")
      .send({
        message: "Cross-origin feedback submission attempt.",
        elapsedMs: 5000,
      });
    expect(badOriginRes.status).toBe(403);
    expect(ApiErrorSchema.parse(badOriginRes.body).error.code).toBe("BAD_ORIGIN");

    const okRes = await request(app)
      .post("/api/feedback")
      .set("Origin", "https://portfolio.example.test")
      .send({
        message: "Same-origin feedback submission succeeds cleanly.",
        elapsedMs: 5000,
      });
    expect(okRes.status).toBe(201);
  });

  it("returns 201 silently for duplicate submissions within 10 minutes without storing twice", async () => {
    let nowMs = 1_700_000_000_000;
    const { app, feedbackStore, notifyCalls } = buildFeedbackApp({
      now: () => nowMs,
    });

    const payload = {
      message: "  Hello   Rushikesh, great backend work! ",
      elapsedMs: 3500,
    };
    const first = await request(app)
      .post("/api/feedback")
      .set("X-Forwarded-For", "198.51.100.77")
      .send(payload);
    expect(first.status).toBe(201);

    nowMs += 60_000;
    const second = await request(app)
      .post("/api/feedback")
      .set("X-Forwarded-For", "198.51.100.77")
      .send({
        message: "hello rushikesh, great backend work!",
        elapsedMs: 3500,
      });
    expect(second.status).toBe(201);

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(notifyCalls).toHaveLength(1);
    expect((await feedbackStore.list({ limit: 10 })).items).toHaveLength(1);
  });

  it("enforces short rate limit, per-IP daily cap, and global daily cap", async () => {
    const shortApp = buildFeedbackApp({
      feedbackRateLimit: { windowMs: 60_000, limit: 2 },
    });
    for (let i = 0; i < 2; i += 1) {
      const res = await request(shortApp.app)
        .post("/api/feedback")
        .set("X-Forwarded-For", "198.51.100.10")
        .send({ message: `Feedback message number ${i + 1} here.`, elapsedMs: 3500 });
      expect(res.status).toBe(201);
    }
    const shortBlocked = await request(shortApp.app)
      .post("/api/feedback")
      .set("X-Forwarded-For", "198.51.100.10")
      .send({ message: "Feedback message number 3 blocked.", elapsedMs: 3500 });
    expect(shortBlocked.status).toBe(429);
    expect(ApiErrorSchema.parse(shortBlocked.body).error.code).toBe(
      "RATE_LIMITED",
    );

    const perIpApp = buildFeedbackApp({
      feedbackLimits: { maxPerIpDay: 2, maxGlobalDay: 10 },
    });
    for (let i = 0; i < 2; i += 1) {
      const res = await request(perIpApp.app)
        .post("/api/feedback")
        .set("X-Forwarded-For", "198.51.100.20")
        .send({ message: `Unique per-ip feedback message #${i + 1}`, elapsedMs: 3500 });
      expect(res.status).toBe(201);
    }
    const perIpBlocked = await request(perIpApp.app)
      .post("/api/feedback")
      .set("X-Forwarded-For", "198.51.100.20")
      .send({ message: "Third message today from same IP.", elapsedMs: 3500 });
    expect(perIpBlocked.status).toBe(429);
    expect(ApiErrorSchema.parse(perIpBlocked.body).error.code).toBe(
      "RATE_LIMITED",
    );

    const globalApp = buildFeedbackApp({
      feedbackLimits: { maxPerIpDay: 10, maxGlobalDay: 2 },
    });
    for (let i = 0; i < 2; i += 1) {
      const res = await request(globalApp.app)
        .post("/api/feedback")
        .set("X-Forwarded-For", `198.51.100.${30 + i}`)
        .send({ message: `Unique global feedback entry #${i + 1}`, elapsedMs: 3500 });
      expect(res.status).toBe(201);
    }
    const globalBlocked = await request(globalApp.app)
      .post("/api/feedback")
      .set("X-Forwarded-For", "198.51.100.99")
      .send({ message: "Third global message today hits cap.", elapsedMs: 3500 });
    expect(globalBlocked.status).toBe(429);
    expect(ApiErrorSchema.parse(globalBlocked.body).error.code).toBe(
      "FEEDBACK_BUSY",
    );
  });

  it("never logs raw visitor IP addresses or x-forwarded-for headers", async () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk));
        callback();
      },
    });
    const captureLogger = pino({ level: "info" }, stream);
    const { app } = buildFeedbackApp({ logger: captureLogger });

    const sentinelIp = "203.0.113.244";
    const res = await request(app)
      .post("/api/feedback")
      .set("X-Forwarded-For", sentinelIp)
      .set("User-Agent", "TestSecretAgent/1.0")
      .send({
        message: "Checking that pino request logs strip visitor IP.",
        elapsedMs: 4000,
      });

    expect(res.status).toBe(201);
    const allLogs = chunks.join("\n");
    expect(allLogs).not.toContain(sentinelIp);
    expect(allLogs).not.toContain("TestSecretAgent");
    expect(allLogs).not.toContain("remoteAddress");
  });

  it("protects owner feedback endpoints and supports pagination, read toggle, and delete with CSRF", async () => {
    let nowMs = 1_700_000_000_000;
    const { app } = buildFeedbackApp({ now: () => nowMs });

    const unauthGet = await request(app).get("/api/feedback");
    expect(unauthGet.status).toBe(401);

    for (let i = 1; i <= 3; i += 1) {
      nowMs += 1_000;
      const postRes = await request(app)
        .post("/api/feedback")
        .set("X-Forwarded-For", `198.51.100.${i}`)
        .send({ message: `Owner inbox test feedback entry ${i}.`, elapsedMs: 4000 });
      expect(postRes.status).toBe(201);
    }

    const { cookie, csrfToken } = await signInOwner(app);

    const page1 = await request(app)
      .get("/api/feedback?limit=2")
      .set("Cookie", cookie);
    expect(page1.status).toBe(200);
    const parsedPage1 = FeedbackListResponseSchema.parse(page1.body);
    expect(parsedPage1.unreadCount).toBe(3);
    expect(parsedPage1.items).toHaveLength(2);
    expect(parsedPage1.nextCursor).toBeDefined();

    const page2 = await request(app)
      .get(`/api/feedback?limit=2&cursor=${encodeURIComponent(parsedPage1.nextCursor!)}`)
      .set("Cookie", cookie);
    expect(page2.status).toBe(200);
    const parsedPage2 = FeedbackListResponseSchema.parse(page2.body);
    expect(parsedPage2.items).toHaveLength(1);
    expect(parsedPage2.nextCursor).toBeUndefined();

    const firstId = parsedPage1.items[0]!.id;

    const noCsrfPatch = await request(app)
      .patch(`/api/feedback/${firstId}`)
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .send({ read: true });
    expect(noCsrfPatch.status).toBe(403);
    expect(ApiErrorSchema.parse(noCsrfPatch.body).error.code).toBe(
      "CSRF_FAILED",
    );

    const markRead = await request(app)
      .patch(`/api/feedback/${firstId}`)
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrfToken)
      .send({ read: true });
    expect(markRead.status).toBe(200);
    const updatedRead = FeedbackItemSchema.parse(markRead.body);
    expect(updatedRead.readAt).toBeTruthy();

    const afterReadList = await request(app)
      .get("/api/feedback")
      .set("Cookie", cookie);
    expect(FeedbackListResponseSchema.parse(afterReadList.body).unreadCount).toBe(2);

    const markUnread = await request(app)
      .patch(`/api/feedback/${firstId}`)
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrfToken)
      .send({ read: false });
    expect(markUnread.status).toBe(200);
    expect(FeedbackItemSchema.parse(markUnread.body).readAt).toBeNull();

    const delRes = await request(app)
      .delete(`/api/feedback/${firstId}`)
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrfToken);
    expect(delRes.status).toBe(200);

    const missingPatch = await request(app)
      .patch(`/api/feedback/${firstId}`)
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrfToken)
      .send({ read: true });
    expect(missingPatch.status).toBe(404);
  });

  it("sends Resend email alerts cleanly, handles errors/timeouts, and caps at 20 emails per UTC day", async () => {
    const store = new InMemoryFeedbackStore();
    const skippedNotifier = new ResendFeedbackNotifier({
      fromEmail: "Portfolio Feedback <onboarding@resend.dev>",
      feedbackStore: store,
      logger: silentLogger,
    });
    expect(
      await skippedNotifier.notify({
        id: "fb-1",
        requestId: "req-1",
        message: "Should skip when unconfigured",
        createdAt: new Date("2026-12-20T10:00:00.000Z"),
      }),
    ).toBe("skipped");

    const fetchCalls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const okNotifier = new ResendFeedbackNotifier({
      apiKey: "re_test_fake_key",
      toEmail: "owner@example.test",
      fromEmail: "Portfolio Feedback <onboarding@resend.dev>",
      feedbackStore: store,
      logger: silentLogger,
      now: () => Date.parse("2026-12-20T10:00:00.000Z"),
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url: String(url), init });
        return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
      },
    });

    const longBody = "x".repeat(1600);
    const sentStatus = await okNotifier.notify({
      id: "fb-2",
      requestId: "req-2",
      message: longBody,
      name: "Sam",
      email: "sam@example.test",
      createdAt: new Date("2026-12-20T10:00:00.000Z"),
    });
    expect(sentStatus).toBe("sent");
    expect(fetchCalls).toHaveLength(1);
    const call = fetchCalls[0]!;
    expect(call.url).toBe("https://api.resend.com/emails");
    const parsedBody = JSON.parse(String(call.init?.body)) as Record<
      string,
      unknown
    >;
    expect(parsedBody.to).toEqual(["owner@example.test"]);
    expect(parsedBody.subject).toBe("New feedback on your portfolio");
    expect(parsedBody.reply_to).toBe("sam@example.test");
    expect(parsedBody.html).toBeUndefined();
    expect(String(parsedBody.text)).toContain("From: Sam");
    expect(String(parsedBody.text)).toContain("Email: sam@example.test");
    expect(String(parsedBody.text)).toContain("x".repeat(1500));
    expect(String(parsedBody.text)).not.toContain("x".repeat(1501));

    const failNotifier = new ResendFeedbackNotifier({
      apiKey: "re_test_fake_key",
      toEmail: "owner@example.test",
      fromEmail: "Portfolio Feedback <onboarding@resend.dev>",
      feedbackStore: store,
      logger: silentLogger,
      now: () => Date.parse("2026-12-20T10:00:00.000Z"),
      fetchImpl: async () => new Response("bad gateway", { status: 502 }),
    });
    expect(
      await failNotifier.notify({
        id: "fb-3",
        requestId: "req-3",
        message: "Handles upstream failure safely",
        createdAt: new Date("2026-12-20T10:00:00.000Z"),
      }),
    ).toBe("failed");

    // Seed 20 "sent" items for the current UTC day and verify the 21st is capped.
    for (let i = 0; i < 20; i += 1) {
      await store.create({
        message: `Cap test feedback #${i + 1} with enough length`,
        ipHash: `hash_${i}`,
        notify: "sent",
        createdAt: new Date("2026-12-20T09:00:00.000Z"),
      });
    }

    let cappedFetchCalled = false;
    const cappedNotifier = new ResendFeedbackNotifier({
      apiKey: "re_test_fake_key",
      toEmail: "owner@example.test",
      fromEmail: "Portfolio Feedback <onboarding@resend.dev>",
      feedbackStore: store,
      logger: silentLogger,
      now: () => Date.parse("2026-12-20T10:00:00.000Z"),
      fetchImpl: async () => {
        cappedFetchCalled = true;
        return new Response("{}", { status: 200 });
      },
    });
    expect(
      await cappedNotifier.notify({
        id: "fb-21",
        requestId: "req-21",
        message: "Twenty-first email today must be capped",
        createdAt: new Date("2026-12-20T10:00:00.000Z"),
      }),
    ).toBe("capped");
    expect(cappedFetchCalled).toBe(false);
  });

  it("defines 180-day TTL index on FeedbackModel and reconciles mismatched TTL safely without throwing", async () => {
    expect(FEEDBACK_RETENTION_DAYS).toBe(180);
    expect(FEEDBACK_RETENTION_SECONDS).toBe(180 * 86_400);

    const indexes = FeedbackModel.schema.indexes();
    const ttlEntry = indexes.find(
      ([fields]) =>
        Object.keys(fields).length === 1 &&
        (fields as Record<string, unknown>).createdAt === 1,
    );
    expect(ttlEntry).toBeDefined();
    expect(ttlEntry?.[1]).toMatchObject({
      expireAfterSeconds: FEEDBACK_RETENTION_DAYS * 86_400,
    });

    const command = vi.fn(async () => ({ ok: 1 }));
    const dropIndex = vi.fn(async () => ({}));
    const createIndexes = vi.fn(async () => []);
    await ensureFeedbackIndexes(silentLogger, {
      db: { db: { command } },
      collection: {
        collectionName: "feedbacks",
        indexes: async () => [
          {
            name: "createdAt_1",
            key: { createdAt: 1 },
            expireAfterSeconds: 60,
          },
        ],
        dropIndex,
      },
      createIndexes,
    });
    expect(command).toHaveBeenCalledWith({
      collMod: "feedbacks",
      index: {
        keyPattern: { createdAt: 1 },
        expireAfterSeconds: 180 * 86_400,
      },
    });
    expect(dropIndex).not.toHaveBeenCalled();
    expect(createIndexes).toHaveBeenCalledTimes(1);

    const failingDrop = vi.fn(async () => {});
    const failingCreate = vi.fn(async () => {
      throw new Error("boom");
    });
    const warnSpy = vi.spyOn(silentLogger, "error");
    await expect(
      ensureFeedbackIndexes(silentLogger, {
        db: {
          db: {
            command: async () => {
              throw new Error("collMod unsupported");
            },
          },
        },
        collection: {
          collectionName: "feedbacks",
          indexes: async () => [
            {
              name: "createdAt_1",
              key: { createdAt: 1 },
              expireAfterSeconds: 60,
            },
          ],
          dropIndex: failingDrop,
        },
        createIndexes: failingCreate,
      }),
    ).resolves.toBeUndefined();
    expect(failingDrop).toHaveBeenCalledWith("createdAt_1");
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
