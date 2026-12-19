import type { CookieOptions } from "express";
import type { NodeEnv } from "../config/env.js";

export function getSessionCookieName(nodeEnv: NodeEnv): string {
  return nodeEnv === "production" ? "__Host-session" : "session";
}

export function parseCookies(
  cookieHeader: string | undefined,
): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }

  const parsed: Record<string, string> = {};
  const pairs = cookieHeader.split(";");

  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const name = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }

    try {
      parsed[name] = decodeURIComponent(rawValue);
    } catch {
      parsed[name] = rawValue;
    }
  }

  return parsed;
}

export function getSessionCookieOptions(
  nodeEnv: NodeEnv,
  absoluteHours: number,
): CookieOptions {
  return {
    httpOnly: true,
    secure: nodeEnv === "production",
    sameSite: "strict",
    path: "/",
    maxAge: absoluteHours * 60 * 60 * 1000,
  };
}

export function getClearSessionCookieOptions(nodeEnv: NodeEnv): CookieOptions {
  return {
    httpOnly: true,
    secure: nodeEnv === "production",
    sameSite: "strict",
    path: "/",
  };
}
