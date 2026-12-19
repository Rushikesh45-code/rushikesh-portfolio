import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const VALID_REQUEST_ID_RE = /^[A-Za-z0-9-_]{1,64}$/;

export function getRequestId(res: Response): string {
  const existing = res.locals.requestId;
  if (typeof existing === "string" && existing.length > 0) {
    return existing;
  }
  return "unknown";
}

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header("x-request-id");
  const requestId =
    typeof incoming === "string" && VALID_REQUEST_ID_RE.test(incoming)
      ? incoming
      : randomUUID();

  res.locals.requestId = requestId;
  (req as Request & { id?: string }).id = requestId;
  res.setHeader("x-request-id", requestId);
  next();
}
