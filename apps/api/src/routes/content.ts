import {
  CONTENT_KEYS,
  CONTENT_SCHEMAS,
  ContentDocumentResponseSchema,
  ContentKeySchema,
  ContentResponseSchema,
  ContentRestoreRequestSchema,
  ContentRevisionListSchema,
  ContentWriteRequestSchema,
  ContentWriteResponseSchema,
  PortfolioContentSchema,
  type ApiError,
  type ApiErrorDetail,
  type ContentKey,
  type ContentVersions,
} from "@portfolio/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import type { Env } from "../config/env.js";
import type { ContentStore } from "../lib/content-store.js";
import type { SiteNotifier } from "../lib/site-notifier.js";
import {
  createCheckOrigin,
  requireCsrf,
  requireOwner,
} from "../middleware/auth.js";
import { getRequestId } from "../middleware/request-id.js";

const WRITE_WINDOW_MS = 15 * 60 * 1000;
const WRITE_MAX_REQUESTS = 60;
const MAX_VALIDATION_DETAILS = 20;

export interface ContentRouterDeps {
  env: Env;
  logger: Logger;
  contentStore: ContentStore;
  siteNotifier?: SiteNotifier;
  now: () => number;
  writeRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
}

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Cache-Control", "no-store");
  next();
}

function formatValidationDetails(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): ApiErrorDetail[] {
  return issues.slice(0, MAX_VALIDATION_DETAILS).map((issue) => ({
    path: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  extras?: {
    details?: ApiErrorDetail[];
    currentVersion?: number;
  },
): void {
  const payload: ApiError = {
    error: {
      code,
      message,
      requestId: getRequestId(res),
      ...(extras?.details ? { details: extras.details } : {}),
      ...(extras?.currentVersion !== undefined
        ? { currentVersion: extras.currentVersion }
        : {}),
    },
  };
  res.status(status).json(payload);
}

function parseContentKey(rawKey: string | string[] | undefined): ContentKey | null {
  if (typeof rawKey !== "string") {
    return null;
  }
  const parsed = ContentKeySchema.safeParse(rawKey);
  return parsed.success ? parsed.data : null;
}

export function createContentRouter(deps: ContentRouterDeps): Router {
  const router = Router();
  const checkOrigin = createCheckOrigin(deps.env);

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

  const writeLimiter = rateLimit({
    windowMs: deps.writeRateLimit?.windowMs ?? WRITE_WINDOW_MS,
    limit: deps.writeRateLimit?.limit ?? WRITE_MAX_REQUESTS,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      sendError(
        res,
        429,
        "RATE_LIMITED",
        "Too many write requests. Please try again later.",
      );
    },
  });

  // Public content read endpoint (no auth, revalidate-friendly Cache-Control).
  router.get("/api/content", async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");

    const docs = await deps.contentStore.getAll();
    const validatedDocs: Partial<Record<ContentKey, unknown>> = {};
    const versions: Partial<ContentVersions> = {};

    for (const key of CONTENT_KEYS) {
      const doc = docs[key];
      if (!doc) {
        sendError(
          res,
          503,
          "CONTENT_NOT_READY",
          "Portfolio content is not ready",
        );
        return;
      }

      const parsed = CONTENT_SCHEMAS[key].safeParse(doc.data);
      if (!parsed.success) {
        sendError(
          res,
          503,
          "CONTENT_NOT_READY",
          "Portfolio content is not ready",
        );
        return;
      }

      validatedDocs[key] = parsed.data;
      versions[key] = doc.version;
    }

    const siteData = validatedDocs.site;
    const projectsFile = validatedDocs.projects as
      | { projects: unknown[] }
      | undefined;
    const technologiesFile = validatedDocs.technologies as
      | { technologies: unknown[] }
      | undefined;
    const certificatesFile = validatedDocs.certificates as
      | { certificates: unknown[] }
      | undefined;
    const educationFile = validatedDocs.education as
      | { education: unknown[]; climb: unknown[] }
      | undefined;

    const assembled = PortfolioContentSchema.safeParse({
      site: siteData,
      projects: projectsFile?.projects,
      technologies: technologiesFile?.technologies,
      certificates: certificatesFile?.certificates,
      education: educationFile?.education,
      climb: educationFile?.climb,
    });

    if (!assembled.success) {
      sendError(
        res,
        503,
        "CONTENT_NOT_READY",
        "Portfolio content is not ready",
      );
      return;
    }

    const responseBody = ContentResponseSchema.parse({
      content: assembled.data,
      versions,
      source: "database",
    });

    res.status(200).json(responseBody);
  });

  router.get(
    "/api/content/:key",
    noStore,
    requireOwner,
    async (req: Request, res: Response) => {
      const key = parseContentKey(req.params.key);
      if (!key) {
        sendError(res, 404, "NOT_FOUND", "Content document not found");
        return;
      }

      const doc = await deps.contentStore.get(key);
      if (!doc) {
        sendError(res, 404, "NOT_FOUND", "Content document not found");
        return;
      }

      const responseBody = ContentDocumentResponseSchema.parse({
        key: doc.key,
        data: doc.data,
        version: doc.version,
        updatedAt: doc.updatedAt.toISOString(),
      });
      res.status(200).json(responseBody);
    },
  );

  router.put(
    "/api/content/:key",
    noStore,
    checkOrigin,
    requireOwner,
    requireCsrf,
    writeLimiter,
    async (req: Request, res: Response) => {
      const requestId = getRequestId(res);
      const key = parseContentKey(req.params.key);
      if (!key) {
        sendError(res, 404, "NOT_FOUND", "Content document not found");
        return;
      }

      const envelopeParsed = ContentWriteRequestSchema.safeParse(req.body);
      if (!envelopeParsed.success) {
        sendError(res, 400, "VALIDATION_FAILED", "Invalid request body", {
          details: formatValidationDetails(envelopeParsed.error.issues),
        });
        return;
      }

      const schema = CONTENT_SCHEMAS[key];
      const dataParsed = schema.safeParse(envelopeParsed.data.data);
      if (!dataParsed.success) {
        sendError(
          res,
          400,
          "VALIDATION_FAILED",
          "Content validation failed",
          {
            details: formatValidationDetails(dataParsed.error.issues),
          },
        );
        return;
      }

      const replaced = await deps.contentStore.replace(
        key,
        dataParsed.data,
        envelopeParsed.data.expectedVersion,
        new Date(deps.now()),
      );

      if (!replaced.ok) {
        if (replaced.reason === "not_found") {
          sendError(res, 404, "NOT_FOUND", "Content document not found");
          return;
        }
        sendError(
          res,
          409,
          "VERSION_CONFLICT",
          `Version conflict: current version is ${replaced.currentVersion}`,
          { currentVersion: replaced.currentVersion },
        );
        return;
      }

      deps.logger.info(
        { requestId, key, version: replaced.document.version },
        "content.write",
      );
      triggerSiteRefresh();

      const responseBody = ContentWriteResponseSchema.parse({
        key: replaced.document.key,
        version: replaced.document.version,
        updatedAt: replaced.document.updatedAt.toISOString(),
      });
      res.status(200).json(responseBody);
    },
  );

  router.get(
    "/api/content/:key/revisions",
    noStore,
    requireOwner,
    async (req: Request, res: Response) => {
      const key = parseContentKey(req.params.key);
      if (!key) {
        sendError(res, 404, "NOT_FOUND", "Content document not found");
        return;
      }

      const doc = await deps.contentStore.get(key);
      if (!doc) {
        sendError(res, 404, "NOT_FOUND", "Content document not found");
        return;
      }

      const revisions = await deps.contentStore.listRevisions(key);
      const responseBody = ContentRevisionListSchema.parse(
        revisions.map((rev) => ({
          version: rev.version,
          savedAt: rev.savedAt.toISOString(),
        })),
      );
      res.status(200).json(responseBody);
    },
  );

  router.post(
    "/api/content/:key/restore",
    noStore,
    checkOrigin,
    requireOwner,
    requireCsrf,
    writeLimiter,
    async (req: Request, res: Response) => {
      const requestId = getRequestId(res);
      const key = parseContentKey(req.params.key);
      if (!key) {
        sendError(res, 404, "NOT_FOUND", "Content document not found");
        return;
      }

      const bodyParsed = ContentRestoreRequestSchema.safeParse(req.body);
      if (!bodyParsed.success) {
        sendError(res, 400, "VALIDATION_FAILED", "Invalid restore request", {
          details: formatValidationDetails(bodyParsed.error.issues),
        });
        return;
      }

      const revision = await deps.contentStore.getRevision(
        key,
        bodyParsed.data.version,
      );
      if (!revision) {
        sendError(res, 404, "NOT_FOUND", "Content revision not found");
        return;
      }

      const revalidated = CONTENT_SCHEMAS[key].safeParse(revision.data);
      if (!revalidated.success) {
        sendError(
          res,
          400,
          "VALIDATION_FAILED",
          "Stored revision no longer matches current schema",
          {
            details: formatValidationDetails(revalidated.error.issues),
          },
        );
        return;
      }

      const replaced = await deps.contentStore.replace(
        key,
        revalidated.data,
        bodyParsed.data.expectedVersion,
        new Date(deps.now()),
      );

      if (!replaced.ok) {
        if (replaced.reason === "not_found") {
          sendError(res, 404, "NOT_FOUND", "Content document not found");
          return;
        }
        sendError(
          res,
          409,
          "VERSION_CONFLICT",
          `Version conflict: current version is ${replaced.currentVersion}`,
          { currentVersion: replaced.currentVersion },
        );
        return;
      }

      deps.logger.info(
        { requestId, key, version: replaced.document.version },
        "content.write",
      );
      triggerSiteRefresh();

      const responseBody = ContentWriteResponseSchema.parse({
        key: replaced.document.key,
        version: replaced.document.version,
        updatedAt: replaced.document.updatedAt.toISOString(),
      });
      res.status(200).json(responseBody);
    },
  );

  return router;
}
