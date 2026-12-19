import type { ApiError } from "@portfolio/shared";
import type { Request, Response } from "express";
import { getRequestId } from "./request-id.js";

export function notFoundHandler(_req: Request, res: Response): void {
  const payload: ApiError = {
    error: {
      code: "NOT_FOUND",
      message: "Route not found",
      requestId: getRequestId(res),
    },
  };
  res.status(404).json(payload);
}
