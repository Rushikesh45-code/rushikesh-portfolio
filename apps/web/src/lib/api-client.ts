import {
  ApiErrorSchema,
  AuthMeResponseSchema,
  LoginRequestSchema,
  type AuthMeResponse,
} from "@portfolio/shared";
import type { ZodType } from "zod";

const REQUEST_TIMEOUT_MS = 60_000;

export type ApiErrorKind =
  | "unauthorized"
  | "rate_limited"
  | "not_configured"
  | "bad_request"
  | "network"
  | "timeout"
  | "unexpected";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: ApiErrorKind };

function mapApiErrorKind(status: number, code: string): ApiErrorKind {
  switch (code) {
    case "INVALID_CREDENTIALS":
    case "UNAUTHENTICATED":
      return "unauthorized";
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED":
      return "rate_limited";
    case "AUTH_NOT_CONFIGURED":
      return "not_configured";
    case "BAD_REQUEST":
    case "CSRF_FAILED":
    case "BAD_ORIGIN":
      return "bad_request";
  }

  if (status === 401) return "unauthorized";
  if (status === 429) return "rate_limited";
  if (status === 503) return "not_configured";
  if (status === 400 || status === 403) return "bad_request";

  return "unexpected";
}

async function requestJson<T>(
  url: string,
  options: {
    method: "GET" | "POST";
    body?: unknown;
    headers?: Record<string, string>;
  },
  schema: ZodType<T>,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options.headers,
    };

    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
      method: options.method,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      return { ok: false, kind: "unexpected" };
    }

    if (response.ok) {
      const parsed = schema.safeParse(rawJson);
      if (!parsed.success) {
        return { ok: false, kind: "unexpected" };
      }
      return { ok: true, data: parsed.data };
    }

    const parsedError = ApiErrorSchema.safeParse(rawJson);
    if (!parsedError.success) {
      return { ok: false, kind: "unexpected" };
    }

    return {
      ok: false,
      kind: mapApiErrorKind(response.status, parsedError.data.error.code),
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, kind: "timeout" };
    }
    return { ok: false, kind: "network" };
  } finally {
    clearTimeout(timerId);
  }
}

export async function getMe(): Promise<ApiResult<AuthMeResponse>> {
  return requestJson("/api/auth/me", { method: "GET" }, AuthMeResponseSchema);
}

export async function login(
  password: string,
): Promise<ApiResult<AuthMeResponse>> {
  const validatedRequest = LoginRequestSchema.safeParse({ password });
  if (!validatedRequest.success) {
    return { ok: false, kind: "bad_request" };
  }

  const result = await requestJson(
    "/api/auth/login",
    { method: "POST", body: validatedRequest.data },
    AuthMeResponseSchema,
  );

  if (result.ok && !result.data.isOwner) {
    return { ok: false, kind: "unexpected" };
  }

  return result;
}

export async function logout(
  csrfToken: string,
): Promise<ApiResult<AuthMeResponse>> {
  return requestJson(
    "/api/auth/logout",
    {
      method: "POST",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : undefined,
    },
    AuthMeResponseSchema,
  );
}
