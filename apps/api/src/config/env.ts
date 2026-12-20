import { randomBytes } from "node:crypto";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const LOG_LEVELS = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
] as const;

const NODE_ENVS = ["development", "test", "production"] as const;

const DEV_DEFAULT_SESSION_SECRET =
  "dev-only-session-secret-change-me-32chars";

export type LogLevel = (typeof LOG_LEVELS)[number];
export type NodeEnv = (typeof NODE_ENVS)[number];

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalSingleOriginSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .refine(
      (value) => {
        if (value.includes("*")) {
          return false;
        }
        try {
          const parsed = new URL(value);
          return (
            (parsed.protocol === "http:" || parsed.protocol === "https:") &&
            parsed.pathname === "/" &&
            !parsed.search &&
            !parsed.hash
          );
        } catch {
          return false;
        }
      },
      {
        error:
          "Must be a single http(s) origin without path, query, hash, or wildcard",
      },
    )
    .transform((value) => new URL(value).origin)
    .optional(),
);

const RawEnvSchema = z
  .object({
    NODE_ENV: z.preprocess(
      emptyToUndefined,
      z.enum(NODE_ENVS).default("development"),
    ),
    PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(65535).default(4000),
    ),
    LOG_LEVEL: z.preprocess(
      emptyToUndefined,
      z.enum(LOG_LEVELS).optional(),
    ),
    MONGODB_URI: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).optional(),
    ),
    TRUST_PROXY: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).default(1),
    ),
    ALLOWED_ORIGIN: optionalSingleOriginSchema,
    OWNER_PASSWORD_HASH: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .refine((value) => value.startsWith("$argon2id$"), {
          error: "Must be an Argon2id PHC string starting with $argon2id$",
        })
        .optional(),
    ),
    SESSION_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    SITE_ORIGIN: optionalSingleOriginSchema,
    REVALIDATE_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    GITHUB_TOKEN: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(20).optional(),
    ),
    GITHUB_USERNAME: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9-]{1,39}$/, {
          error:
            "Must be a valid GitHub username (1-39 letters, numbers, or hyphens)",
        })
        .default("Rushikesh45-code"),
    ),
    GITHUB_SYNC_TTL_MINUTES: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(360),
    ),
    RESEND_API_KEY: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).optional(),
    ),
    NOTIFY_EMAIL_TO: z.preprocess(
      emptyToUndefined,
      z.email().optional(),
    ),
    NOTIFY_EMAIL_FROM: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .min(1)
        .default("Portfolio Feedback <onboarding@resend.dev>"),
    ),
    SESSION_IDLE_MINUTES: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(120),
    ),
    SESSION_ABSOLUTE_HOURS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(24),
    ),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.MONGODB_URI) {
      ctx.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "Required when NODE_ENV is production",
      });
    }

    if (data.NODE_ENV === "production" && data.OWNER_PASSWORD_HASH) {
      if (!data.SESSION_SECRET) {
        ctx.addIssue({
          code: "custom",
          path: ["SESSION_SECRET"],
          message: "Required in production when OWNER_PASSWORD_HASH is set",
        });
      }
      if (!data.SITE_ORIGIN) {
        ctx.addIssue({
          code: "custom",
          path: ["SITE_ORIGIN"],
          message: "Required in production when OWNER_PASSWORD_HASH is set",
        });
      }
    }

    if (data.RESEND_API_KEY && !data.NOTIFY_EMAIL_TO) {
      ctx.addIssue({
        code: "custom",
        path: ["NOTIFY_EMAIL_TO"],
        message: "Required when RESEND_API_KEY is set",
      });
    }
    if (!data.RESEND_API_KEY && data.NOTIFY_EMAIL_TO) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "Required when NOTIFY_EMAIL_TO is set",
      });
    }
  });

export interface Env {
  NODE_ENV: NodeEnv;
  PORT: number;
  LOG_LEVEL: LogLevel;
  MONGODB_URI?: string;
  TRUST_PROXY: number;
  ALLOWED_ORIGIN?: string;
  OWNER_PASSWORD_HASH?: string;
  SESSION_SECRET: string;
  SITE_ORIGIN?: string;
  REVALIDATE_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_USERNAME: string;
  GITHUB_SYNC_TTL_MINUTES: number;
  RESEND_API_KEY?: string;
  NOTIFY_EMAIL_TO?: string;
  NOTIFY_EMAIL_FROM: string;
  SESSION_IDLE_MINUTES: number;
  SESSION_ABSOLUTE_HOURS: number;
}

export function parseEnv(rawEnv: NodeJS.ProcessEnv): Env {
  const result = RawEnvSchema.safeParse(rawEnv);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const key = issue.path.length > 0 ? issue.path.join(".") : "(root)";
        return `  - ${key}: ${issue.message}`;
      })
      .join("\n");

    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  const resolvedLogLevel: LogLevel =
    result.data.LOG_LEVEL ??
    (result.data.NODE_ENV === "development" ? "debug" : "info");

  const resolvedSessionSecret =
    result.data.SESSION_SECRET ??
    (result.data.NODE_ENV === "production"
      ? randomBytes(32).toString("hex")
      : DEV_DEFAULT_SESSION_SECRET);

  return {
    NODE_ENV: result.data.NODE_ENV,
    PORT: result.data.PORT,
    LOG_LEVEL: resolvedLogLevel,
    MONGODB_URI: result.data.MONGODB_URI,
    TRUST_PROXY: result.data.TRUST_PROXY,
    ALLOWED_ORIGIN: result.data.ALLOWED_ORIGIN,
    OWNER_PASSWORD_HASH: result.data.OWNER_PASSWORD_HASH,
    SESSION_SECRET: resolvedSessionSecret,
    SITE_ORIGIN: result.data.SITE_ORIGIN,
    REVALIDATE_SECRET: result.data.REVALIDATE_SECRET,
    GITHUB_TOKEN: result.data.GITHUB_TOKEN,
    GITHUB_USERNAME: result.data.GITHUB_USERNAME,
    GITHUB_SYNC_TTL_MINUTES: result.data.GITHUB_SYNC_TTL_MINUTES,
    RESEND_API_KEY: result.data.RESEND_API_KEY,
    NOTIFY_EMAIL_TO: result.data.NOTIFY_EMAIL_TO,
    NOTIFY_EMAIL_FROM: result.data.NOTIFY_EMAIL_FROM,
    SESSION_IDLE_MINUTES: result.data.SESSION_IDLE_MINUTES,
    SESSION_ABSOLUTE_HOURS: result.data.SESSION_ABSOLUTE_HOURS,
  };
}

export const env: Env = parseEnv(process.env);
