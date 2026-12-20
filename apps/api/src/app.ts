import type { ApiError } from "@portfolio/shared";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { env, type Env } from "./config/env.js";
import { MongoContentStore, type ContentStore } from "./lib/content-store.js";
import { getDbState, pingDb, type DbDependency } from "./lib/db.js";
import {
  ResendFeedbackNotifier,
  type FeedbackNotifier,
} from "./lib/feedback-notifier.js";
import {
  MongoFeedbackStore,
  type FeedbackStore,
} from "./lib/feedback-store.js";
import {
  HttpGithubClient,
  type GithubClient,
} from "./lib/github-client.js";
import {
  MongoGithubStore,
  type GithubStore,
} from "./lib/github-store.js";
import { logger as defaultLogger } from "./lib/logger.js";
import { MongoSessionStore, type SessionStore } from "./lib/session-store.js";
import {
  HttpSiteNotifier,
  NoopSiteNotifier,
  type SiteNotifier,
} from "./lib/site-notifier.js";
import { createAttachSession } from "./middleware/auth.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { getRequestId, requestIdMiddleware } from "./middleware/request-id.js";
import { createAuthRouter, FailedLoginTracker } from "./routes/auth.js";
import { createContentRouter } from "./routes/content.js";
import { createFeedbackRouter } from "./routes/feedback.js";
import { createGithubRouter } from "./routes/github.js";
import { createHealthRouter } from "./routes/health.js";

export interface CreateAppDeps {
  env?: Partial<Env>;
  logger?: Logger;
  db?: DbDependency;
  sessionStore?: SessionStore;
  contentStore?: ContentStore;
  githubStore?: GithubStore;
  githubClient?: GithubClient;
  feedbackStore?: FeedbackStore;
  feedbackNotifier?: FeedbackNotifier;
  siteNotifier?: SiteNotifier;
  now?: () => number;
  rateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  loginRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  writeRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  githubSyncRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  feedbackRateLimit?: {
    windowMs?: number;
    limit?: number;
  };
  feedbackLimits?: {
    maxPerIpDay?: number;
    maxGlobalDay?: number;
  };
  loginBackoffMs?: number;
  failedLoginTracker?: FailedLoginTracker;
  registerTestRoutes?: (app: Express) => void;
}

function createDevCorsMiddleware(allowedOrigin: string) {
  return function devCorsMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    const requestOrigin = req.headers.origin;
    if (requestOrigin === allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,X-Request-Id,X-CSRF-Token",
      );

      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
    }

    next();
  };
}

