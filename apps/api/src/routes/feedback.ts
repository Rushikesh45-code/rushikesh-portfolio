import {
  FeedbackItemSchema,
  FeedbackListResponseSchema,
  FeedbackPatchRequestSchema,
  FeedbackSubmitResponseSchema,
  FeedbackSubmitSchema,
  type ApiError,
  type ApiErrorDetail,
} from "@portfolio/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import type { Env } from "../config/env.js";
import type { FeedbackNotifier } from "../lib/feedback-notifier.js";
import {
  decodeFeedbackCursor,
  hashFeedbackIp,
  hashNormalizedFeedbackMessage,
  type FeedbackStore,
  type StoredFeedbackItem,
} from "../lib/feedback-store.js";
import {
  createCheckOrigin,
  requireCsrf,
  requireOwner,
} from "../middleware/auth.js";
import { getRequestId } from "../middleware/request-id.js";

const SHORT_WINDOW_MS = 10 * 60 * 1000;
const SHORT_MAX_PER_IP = 3;
const DEFAULT_MAX_PER_IP_DAY = 10;
const DEFAULT_MAX_GLOBAL_DAY = 60;
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
const MIN_HUMAN_ELAPSED_MS = 2500;
const MAX_LIST_LIMIT = 50;
const MAX_VALIDATION_DETAILS = 20;

const CALM_RATE_LIMIT_MESSAGE =
  "You have sent a few messages recently. Please try again later.";

export interface FeedbackRouterDeps {
  env: Env;
  logger: Logger;
  feedbackStore: FeedbackStore;
  feedbackNotifier: FeedbackNotifier;
  now: () => number;
  feedbackRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  feedbackLimits?: {
    maxPerIpDay?: number;
    maxGlobalDay?: number;
  };
}

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Cache-Control", "no-store");
  next();
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  extras?: { details?: ApiErrorDetail[] },
): void {
  const payload: ApiError = {
    error: {
      code,
      message,
      requestId: getRequestId(res),
      ...(extras?.details ? { details: extras.details } : {}),
    },
  };
  res.status(status).json(payload);
}

