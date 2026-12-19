import { timingSafeEqual } from "node:crypto";
import type { ApiError } from "@portfolio/shared";
import type { NextFunction, Request, Response } from "express";
import type { Env } from "../config/env.js";
import { getSessionCookieName, parseCookies } from "../lib/cookies.js";
import {
  hashSessionToken,
  type SessionStore,
} from "../lib/session-store.js";
import { getRequestId } from "./request-id.js";

export interface OwnerSessionContext {
  csrfToken: string;
  tokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      owner?: OwnerSessionContext;
    }
  }
}

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const TOUCH_THROTTLE_MS = 60_000;

export interface AuthMiddlewareDeps {
  env: Env;
  sessionStore: SessionStore;
  now: () => number;
}

function sendAuthError(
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

export function createAttachSession(deps: AuthMiddlewareDeps) {
  const cookieName = getSessionCookieName(deps.env.NODE_ENV);
  const idleMs = deps.env.SESSION_IDLE_MINUTES * 60_000;
  const absoluteMs = deps.env.SESSION_ABSOLUTE_HOURS * 3_600_000;

  return async function attachSession(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[cookieName];
      if (!rawToken) {
        next();
        return;
      }

      const tokenHash = hashSessionToken(rawToken, deps.env.SESSION_SECRET);
      const session = await deps.sessionStore.findByTokenHash(tokenHash);
      if (!session) {
        next();
        return;
      }

      const nowMs = deps.now();
      const isAbsoluteExpired =
        nowMs >= session.expiresAt.getTime() ||
        nowMs - session.createdAt.getTime() >= absoluteMs;
      const isIdleExpired = nowMs - session.lastSeenAt.getTime() >= idleMs;

      if (isAbsoluteExpired || isIdleExpired) {
        await deps.sessionStore.delete(tokenHash);
        next();
        return;
      }

      if (nowMs - session.lastSeenAt.getTime() >= TOUCH_THROTTLE_MS) {
        await deps.sessionStore.touch(tokenHash, new Date(nowMs));
      }

      req.owner = {
        csrfToken: session.csrfToken,
        tokenHash,
      };
      next();
    } catch {
      next();
    }
  };
}

export function requireOwner(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.owner) {
    sendAuthError(res, 401, "UNAUTHENTICATED", "Authentication required");
    return;
  }
  next();
}

export function hasValidCsrf(req: Request): boolean {
  if (!req.owner) {
    return false;
  }

  const provided = req.header("x-csrf-token");
  if (!provided) {
    return false;
  }

  const expectedBuf = Buffer.from(req.owner.csrfToken, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  return (
    expectedBuf.length === providedBuf.length &&
    timingSafeEqual(expectedBuf, providedBuf)
  );
}

export function requireCsrf(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (!req.owner) {
    sendAuthError(res, 401, "UNAUTHENTICATED", "Authentication required");
    return;
  }

  if (!hasValidCsrf(req)) {
    sendAuthError(res, 403, "CSRF_FAILED", "Invalid or missing CSRF token");
    return;
  }

  next();
}

export function createCheckOrigin(env: Env) {
  const cookieName = getSessionCookieName(env.NODE_ENV);
  const allowedOrigins = new Set<string>();
  if (env.SITE_ORIGIN) {
    allowedOrigins.add(env.SITE_ORIGIN);
  }
  if (env.NODE_ENV !== "production") {
    allowedOrigins.add("http://localhost:3000");
    if (env.ALLOWED_ORIGIN) {
      allowedOrigins.add(env.ALLOWED_ORIGIN);
    }
  }

  return function checkOrigin(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const originHeader = req.headers.origin;
    if (typeof originHeader === "string") {
      if (!allowedOrigins.has(originHeader)) {
        sendAuthError(res, 403, "BAD_ORIGIN", "Origin not allowed");
        return;
      }
      next();
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const hasSessionCookie = Boolean(cookies[cookieName]);
    if (hasSessionCookie) {
      sendAuthError(res, 403, "BAD_ORIGIN", "Origin header is required");
      return;
    }

    next();
  };
}
