import {
  ApiErrorSchema,
  HealthResponseSchema,
  ReadyResponseSchema,
} from "@portfolio/shared";
import pino from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { DbDependency } from "../src/lib/db.js";

const silentLogger = pino({ enabled: false });

function createTestApp(options: {
  db?: DbDependency;
  rateLimit?: { windowMs?: number; limit?: number };
  registerTestRoutes?: Parameters<typeof createApp>[0] extends infer T
    ? T extends { registerTestRoutes?: infer R }
      ? R
      : never
    : never;
} = {}) {
  return createApp({
    logger: silentLogger,
    db: options.db ?? {
      getDbState: () => "disconnected",
      pingDb: async () => false,
    },
    rateLimit: options.rateLimit,
    registerTestRoutes: options.registerTestRoutes,
  });
}

describe("API foundation", () => {
  it("GET /api/health returns 200 and matches HealthResponseSchema", async () => {
    const app = createTestApp();
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    const parsed = HealthResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("ok");
      expect(parsed.data.uptimeSeconds).toBeGreaterThanOrEqual(0);
    }
  });

  it("GET /api/ready returns 503 when DB is not connected", async () => {
    const app = createTestApp({
      db: {
        getDbState: () => "disconnected",
        pingDb: async () => false,
      },
    });
    const res = await request(app).get("/api/ready");

    expect(res.status).toBe(503);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({
      status: "not_ready",
    });
  });

  it("GET /api/ready returns 503 when DB state is connected but ping fails", async () => {
    const app = createTestApp({
      db: {
        getDbState: () => "connected",
        pingDb: async () => false,
      },
    });
    const res = await request(app).get("/api/ready");

    expect(res.status).toBe(503);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({
      status: "not_ready",
    });
  });

  it("GET /api/ready returns 200 when DB is connected and ping succeeds", async () => {
    const app = createTestApp({
      db: {
        getDbState: () => "connected",
        pingDb: async () => true,
      },
    });
    const res = await request(app).get("/api/ready");

    expect(res.status).toBe(200);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({ status: "ready" });
  });

  it("returns 404 envelope for unknown routes", async () => {
    const app = createTestApp();
    const res = await request(app).get("/api/does-not-exist");

    expect(res.status).toBe(404);
    const parsed = ApiErrorSchema.parse(res.body);
    expect(parsed.error.code).toBe("NOT_FOUND");
    expect(parsed.error.requestId).toBe(res.headers["x-request-id"]);
  });

  it("returns 400 BAD_REQUEST envelope for malformed JSON", async () => {
    const app = createTestApp();
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send('{"broken": ');

    expect(res.status).toBe(400);
    const parsed = ApiErrorSchema.parse(res.body);
    expect(parsed.error.code).toBe("BAD_REQUEST");
  });

  it("returns 500 INTERNAL_ERROR envelope without stack trace when a route throws", async () => {
    const app = createTestApp({
      registerTestRoutes: (instance) => {
        instance.get("/api/test-boom", () => {
          throw new Error("Sensitive internal failure detail");
        });
      },
    });

    const res = await request(app).get("/api/test-boom");

    expect(res.status).toBe(500);
    const parsed = ApiErrorSchema.parse(res.body);
    expect(parsed.error.code).toBe("INTERNAL_ERROR");
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain("Sensitive internal failure detail");
    expect(serialized).not.toContain("at ");
  });

  it("echoes a valid x-request-id and replaces a malicious one", async () => {
    const app = createTestApp();

    const validId = "req_123-abc_XYZ";
    const validRes = await request(app)
      .get("/api/health")
      .set("x-request-id", validId);
    expect(validRes.headers["x-request-id"]).toBe(validId);

    const tooLongId = "a".repeat(65);
    const tooLongRes = await request(app)
      .get("/api/health")
      .set("x-request-id", tooLongId);
    expect(tooLongRes.headers["x-request-id"]).toBeDefined();
    expect(tooLongRes.headers["x-request-id"]).not.toBe(tooLongId);

    const badCharsId = "bad<script>id";
    const badCharsRes = await request(app)
      .get("/api/health")
      .set("x-request-id", badCharsId);
    expect(badCharsRes.headers["x-request-id"]).toBeDefined();
    expect(badCharsRes.headers["x-request-id"]).not.toBe(badCharsId);
  });

  it("returns 429 JSON envelope when global rate limit is exceeded", async () => {
    const app = createTestApp({
      rateLimit: { windowMs: 60_000, limit: 2 },
    });

    const first = await request(app).get("/api/health");
    const second = await request(app).get("/api/health");
    const third = await request(app).get("/api/health");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);

    const parsed = ApiErrorSchema.parse(third.body);
    expect(parsed.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(parsed.error.requestId).toBe(third.headers["x-request-id"]);
  });
});
