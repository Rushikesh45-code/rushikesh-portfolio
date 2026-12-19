import {
  AuthMeResponseSchema,
  LoginRequestSchema,
  type ApiError,
  type AuthMeResponse,
} from "@portfolio/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "pino";
import type { Env } from "../config/env.js";
import {
  getClearSessionCookieOptions,
  getSessionCookieName,
  getSessionCookieOptions,
} from "../lib/cookies.js";
import { verifyPassword } from "../lib/password.js";
import {
  generateCsrfToken,
  generateSessionToken,
  hashSessionToken,
  type SessionStore,
} from "../lib/session-store.js";
import { createCheckOrigin, hasValidCsrf } from "../middleware/auth.js";
import { getRequestId } from "../middleware/request-id.js";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILED_ATTEMPTS_PER_IP = 5;
const GLOBAL_BACKOFF_THRESHOLD = 10;
const DEFAULT_GLOBAL_BACKOFF_MS = 2000;

export class FailedLoginTracker {
  private timestamps: number[] = [];

  private prune(nowMs: number): void {
    const cutoff = nowMs - LOGIN_WINDOW_MS;
    if (this.timestamps.length === 0) {
      return;
    }
    this.timestamps = this.timestamps.filter((ts) => ts >= cutoff);
  }

  isBackoffActive(nowMs: number): boolean {
    this.prune(nowMs);
    return this.timestamps.length >= GLOBAL_BACKOFF_THRESHOLD;
  }

  recordFailure(nowMs: number): void {
    this.prune(nowMs);
    this.timestamps.push(nowMs);
  }
}

export interface AuthRouterDeps {
  env: Env;
  logger: Logger;
  sessionStore: SessionStore;
  now: () => number;
  failedLoginTracker: FailedLoginTracker;
  loginRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  loginBackoffMs?: number;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function noStore(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader("Cache-Control", "no-store");
  next();
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const cookieName = getSessionCookieName(deps.env.NODE_ENV);
  const checkOrigin = createCheckOrigin(deps.env);
  const backoffDelayMs = deps.loginBackoffMs ?? DEFAULT_GLOBAL_BACKOFF_MS;

  const loginRateLimiter = rateLimit({
    windowMs: deps.loginRateLimit?.windowMs ?? LOGIN_WINDOW_MS,
    limit: deps.loginRateLimit?.limit ?? LOGIN_MAX_FAILED_ATTEMPTS_PER_IP,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      const payload: ApiError = {
        error: {
          code: "RATE_LIMITED",
          message: "Too many failed login attempts. Please try again later.",
          requestId: getRequestId(res),
        },
      };
      res.status(429).json(payload);
    },
  });

  router.use("/api/auth", noStore);

  router.post(
    "/api/auth/login",
    checkOrigin,
    loginRateLimiter,
    async (req: Request, res: Response) => {
      const requestId = getRequestId(res);
      const ownerPasswordHash = deps.env.OWNER_PASSWORD_HASH;

      if (!ownerPasswordHash) {
        const payload: ApiError = {
          error: {
            code: "AUTH_NOT_CONFIGURED",
            message: "Owner authentication is not configured",
            requestId,
          },
        };
        res.status(503).json(payload);
        return;
      }

      if (
        backoffDelayMs > 0 &&
        deps.failedLoginTracker.isBackoffActive(deps.now())
      ) {
        await waitMs(backoffDelayMs);
      }

      const parsed = LoginRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        const payload: ApiError = {
          error: {
            code: "BAD_REQUEST",
            message: "Invalid request payload",
            requestId,
          },
        };
        res.status(400).json(payload);
        return;
      }

      // Always run a single Argon2 verify for every validated request to avoid timing hints.
      const isValid = await verifyPassword(
        ownerPasswordHash,
        parsed.data.password,
      );

      if (!isValid) {
        deps.failedLoginTracker.recordFailure(deps.now());
        deps.logger.info({ requestId }, "auth.login.failure");
        const payload: ApiError = {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid credentials",
            requestId,
          },
        };
        res.status(401).json(payload);
        return;
      }

      const rawToken = generateSessionToken();
      const csrfToken = generateCsrfToken();
      const tokenHash = hashSessionToken(rawToken, deps.env.SESSION_SECRET);
      const nowDate = new Date(deps.now());
      const expiresAt = new Date(
        nowDate.getTime() + deps.env.SESSION_ABSOLUTE_HOURS * 3_600_000,
      );
      const userAgent = (req.header("user-agent") ?? "").slice(0, 200);

      await deps.sessionStore.create({
        tokenHash,
        csrfToken,
        createdAt: nowDate,
        lastSeenAt: nowDate,
        expiresAt,
        userAgent,
      });

      res.cookie(
        cookieName,
        rawToken,
        getSessionCookieOptions(deps.env.NODE_ENV, deps.env.SESSION_ABSOLUTE_HOURS),
      );

      deps.logger.info({ requestId }, "auth.login.success");

      const responseBody: AuthMeResponse = AuthMeResponseSchema.parse({
        isOwner: true,
        csrfToken,
      });
      res.status(200).json(responseBody);
    },
  );

  router.post(
    "/api/auth/logout",
    checkOrigin,
    async (req: Request, res: Response) => {
      const requestId = getRequestId(res);

      if (!req.owner) {
        res.clearCookie(
          cookieName,
          getClearSessionCookieOptions(deps.env.NODE_ENV),
        );
        const responseBody: AuthMeResponse = { isOwner: false };
        res.status(200).json(responseBody);
        return;
      }

      if (!hasValidCsrf(req)) {
        const payload: ApiError = {
          error: {
            code: "CSRF_FAILED",
            message: "Invalid or missing CSRF token",
            requestId,
          },
        };
        res.status(403).json(payload);
        return;
      }

      await deps.sessionStore.delete(req.owner.tokenHash);
      deps.logger.info({ requestId }, "auth.logout");

      res.clearCookie(
        cookieName,
        getClearSessionCookieOptions(deps.env.NODE_ENV),
      );
      const responseBody: AuthMeResponse = { isOwner: false };
      res.status(200).json(responseBody);
    },
  );

  router.get("/api/auth/me", (req: Request, res: Response) => {
    if (!req.owner) {
      const responseBody: AuthMeResponse = { isOwner: false };
      res.status(200).json(responseBody);
      return;
    }

    const responseBody: AuthMeResponse = {
      isOwner: true,
      csrfToken: req.owner.csrfToken,
    };
    res.status(200).json(responseBody);
  });

  return router;
}
