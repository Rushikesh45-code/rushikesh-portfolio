import type { HealthResponse, ReadyResponse } from "@portfolio/shared";
import { Router, type Request, type Response } from "express";
import type { DbDependency } from "../lib/db.js";

export function createHealthRouter(db: DbDependency): Router {
  const router = Router();

  router.get("/api/health", (_req: Request, res: Response) => {
    const payload: HealthResponse = {
      status: "ok",
      uptimeSeconds: Math.floor(process.uptime()),
    };
    res.status(200).json(payload);
  });

  router.get("/api/ready", async (_req: Request, res: Response) => {
    if (db.getDbState() !== "connected") {
      const payload: ReadyResponse = { status: "not_ready" };
      res.status(503).json(payload);
      return;
    }

    const ok = await db.pingDb();
    if (!ok) {
      const payload: ReadyResponse = { status: "not_ready" };
      res.status(503).json(payload);
      return;
    }

    const payload: ReadyResponse = { status: "ready" };
    res.status(200).json(payload);
  });

  return router;
}
