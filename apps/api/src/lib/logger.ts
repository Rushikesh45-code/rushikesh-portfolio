import pino, { type Logger, type LoggerOptions } from "pino";
import { env, type LogLevel, type NodeEnv } from "../config/env.js";

export interface CreateLoggerOptions {
  level?: LogLevel;
  nodeEnv?: NodeEnv;
  enabled?: boolean;
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const level = options.level ?? env.LOG_LEVEL;
  const nodeEnv = options.nodeEnv ?? env.NODE_ENV;

  const loggerOptions: LoggerOptions = {
    level,
    enabled: options.enabled ?? true,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "res.headers['set-cookie']",
        "headers.authorization",
        "headers.cookie",
      ],
      censor: "[Redacted]",
    },
  };

  if (nodeEnv === "development") {
    loggerOptions.transport = {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:standard",
        ignore: "pid,hostname",
      },
    };
  }

  return pino(loggerOptions);
}

export const logger: Logger = createLogger();
