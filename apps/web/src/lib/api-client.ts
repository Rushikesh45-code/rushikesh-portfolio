import {
  ApiErrorSchema,
  AuthMeResponseSchema,
  ContentDocumentResponseSchema,
  ContentRestoreRequestSchema,
  ContentRevisionListSchema,
  ContentWriteRequestSchema,
  ContentWriteResponseSchema,
  FeedbackItemSchema,
  FeedbackListResponseSchema,
  FeedbackPatchRequestSchema,
  FeedbackSubmitResponseSchema,
  FeedbackSubmitSchema,
  GithubStatusSchema,
  GithubSyncResponseSchema,
  LoginRequestSchema,
  type ApiErrorDetail,
  type AuthMeResponse,
  type ContentDocumentResponse,
  type ContentKey,
  type ContentRevisionList,
  type ContentWriteResponse,
  type FeedbackItem,
  type FeedbackListResponse,
  type FeedbackSubmitInput,
  type FeedbackSubmitResponse,
  type GithubStatus,
  type GithubSyncResponse,
} from "@portfolio/shared";
import type { ZodType } from "zod";

const REQUEST_TIMEOUT_MS = 60_000;

export type ApiErrorKind =
  | "unauthorized"
  | "rate_limited"
  | "not_configured"
  | "github_sync_failed"
  | "bad_request"
  | "validation_failed"
  | "conflict"
  | "not_found"
  | "network"
  | "timeout"
  | "unexpected";

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      kind: ApiErrorKind;
      details?: ApiErrorDetail[];
      currentVersion?: number;
    };

function mapApiErrorKind(status: number, code: string): ApiErrorKind {
  switch (code) {
    case "INVALID_CREDENTIALS":
    case "UNAUTHENTICATED":
      return "unauthorized";
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED":
    case "FEEDBACK_BUSY":
      return "rate_limited";
    case "AUTH_NOT_CONFIGURED":
    case "GITHUB_NOT_CONFIGURED":
      return "not_configured";
    case "GITHUB_SYNC_FAILED":
      return "github_sync_failed";
    case "VALIDATION_FAILED":
      return "validation_failed";
    case "VERSION_CONFLICT":
      return "conflict";
    case "NOT_FOUND":
      return "not_found";
    case "BAD_REQUEST":
    case "CSRF_FAILED":
    case "BAD_ORIGIN":
      return "bad_request";
  }

  if (status === 401) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status === 503) return "not_configured";
  if (status === 400 || status === 403) return "bad_request";

  return "unexpected";
}

async function requestJson<T>(
  url: string,
  options: {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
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
      details: parsedError.data.error.details,
      currentVersion: parsedError.data.error.currentVersion,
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

export async function getContentDocument(
  key: ContentKey,
): Promise<ApiResult<ContentDocumentResponse>> {
  return requestJson(
    `/api/content/${encodeURIComponent(key)}`,
    { method: "GET" },
    ContentDocumentResponseSchema,
  );
}

export async function putContentDocument(
  key: ContentKey,
  data: unknown,
  expectedVersion: number,
  csrfToken: string,
): Promise<ApiResult<ContentWriteResponse>> {
  const validated = ContentWriteRequestSchema.safeParse({
    data,
    expectedVersion,
  });
  if (!validated.success) {
    return { ok: false, kind: "bad_request" };
  }

  return requestJson(
    `/api/content/${encodeURIComponent(key)}`,
    {
      method: "PUT",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : undefined,
      body: validated.data,
    },
    ContentWriteResponseSchema,
  );
}

export async function listRevisions(
  key: ContentKey,
): Promise<ApiResult<ContentRevisionList>> {
  return requestJson(
    `/api/content/${encodeURIComponent(key)}/revisions`,
    { method: "GET" },
    ContentRevisionListSchema,
  );
}

export async function restoreRevision(
  key: ContentKey,
  version: number,
  expectedVersion: number,
  csrfToken: string,
): Promise<ApiResult<ContentWriteResponse>> {
  const validated = ContentRestoreRequestSchema.safeParse({
    version,
    expectedVersion,
  });
  if (!validated.success) {
    return { ok: false, kind: "bad_request" };
  }

  return requestJson(
    `/api/content/${encodeURIComponent(key)}/restore`,
    {
      method: "POST",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : undefined,
      body: validated.data,
    },
    ContentWriteResponseSchema,
  );
}

export async function getGithubStatus(): Promise<ApiResult<GithubStatus>> {
  return requestJson("/api/github/status", { method: "GET" }, GithubStatusSchema);
}

export async function syncGithub(
  csrfToken: string,
): Promise<ApiResult<GithubSyncResponse>> {
  return requestJson(
    "/api/github/sync",
    {
      method: "POST",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : undefined,
    },
    GithubSyncResponseSchema,
  );
}

export async function submitFeedback(
  input: FeedbackSubmitInput,
): Promise<ApiResult<FeedbackSubmitResponse>> {
  const validated = FeedbackSubmitSchema.safeParse(input);
  if (!validated.success) {
    return {
      ok: false,
      kind: "validation_failed",
      details: validated.error.issues.map((issue) => ({
        path: issue.path.join(".") || "(root)",
        message: issue.message,
      })),
    };
  }

  return requestJson(
    "/api/feedback",
    {
      method: "POST",
      body: input,
    },
    FeedbackSubmitResponseSchema,
  );
}

export async function listFeedback(
  options: { limit?: number; cursor?: string } = {},
): Promise<ApiResult<FeedbackListResponse>> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) {
    params.set("limit", String(options.limit));
  }
  if (options.cursor) {
    params.set("cursor", options.cursor);
  }
  const query = params.toString();
  const url = query ? `/api/feedback?${query}` : "/api/feedback";
  return requestJson(url, { method: "GET" }, FeedbackListResponseSchema);
}

export async function setFeedbackRead(
  id: string,
  read: boolean,
  csrfToken: string,
): Promise<ApiResult<FeedbackItem>> {
  const validated = FeedbackPatchRequestSchema.safeParse({ read });
  if (!validated.success) {
    return { ok: false, kind: "bad_request" };
  }
  return requestJson(
    `/api/feedback/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : undefined,
      body: validated.data,
    },
    FeedbackItemSchema,
  );
}

export async function deleteFeedback(
  id: string,
  csrfToken: string,
): Promise<ApiResult<FeedbackSubmitResponse>> {
  return requestJson(
    `/api/feedback/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : undefined,
    },
    FeedbackSubmitResponseSchema,
  );
}
