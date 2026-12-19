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
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.MONGODB_URI) {
      ctx.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "Required when NODE_ENV is production",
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

  return {
    NODE_ENV: result.data.NODE_ENV,
    PORT: result.data.PORT,
    LOG_LEVEL: resolvedLogLevel,
    MONGODB_URI: result.data.MONGODB_URI,
    TRUST_PROXY: result.data.TRUST_PROXY,
    ALLOWED_ORIGIN: result.data.ALLOWED_ORIGIN,
  };
}

export const env: Env = parseEnv(process.env);
