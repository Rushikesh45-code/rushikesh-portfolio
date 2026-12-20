import { randomBytes } from "node:crypto";
import path from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  ApiErrorSchema,
  CONTENT_KEYS,
  ContentDocumentResponseSchema,
  ContentResponseSchema,
  ContentRevisionListSchema,
  ContentWriteResponseSchema,
  PortfolioContentSchema,
} from "@portfolio/shared";
import pino from "pino";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryContentStore } from "../src/lib/content-store.js";
import { hashPassword } from "../src/lib/password.js";
import { seedContent } from "../src/lib/seed-content.js";
import { InMemorySessionStore } from "../src/lib/session-store.js";
import { HttpSiteNotifier, type SiteNotifier } from "../src/lib/site-notifier.js";

const silentLogger = pino({ enabled: false });
const CONTENT_DIR = fileURLToPath(
  new URL("../../web/content", import.meta.url),
);

function extractCookiePair(setCookieHeader: string[] | undefined): string {
  const first = setCookieHeader?.[0] ?? "";
  return first.split(";")[0] ?? "";
}

describe("content API & seeding", () => {
  let throwAwayPassword = "";
  let throwAwayHash = "";
  let throwAwaySecret = "";

  beforeAll(async () => {
    throwAwayPassword = randomBytes(18).toString("base64url");
    throwAwayHash = await hashPassword(throwAwayPassword);
    throwAwaySecret = randomBytes(32).toString("hex");
  });

  function buildApp(options: {
    contentStore?: InMemoryContentStore;
    siteNotifier?: SiteNotifier;
    logger?: pino.Logger;
    writeRateLimit?: { windowMs?: number; limit?: number };
    now?: () => number;
  } = {}) {
    const contentStore = options.contentStore ?? new InMemoryContentStore();
    const sessionStore = new InMemorySessionStore();
    const app = createApp({
      logger: options.logger ?? silentLogger,
      contentStore,
      sessionStore,
      siteNotifier: options.siteNotifier,
      now: options.now,
      writeRateLimit: options.writeRateLimit,
      loginBackoffMs: 0,
      env: {
        NODE_ENV: "test",
        OWNER_PASSWORD_HASH: throwAwayHash,
        SESSION_SECRET: throwAwaySecret,
      },
    });
    return { app, contentStore };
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

  it("GET /api/content returns 503 CONTENT_NOT_READY when empty or partially seeded, and 200 after full seeding", async () => {
    const { app, contentStore } = buildApp();

    const emptyRes = await request(app).get("/api/content");
    expect(emptyRes.status).toBe(503);
    expect(emptyRes.headers["cache-control"]).toBe("no-cache");
    expect(ApiErrorSchema.parse(emptyRes.body).error.code).toBe(
      "CONTENT_NOT_READY",
    );

    // Seed only one key -> still 503, never partial data.
    await contentStore.seedIfMissing("technologies", {
      technologies: [{ id: "ts", name: "TypeScript", category: "languages" }],
    });
    const partialRes = await request(app).get("/api/content");
    expect(partialRes.status).toBe(503);
    expect(ApiErrorSchema.parse(partialRes.body).error.code).toBe(
      "CONTENT_NOT_READY",
    );

    // Seed all keys from apps/web/content/*.json (existing "technologies" skipped, rest inserted)
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });

    const readyRes = await request(app).get("/api/content");
    expect(readyRes.status).toBe(200);
    expect(readyRes.headers["cache-control"]).toBe("no-cache");
    const parsed = ContentResponseSchema.parse(readyRes.body);
    expect(parsed.source).toBe("database");
    expect(PortfolioContentSchema.parse(parsed.content)).toBeTruthy();
    for (const key of CONTENT_KEYS) {
      expect(parsed.versions[key]).toBe(1);
    }
  });

  it("enforces owner session, CSRF, and Origin checks on owner content endpoints", async () => {
    const { app, contentStore } = buildApp();
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });

    const noAuthGet = await request(app).get("/api/content/site");
    expect(noAuthGet.status).toBe(401);
    expect(ApiErrorSchema.parse(noAuthGet.body).error.code).toBe(
      "UNAUTHENTICATED",
    );

    const noAuthPut = await request(app)
      .put("/api/content/site")
      .set("Origin", "http://localhost:3000")
      .send({ data: {}, expectedVersion: 1 });
    expect(noAuthPut.status).toBe(401);

    const { cookie, csrfToken } = await loginAsOwner(app);

    const noCsrfPut = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .send({
        data: {
          technologies: [{ id: "go", name: "Go", category: "languages" }],
        },
        expectedVersion: 1,
      });
    expect(noCsrfPut.status).toBe(403);
    expect(ApiErrorSchema.parse(noCsrfPut.body).error.code).toBe("CSRF_FAILED");

    const badOriginPut = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "https://evil.example.com")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "go", name: "Go", category: "languages" }],
        },
        expectedVersion: 1,
      });
    expect(badOriginPut.status).toBe(403);
    expect(ApiErrorSchema.parse(badOriginPut.body).error.code).toBe(
      "BAD_ORIGIN",
    );

    const okGet = await request(app)
      .get("/api/content/technologies")
      .set("Cookie", cookie);
    expect(okGet.status).toBe(200);
    expect(okGet.headers["cache-control"]).toBe("no-store");
    const doc = ContentDocumentResponseSchema.parse(okGet.body);
    expect(doc.key).toBe("technologies");
    expect(doc.version).toBe(1);

    const okPut = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "go", name: "Go", category: "languages" }],
        },
        expectedVersion: 1,
      });
    expect(okPut.status).toBe(200);
    expect(okPut.headers["cache-control"]).toBe("no-store");
    expect(ContentWriteResponseSchema.parse(okPut.body).version).toBe(2);
  });

  it("validates PUT payloads, rejects duplicate ids and unsafe URLs without echoing values, and returns 404/409 appropriately", async () => {
    const { app, contentStore } = buildApp();
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });
    const { cookie, csrfToken } = await loginAsOwner(app);

    // Invalid payload: does not echo submitted field value
    const secretMarker = "never-echo-this-invalid-value-xyz";
    const invalidRes = await request(app)
      .put("/api/content/site")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: { name: secretMarker, socials: [] },
        expectedVersion: 1,
      });
    expect(invalidRes.status).toBe(400);
    const invalidErr = ApiErrorSchema.parse(invalidRes.body);
    expect(invalidErr.error.code).toBe("VALIDATION_FAILED");
    expect(invalidErr.error.details?.length).toBeGreaterThan(0);
    expect(JSON.stringify(invalidRes.body)).not.toContain(secretMarker);

    // Duplicate ids rejected
    const dupRes = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [
            { id: "dup-tech", name: "A", category: "languages" },
            { id: "dup-tech", name: "B", category: "backend" },
          ],
        },
        expectedVersion: 1,
      });
    expect(dupRes.status).toBe(400);
    const dupErr = ApiErrorSchema.parse(dupRes.body);
    expect(dupErr.error.code).toBe("VALIDATION_FAILED");
    expect(
      dupErr.error.details?.some(
        (d) => d.message.includes("id") && d.message.includes("dup-tech"),
      ),
    ).toBe(true);

    // Unsafe javascript: URL rejected
    const xssUrlRes = await request(app)
      .put("/api/content/certificates")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          certificates: [
            {
              id: "cert-1",
              title: "Cert",
              fileUrl: "javascript:alert(1)",
            },
          ],
        },
        expectedVersion: 1,
      });
    expect(xssUrlRes.status).toBe(400);
    expect(ApiErrorSchema.parse(xssUrlRes.body).error.code).toBe(
      "VALIDATION_FAILED",
    );

    // Unknown key -> 404
    const unknownKeyRes = await request(app)
      .put("/api/content/unknown-key")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({ data: {}, expectedVersion: 1 });
    expect(unknownKeyRes.status).toBe(404);
    expect(ApiErrorSchema.parse(unknownKeyRes.body).error.code).toBe(
      "NOT_FOUND",
    );

    // Stale expectedVersion -> 409 VERSION_CONFLICT with currentVersion
    const staleRes = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "node", name: "Node.js", category: "backend" }],
        },
        expectedVersion: 99,
      });
    expect(staleRes.status).toBe(409);
    const staleErr = ApiErrorSchema.parse(staleRes.body);
    expect(staleErr.error.code).toBe("VERSION_CONFLICT");
    expect(staleErr.error.currentVersion).toBe(1);
  });

  it("caps revisions at 20 newest-first and restores linearly as a new re-validated version", async () => {
    let fakeNow = 1_700_000_000_000;
    const { app, contentStore } = buildApp({ now: () => fakeNow });
    await seedContent({
      contentDir: path.resolve(CONTENT_DIR),
      contentStore,
      now: new Date(fakeNow),
    });
    const { cookie, csrfToken } = await loginAsOwner(app);

    // Perform 25 updates -> current version becomes 26, revisions keep 25..6 (cap 20)
    for (let v = 1; v <= 25; v++) {
      fakeNow += 1000;
      const putRes = await request(app)
        .put("/api/content/technologies")
        .set("Origin", "http://localhost:3000")
        .set("Cookie", cookie)
        .set("x-csrf-token", csrfToken)
        .send({
          data: {
            technologies: [
              { id: `tech-v${v + 1}`, name: `Tech ${v + 1}`, category: "tools" },
            ],
          },
          expectedVersion: v,
        });
      expect(putRes.status).toBe(200);
    }

    const revRes = await request(app)
      .get("/api/content/technologies/revisions")
      .set("Cookie", cookie);
    expect(revRes.status).toBe(200);
    const revisions = ContentRevisionListSchema.parse(revRes.body);
    expect(revisions).toHaveLength(20);
    expect(revisions[0]?.version).toBe(25);
    expect(revisions[19]?.version).toBe(6);

    // Stale expectedVersion on restore -> 409
    const conflictRestore = await request(app)
      .post("/api/content/technologies/restore")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({ version: 20, expectedVersion: 10 });
    expect(conflictRestore.status).toBe(409);
    expect(ApiErrorSchema.parse(conflictRestore.body).error.currentVersion).toBe(
      26,
    );

    // Valid restore of version 20 -> becomes version 27
    const restoreRes = await request(app)
      .post("/api/content/technologies/restore")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({ version: 20, expectedVersion: 26 });
    expect(restoreRes.status).toBe(200);
    expect(ContentWriteResponseSchema.parse(restoreRes.body).version).toBe(27);

    const currentAfter = await request(app)
      .get("/api/content/technologies")
      .set("Cookie", cookie);
    expect(currentAfter.status).toBe(200);
    expect(currentAfter.body.data).toEqual({
      technologies: [
        { id: "tech-v20", name: "Tech 20", category: "tools" },
      ],
    });
  });

  it("seedContent inserts missing keys, skips existing, and overwrites with revision when force is true", async () => {
    const contentStore = new InMemoryContentStore();

    const firstPass = await seedContent({
      contentDir: path.resolve(CONTENT_DIR),
      contentStore,
    });
    expect(firstPass.every((entry) => entry.action === "inserted")).toBe(true);

    const secondPass = await seedContent({
      contentDir: path.resolve(CONTENT_DIR),
      contentStore,
    });
    expect(
      secondPass.every((entry) => entry.action === "skipped (already exists)"),
    ).toBe(true);

    const forcePass = await seedContent({
      contentDir: path.resolve(CONTENT_DIR),
      contentStore,
      force: true,
    });
    expect(forcePass.every((entry) => entry.action === "overwritten")).toBe(
      true,
    );

    const siteDoc = await contentStore.get("site");
    expect(siteDoc?.version).toBe(2);
    const siteRevs = await contentStore.listRevisions("site");
    expect(siteRevs).toHaveLength(1);
    expect(siteRevs[0]?.version).toBe(1);
  });

  it("rate limits writes with 429 RATE_LIMITED envelope", async () => {
    const { app, contentStore } = buildApp({
      writeRateLimit: { windowMs: 60_000, limit: 2 },
    });
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });
    const { cookie, csrfToken } = await loginAsOwner(app);

    for (let v = 1; v <= 2; v++) {
      const res = await request(app)
        .put("/api/content/technologies")
        .set("Origin", "http://localhost:3000")
        .set("Cookie", cookie)
        .set("x-csrf-token", csrfToken)
        .send({
          data: {
            technologies: [{ id: `t${v}`, name: `T${v}`, category: "tools" }],
          },
          expectedVersion: v,
        });
      expect(res.status).toBe(200);
    }

    const limited = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "t3", name: "T3", category: "tools" }],
        },
        expectedVersion: 3,
      });
    expect(limited.status).toBe(429);
    expect(ApiErrorSchema.parse(limited.body).error.code).toBe("RATE_LIMITED");
  });

  it("preserves empty objects inside stored content data across write, read, and revision round trips", async () => {
    const contentStore = new InMemoryContentStore();
    await contentStore.seedIfMissing("site", { emptyNested: {}, nested: { innerEmpty: {} } });

    const initial = await contentStore.get("site");
    expect(initial?.data).toEqual({ emptyNested: {}, nested: { innerEmpty: {} } });

    const replaced = await contentStore.replace(
      "site",
      { updatedEmpty: {} },
      1,
    );
    expect(replaced.ok).toBe(true);

    const afterRead = await contentStore.get("site");
    expect(afterRead?.data).toEqual({ updatedEmpty: {} });

    const prevRev = await contentStore.getRevision("site", 1);
    expect(prevRev?.data).toEqual({ emptyNested: {}, nested: { innerEmpty: {} } });
  });

  it("notifies site once on successful PUT and restore, never on error responses, and never leaks secret/URL to logs", async () => {
    let notifyCount = 0;
    const recordingNotifier: SiteNotifier = {
      async notifyContentChanged() {
        notifyCount += 1;
      },
    };

    const { app, contentStore } = buildApp({ siteNotifier: recordingNotifier });
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });

    // 401 unauthenticated -> not called
    const unauthRes = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .send({ data: { technologies: [] }, expectedVersion: 1 });
    expect(unauthRes.status).toBe(401);
    expect(notifyCount).toBe(0);

    const { cookie, csrfToken } = await loginAsOwner(app);

    // 403 missing CSRF -> not called
    const csrfRes = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .send({ data: { technologies: [] }, expectedVersion: 1 });
    expect(csrfRes.status).toBe(403);
    expect(notifyCount).toBe(0);

    // 400 validation failure -> not called
    const badRes = await request(app)
      .put("/api/content/site")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({ data: { name: "" }, expectedVersion: 1 });
    expect(badRes.status).toBe(400);
    expect(notifyCount).toBe(0);

    // 404 unknown key -> not called
    const missingRes = await request(app)
      .put("/api/content/nonexistent")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({ data: {}, expectedVersion: 1 });
    expect(missingRes.status).toBe(404);
    expect(notifyCount).toBe(0);

    // 409 version conflict -> not called
    const conflictRes = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "go", name: "Go", category: "languages" }],
        },
        expectedVersion: 99,
      });
    expect(conflictRes.status).toBe(409);
    expect(notifyCount).toBe(0);

    // Successful PUT -> called once
    const okPut = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "go", name: "Go", category: "languages" }],
        },
        expectedVersion: 1,
      });
    expect(okPut.status).toBe(200);
    expect(notifyCount).toBe(1);

    // Successful POST restore -> called once more (total 2)
    const okRestore = await request(app)
      .post("/api/content/technologies/restore")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({ version: 1, expectedVersion: 2 });
    expect(okRestore.status).toBe(200);
    expect(notifyCount).toBe(2);
  });

  it("does not fail content write or log secrets/URLs when the site notifier fails", async () => {
    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });
    const capturedLogger = pino({ level: "info" }, logStream);

    const secretMarker = `secret-${randomBytes(24).toString("hex")}`;
    const originMarker = "https://private-revalidate-host.example.invalid";

    const failingHttpNotifier = new HttpSiteNotifier({
      siteOrigin: originMarker,
      revalidateSecret: secretMarker,
      logger: capturedLogger,
      fetchImpl: async () =>
        new Response("Forbidden", { status: 502 }),
    });

    const { app, contentStore } = buildApp({
      siteNotifier: failingHttpNotifier,
      logger: capturedLogger,
    });
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });
    const { cookie, csrfToken } = await loginAsOwner(app);

    const putRes = await request(app)
      .put("/api/content/technologies")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          technologies: [{ id: "go", name: "Go", category: "languages" }],
        },
        expectedVersion: 1,
      });

    expect(putRes.status).toBe(200);
    expect(ContentWriteResponseSchema.parse(putRes.body).version).toBe(2);

    // Wait a tick for fire-and-forget notification promise to settle.
    await new Promise((resolve) => setTimeout(resolve, 25));

    // Also test rejected fetch exception logging.
    const errorNotifier = new HttpSiteNotifier({
      siteOrigin: originMarker,
      revalidateSecret: secretMarker,
      logger: capturedLogger,
      fetchImpl: async () => {
        throw new TypeError(`fetch failed for ${originMarker}/revalidate`);
      },
    });
    await errorNotifier.notifyContentChanged();

    const joinedLogs = logLines.join("\n");
    expect(joinedLogs).toContain("content.revalidate.failed");
    expect(joinedLogs).toContain("502");
    expect(joinedLogs).toContain("TypeError");
    expect(joinedLogs).not.toContain(secretMarker);
    expect(joinedLogs).not.toContain(originMarker);
  });

  it("accepts legacy src images and Drive provider/id images while rejecting images that set both src and id", async () => {
    const { app, contentStore } = buildApp();
    await seedContent({ contentDir: path.resolve(CONTENT_DIR), contentStore });
    const { cookie, csrfToken } = await loginAsOwner(app);

    const oldShapedPut = await request(app)
      .put("/api/content/projects")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          projects: [
            {
              id: "legacy-proj",
              slug: "legacy-proj",
              title: "Legacy Project",
              summary: "Uses legacy src media image.",
              tags: ["Python"],
              featured: true,
              media: [
                {
                  type: "image",
                  src: "/screenshots/demo.png",
                  alt: "Legacy screenshot",
                },
              ],
            },
          ],
        },
        expectedVersion: 1,
      });
    expect(oldShapedPut.status).toBe(200);

    const newShapedPut = await request(app)
      .put("/api/content/projects")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          projects: [
            {
              id: "drive-proj",
              slug: "drive-proj",
              title: "Drive Project",
              summary: "Uses Drive image id and video caption.",
              tags: ["Node.js"],
              featured: true,
              media: [
                {
                  type: "image",
                  provider: "drive",
                  id: "1jaoQJ1cN5_sZD8ceLOuJ5B7b3lTg8yc1",
                  alt: "Dashboard screenshot",
                  caption: "Overview screen",
                },
                {
                  type: "video",
                  provider: "youtube",
                  id: "ucjTYSVwFAU",
                  title: "Project walkthrough",
                  caption: "CLI demo",
                },
              ],
            },
          ],
        },
        expectedVersion: 2,
      });
    expect(newShapedPut.status).toBe(200);

    const bothFieldsPut = await request(app)
      .put("/api/content/projects")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", cookie)
      .set("x-csrf-token", csrfToken)
      .send({
        data: {
          projects: [
            {
              id: "bad-proj",
              slug: "bad-proj",
              title: "Bad Media Project",
              summary: "Sets both src and id.",
              tags: ["Go"],
              featured: true,
              media: [
                {
                  type: "image",
                  src: "/screenshots/demo.png",
                  provider: "drive",
                  id: "1jaoQJ1cN5_sZD8ceLOuJ5B7b3lTg8yc1",
                  alt: "Ambiguous image",
                },
              ],
            },
          ],
        },
        expectedVersion: 3,
      });
    expect(bothFieldsPut.status).toBe(400);
    expect(ApiErrorSchema.parse(bothFieldsPut.body).error.code).toBe(
      "VALIDATION_FAILED",
    );
  });
});