export function createApp(deps: CreateAppDeps = {}): Express {
  const activeEnv: Env = { ...env, ...deps.env };
  const activeLogger = deps.logger ?? defaultLogger;
  const activeDb: DbDependency = deps.db ?? { getDbState, pingDb };
  const activeSessionStore: SessionStore =
    deps.sessionStore ?? new MongoSessionStore();
  const activeContentStore: ContentStore =
    deps.contentStore ?? new MongoContentStore();
  const activeGithubStore: GithubStore =
    deps.githubStore ?? new MongoGithubStore();
  const activeGithubClient: GithubClient | undefined =
    deps.githubClient ??
    (activeEnv.GITHUB_TOKEN
      ? new HttpGithubClient({ token: activeEnv.GITHUB_TOKEN })
      : undefined);
  const activeNow = deps.now ?? (() => Date.now());
  const activeFeedbackStore: FeedbackStore =
    deps.feedbackStore ?? new MongoFeedbackStore();
  const activeFeedbackNotifier: FeedbackNotifier =
    deps.feedbackNotifier ??
    new ResendFeedbackNotifier({
      apiKey: activeEnv.RESEND_API_KEY,
      toEmail: activeEnv.NOTIFY_EMAIL_TO,
      fromEmail: activeEnv.NOTIFY_EMAIL_FROM,
      feedbackStore: activeFeedbackStore,
      logger: activeLogger,
      now: activeNow,
    });
  const failedLoginTracker =
    deps.failedLoginTracker ?? new FailedLoginTracker();

  if (!activeEnv.OWNER_PASSWORD_HASH) {
    activeLogger.warn("owner auth not configured");
  }

  let activeSiteNotifier: SiteNotifier;
  if (deps.siteNotifier) {
    activeSiteNotifier = deps.siteNotifier;
  } else if (activeEnv.SITE_ORIGIN && activeEnv.REVALIDATE_SECRET) {
    activeSiteNotifier = new HttpSiteNotifier({
      siteOrigin: activeEnv.SITE_ORIGIN,
      revalidateSecret: activeEnv.REVALIDATE_SECRET,
      logger: activeLogger,
    });
  } else {
    activeSiteNotifier = new NoopSiteNotifier();
    activeLogger.info("instant refresh is off");
  }

  const app = express();

  app.set("trust proxy", activeEnv.TRUST_PROXY);
  app.disable("x-powered-by");

  app.use(requestIdMiddleware);

  app.use(
    pinoHttp({
      logger: activeLogger,
      genReqId: (_req, res) => getRequestId(res as Response),
      customProps: (_req, res) => ({
        requestId: getRequestId(res as Response),
      }),
      serializers: {
        req: (req: Request) => ({
          id: (req as Request & { id?: unknown }).id,
          method: req.method,
          url: req.url,
        }),
      },
    }),
  );

  app.use(helmet());

  if (activeEnv.NODE_ENV !== "production" && activeEnv.ALLOWED_ORIGIN) {
    app.use(createDevCorsMiddleware(activeEnv.ALLOWED_ORIGIN));
  }

  app.use(
    rateLimit({
      windowMs: deps.rateLimit?.windowMs ?? 15 * 60 * 1000,
      limit: deps.rateLimit?.limit ?? 300,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) => {
        const payload: ApiError = {
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: "Too many requests, please try again later.",
            requestId: getRequestId(res),
          },
        };
        res.status(429).json(payload);
      },
    }),
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    const contentLengthHeader = req.headers["content-length"];
    const hasBody =
      (typeof contentLengthHeader === "string" &&
        Number(contentLengthHeader) > 0) ||
      req.headers["transfer-encoding"] !== undefined;
    const contentType = req.headers["content-type"];

    if ((hasBody || contentType !== undefined) && !req.is("application/json")) {
      const payload: ApiError = {
        error: {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Content-Type must be application/json",
          requestId: getRequestId(res),
        },
      };
      res.status(415).json(payload);
      return;
    }

    next();
  });

  app.post(
    "/api/feedback",
    express.json({
      limit: "8kb",
      type: "application/json",
    }),
  );

  app.use(
    express.json({
      limit: "100kb",
      type: "application/json",
    }),
  );

  app.use(
    createAttachSession({
      env: activeEnv,
      sessionStore: activeSessionStore,
      now: activeNow,
    }),
  );

  app.use(createHealthRouter(activeDb));
  app.use(
    createContentRouter({
      env: activeEnv,
      logger: activeLogger,
      contentStore: activeContentStore,
      siteNotifier: activeSiteNotifier,
      now: activeNow,
      writeRateLimit: deps.writeRateLimit,
    }),
  );
  app.use(
    createGithubRouter({
      env: activeEnv,
      logger: activeLogger,
      githubStore: activeGithubStore,
      githubClient: activeGithubClient,
      siteNotifier: activeSiteNotifier,
      now: activeNow,
      syncRateLimit: deps.githubSyncRateLimit,
    }),
  );
  app.use(
    createFeedbackRouter({
      env: activeEnv,
      logger: activeLogger,
      feedbackStore: activeFeedbackStore,
      feedbackNotifier: activeFeedbackNotifier,
      now: activeNow,
      feedbackRateLimit: deps.feedbackRateLimit,
      feedbackLimits: deps.feedbackLimits,
    }),
  );
  app.use(
    createAuthRouter({
      env: activeEnv,
      logger: activeLogger,
      sessionStore: activeSessionStore,
      now: activeNow,
      failedLoginTracker,
      loginRateLimit: deps.loginRateLimit,
      loginBackoffMs: deps.loginBackoffMs,
    }),
  );

  if (deps.registerTestRoutes) {
    deps.registerTestRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(activeLogger));

  return app;
}