function formatValidationDetails(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): ApiErrorDetail[] {
  return issues.slice(0, MAX_VALIDATION_DETAILS).map((issue) => ({
    path: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
}

function startOfUtcDay(nowMs: number): Date {
  const date = new Date(nowMs);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function serializeFeedbackItem(item: StoredFeedbackItem) {
  return FeedbackItemSchema.parse({
    id: item.id,
    message: item.message,
    ...(item.name !== undefined ? { name: item.name } : {}),
    ...(item.email !== undefined ? { email: item.email } : {}),
    createdAt: item.createdAt.toISOString(),
    readAt: item.readAt ? item.readAt.toISOString() : null,
    notify: item.notify,
  });
}

export function createFeedbackRouter(deps: FeedbackRouterDeps): Router {
  const router = Router();
  const checkOrigin = createCheckOrigin(deps.env);
  const maxPerIpDay =
    deps.feedbackLimits?.maxPerIpDay ?? DEFAULT_MAX_PER_IP_DAY;
  const maxGlobalDay =
    deps.feedbackLimits?.maxGlobalDay ?? DEFAULT_MAX_GLOBAL_DAY;

  // Uses the same Express trust-proxy req.ip key source as loginRateLimiter.
  const submitShortLimiter = rateLimit({
    windowMs: deps.feedbackRateLimit?.windowMs ?? SHORT_WINDOW_MS,
    limit: deps.feedbackRateLimit?.limit ?? SHORT_MAX_PER_IP,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      sendError(res, 429, "RATE_LIMITED", CALM_RATE_LIMIT_MESSAGE);
    },
  });

  router.post(
    "/api/feedback",
    noStore,
    checkOrigin,
    submitShortLimiter,
    async (req: Request, res: Response) => {
      const requestId = getRequestId(res);
      const parsed = FeedbackSubmitSchema.safeParse(req.body);

      if (!parsed.success) {
        sendError(
          res,
          400,
          "VALIDATION_FAILED",
          "Please check your feedback fields.",
          { details: formatValidationDetails(parsed.error.issues) },
        );
        return;
      }

      const { message, name, email, website, elapsedMs } = parsed.data;
      const isHoneypotFilled = Boolean(website && website.trim().length > 0);
      const isTooFast =
        elapsedMs !== undefined && elapsedMs < MIN_HUMAN_ELAPSED_MS;

      if (isHoneypotFilled || isTooFast) {
        deps.logger.info(
          { requestId, status: 201, notify: "skipped" },
          "feedback.submit",
        );
        res.status(201).json(FeedbackSubmitResponseSchema.parse({ ok: true }));
        return;
      }

      const nowMs = deps.now();
      const rawIp = req.ip ?? req.socket.remoteAddress ?? "unknown";
      const ipHash = hashFeedbackIp(rawIp, deps.env.SESSION_SECRET);
      const utcDayStart = startOfUtcDay(nowMs);

      const [ipCountToday, globalCountToday] = await Promise.all([
        deps.feedbackStore.countSinceByIp(ipHash, utcDayStart),
        deps.feedbackStore.countSince(utcDayStart),
      ]);

      if (ipCountToday >= maxPerIpDay) {
        sendError(res, 429, "RATE_LIMITED", CALM_RATE_LIMIT_MESSAGE);
        return;
      }

      if (globalCountToday >= maxGlobalDay) {
        sendError(res, 429, "FEEDBACK_BUSY", CALM_RATE_LIMIT_MESSAGE);
        return;
      }

      const duplicateSince = new Date(nowMs - DUPLICATE_WINDOW_MS);
      const messageHash = hashNormalizedFeedbackMessage(message);
      const isDuplicate = await deps.feedbackStore.findRecentDuplicate(
        ipHash,
        messageHash,
        duplicateSince,
      );

      if (isDuplicate) {
        deps.logger.info(
          { requestId, status: 201, notify: "skipped" },
          "feedback.submit",
        );
        res.status(201).json(FeedbackSubmitResponseSchema.parse({ ok: true }));
        return;
      }

      const created = await deps.feedbackStore.create({
        message,
        ...(name !== undefined ? { name } : {}),
        ...(email !== undefined ? { email } : {}),
        createdAt: new Date(nowMs),
        notify: "skipped",
        ipHash,
      });

      res.status(201).json(FeedbackSubmitResponseSchema.parse({ ok: true }));

      void Promise.resolve()
        .then(() =>
          deps.feedbackNotifier.notify({
            id: created.id,
            requestId,
            message: created.message,
            ...(created.name !== undefined ? { name: created.name } : {}),
            ...(created.email !== undefined ? { email: created.email } : {}),
            createdAt: created.createdAt,
          }),
        )
        .catch((error: unknown) => {
          const errorName =
            error instanceof Error ? error.name : "UnknownError";
          deps.logger.warn(
            { requestId, errorName },
            "feedback.notify.failed",
          );
          return "failed" as const;
        })
        .then(async (notifyStatus) => {
          await deps.feedbackStore
            .setNotify(created.id, notifyStatus)
            .catch(() => {});
          deps.logger.info(
            { requestId, status: 201, notify: notifyStatus },
            "feedback.submit",
          );
        });
    },
  );

  router.get(
    "/api/feedback",
    noStore,
    requireOwner,
    async (req: Request, res: Response) => {
      const rawLimit =
        typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
      const limit = Number.isInteger(rawLimit)
        ? Math.max(1, Math.min(MAX_LIST_LIMIT, rawLimit))
        : MAX_LIST_LIMIT;

      const rawCursor =
        typeof req.query.cursor === "string" && req.query.cursor.trim() !== ""
          ? req.query.cursor.trim()
          : undefined;

      if (rawCursor && !decodeFeedbackCursor(rawCursor)) {
        sendError(res, 400, "BAD_REQUEST", "Invalid pagination cursor.");
        return;
      }

      const [listed, unreadCount] = await Promise.all([
        deps.feedbackStore.list({ limit, cursor: rawCursor }),
        deps.feedbackStore.countUnread(),
      ]);

      const responseBody = FeedbackListResponseSchema.parse({
        items: listed.items.map(serializeFeedbackItem),
        unreadCount,
        ...(listed.nextCursor ? { nextCursor: listed.nextCursor } : {}),
      });
      res.status(200).json(responseBody);
    },
  );

  router.patch(
    "/api/feedback/:id",
    noStore,
    checkOrigin,
    requireOwner,
    requireCsrf,
    async (req: Request, res: Response) => {
      const id = typeof req.params.id === "string" ? req.params.id : "";
      if (!id) {
        sendError(res, 404, "NOT_FOUND", "Feedback item not found");
        return;
      }

      const parsed = FeedbackPatchRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          "VALIDATION_FAILED",
          "Invalid feedback update payload.",
          { details: formatValidationDetails(parsed.error.issues) },
        );
        return;
      }

      const updated = await deps.feedbackStore.setRead(
        id,
        parsed.data.read,
        new Date(deps.now()),
      );
      if (!updated) {
        sendError(res, 404, "NOT_FOUND", "Feedback item not found");
        return;
      }

      res.status(200).json(serializeFeedbackItem(updated));
    },
  );

  router.delete(
    "/api/feedback/:id",
    noStore,
    checkOrigin,
    requireOwner,
    requireCsrf,
    async (req: Request, res: Response) => {
      const id = typeof req.params.id === "string" ? req.params.id : "";
      if (!id) {
        sendError(res, 404, "NOT_FOUND", "Feedback item not found");
        return;
      }

      const deleted = await deps.feedbackStore.delete(id);
      if (!deleted) {
        sendError(res, 404, "NOT_FOUND", "Feedback item not found");
        return;
      }

      res.status(200).json(FeedbackSubmitResponseSchema.parse({ ok: true }));
    },
  );

  return router;
}
