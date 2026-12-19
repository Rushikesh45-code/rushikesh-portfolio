import type { ApiError } from "@portfolio/shared";
import type { NextFunction, Request, Response } from "express";
import type { Logger } from "pino";
import { logger as defaultLogger } from "../lib/logger.js";
import { getRequestId } from "./request-id.js";

interface HttpLikeError {
  status?: number;
  statusCode?: number;
  type?: string;
  body?: unknown;
}

function isMalformedJsonError(err: unknown): boolean {
  if (!(err instanceof SyntaxError)) {
    return false;
  }
  const httpErr = err as SyntaxError & HttpLikeError;
  return (
    httpErr.type === "entity.parse.failed" ||
    (httpErr.status === 400 && "body" in httpErr)
  );
}

function isPayloadTooLargeError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }
  const httpErr = err as HttpLikeError;
  return (
    httpErr.type === "entity.too.large" ||
    httpErr.status === 413 ||
    httpErr.statusCode === 413
  );
}

export function createErrorHandler(logger: Logger = defaultLogger) {
  return function errorHandler(
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(res);

    if (isMalformedJsonError(err)) {
      const payload: ApiError = {
        error: {
          code: "BAD_REQUEST",
          message: "Malformed JSON request body",
          requestId,
        },
      };
      res.status(400).json(payload);
      return;
    }

    if (isPayloadTooLargeError(err)) {
      const payload: ApiError = {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Request body exceeds the 100kb limit",
          requestId,
        },
      };
      res.status(413).json(payload);
      return;
    }

    const reqLogger = (req as Request & { log?: Logger }).log ?? logger;
    reqLogger.error({ err, requestId }, "Unhandled request error");

    const payload: ApiError = {
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
        requestId,
      },
    };
    res.status(500).json(payload);
  };
}
