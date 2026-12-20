import {
  GithubPublicResponseSchema,
  GithubStatusSchema,
  GithubSyncResponseSchema,
  type ApiError,
  type GithubErrorKind,
} from "@portfolio/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import type { Env } from "../config/env.js";
import {
  GithubClientError,
  type GithubClient,
} from "../lib/github-client.js";
import type {
  GithubStore,
  StoredGithubSnapshot,
} from "../lib/github-store.js";
import type { SiteNotifier } from "../lib/site-notifier.js";
import {
  createCheckOrigin,
  requireCsrf,
  requireOwner,
} from "../middleware/auth.js";
import { getRequestId } from "../middleware/request-id.js";

const SYNC_WINDOW_MS = 15 * 60 * 1000;
const SYNC_MAX_REQUESTS = 5;
const SYNC_TIMEOUT_MS = 10_000;
const BACKGROUND_REFRESH_FLOOR_MS = 5 * 60 * 1000;

export interface GithubRouterDeps {
  env: Env;
  logger: Logger;
  githubStore: GithubStore;
  githubClient?: GithubClient;
  siteNotifier?: SiteNotifier;
  now: () => number;
  syncRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
}

type SyncOutcome =
  | { ok: true; snapshot: StoredGithubSnapshot }
  | { ok: false; kind: GithubErrorKind };

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Cache-Control", "no-store");
  next();
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  const payload: ApiError = {
    error: {
      code,
      message,
      requestId: getRequestId(res),
    },
  };
  res.status(status).json(payload);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new GithubClientError("network"));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function createGithubRouter(deps: GithubRouterDeps): Router {
  const router = Router();
  const checkOrigin = createCheckOrigin(deps.env);
  const isConfigured = Boolean(deps.env.GITHUB_TOKEN && deps.githubClient);

  let inFlightSync: Promise<SyncOutcome> | null = null;
  let lastBackgroundAttemptAt: number | null = null;
  let lastErrorKind: GithubErrorKind | undefined = undefined;

  const syncLimiter = rateLimit({
    windowMs: deps.syncRateLimit?.windowMs ?? SYNC_WINDOW_MS,
    limit: deps.syncRateLimit?.limit ?? SYNC_MAX_REQUESTS,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      sendError(
        res,
        429,
        "RATE_LIMITED",
        "Too many GitHub sync requests. Please try again later.",
      );
    },
  });

  function triggerSiteRefresh(): void {
    const notifier = deps.siteNotifier;
    if (!notifier) {
      return;
    }
    void Promise.resolve()
      .then(() => notifier.notifyContentChanged())
      .catch((error: unknown) => {
        const errorName =
          error instanceof Error ? error.name : "UnknownError";
        deps.logger.warn({ errorName }, "content.revalidate.failed");
      });
  }

  async function runSync(
    trigger: "initial" | "background" | "manual",
  ): Promise<SyncOutcome> {
    if (!isConfigured || !deps.githubClient) {
      return { ok: false, kind: "bad_response" };
    }

    if (inFlightSync) {
      return inFlightSync;
    }

    const client = deps.githubClient;
    inFlightSync = (async (): Promise<SyncOutcome> => {
      try {
        const fetched = await withTimeout(
          client.fetchProfileData(deps.env.GITHUB_USERNAME),
          SYNC_TIMEOUT_MS,
        );
        const saved = await deps.githubStore.save({
          username: fetched.username,
          pinned: fetched.pinned,
          calendar: fetched.calendar,
          syncedAt: new Date(deps.now()),
        });

        lastErrorKind = undefined;
        deps.logger.info(
          {
            trigger,
            pinnedCount: saved.pinned.length,
            totalContributions: saved.calendar.totalContributions,
          },
          "github.sync.success",
        );

        triggerSiteRefresh();
        return { ok: true, snapshot: saved };
      } catch (error) {
        const kind: GithubErrorKind =
          error instanceof GithubClientError ? error.kind : "bad_response";
        const statusCode =
          error instanceof GithubClientError ? error.statusCode : undefined;

        lastErrorKind = kind;
        deps.logger.warn(
          {
            trigger,
            kind,
            ...(statusCode !== undefined ? { statusCode } : {}),
          },
          "github.sync.failed",
        );
        return { ok: false, kind };
      } finally {
        inFlightSync = null;
      }
    })();

    return inFlightSync;
  }

  router.get("/api/github", async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");

    const stored = await deps.githubStore.get();
    if (!stored) {
      if (!isConfigured) {
        sendError(
          res,
          503,
          "GITHUB_NOT_READY",
          "GitHub activity is not ready",
        );
        return;
      }

      const outcome = await runSync("initial");
      if (!outcome.ok) {
        sendError(
          res,
          503,
          "GITHUB_NOT_READY",
          "GitHub activity is not ready",
        );
        return;
      }

      const body = GithubPublicResponseSchema.parse({
        pinned: outcome.snapshot.pinned,
        calendar: outcome.snapshot.calendar,
        syncedAt: outcome.snapshot.syncedAt.toISOString(),
        stale: false,
      });
      res.status(200).json(body);
      return;
    }

    const ttlMs = deps.env.GITHUB_SYNC_TTL_MINUTES * 60_000;
    const nowMs = deps.now();
    const stale = nowMs - stored.syncedAt.getTime() >= ttlMs;

    if (stale && isConfigured) {
      const canRefreshBackground =
        !inFlightSync &&
        (lastBackgroundAttemptAt === null ||
          nowMs - lastBackgroundAttemptAt >= BACKGROUND_REFRESH_FLOOR_MS);

      if (canRefreshBackground) {
        lastBackgroundAttemptAt = nowMs;
        void runSync("background");
      }
    }

    const body = GithubPublicResponseSchema.parse({
      pinned: stored.pinned,
      calendar: stored.calendar,
      syncedAt: stored.syncedAt.toISOString(),
      stale,
    });
    res.status(200).json(body);
  });

  router.get(
    "/api/github/status",
    noStore,
    requireOwner,
    async (_req: Request, res: Response) => {
      const stored = await deps.githubStore.get();
      const body = GithubStatusSchema.parse({
        configured: isConfigured,
        username: deps.env.GITHUB_USERNAME,
        ...(stored ? { syncedAt: stored.syncedAt.toISOString() } : {}),
        ...(lastErrorKind ? { lastErrorKind } : {}),
      });
      res.status(200).json(body);
    },
  );

  router.post(
    "/api/github/sync",
    noStore,
    checkOrigin,
    requireOwner,
    requireCsrf,
    syncLimiter,
    async (_req: Request, res: Response) => {
      if (!isConfigured) {
        sendError(
          res,
          503,
          "GITHUB_NOT_CONFIGURED",
          "GitHub token is not configured on the server",
        );
        return;
      }

      const outcome = await runSync("manual");
      if (!outcome.ok) {
        sendError(
          res,
          502,
          "GITHUB_SYNC_FAILED",
          `GitHub sync failed (${outcome.kind})`,
        );
        return;
      }

      const body = GithubSyncResponseSchema.parse({
        syncedAt: outcome.snapshot.syncedAt.toISOString(),
        pinnedCount: outcome.snapshot.pinned.length,
        totalContributions: outcome.snapshot.calendar.totalContributions,
      });
      res.status(200).json(body);
    },
  );

  return router;
}
