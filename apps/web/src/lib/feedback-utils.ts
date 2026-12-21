import {
  FEEDBACK_RETENTION_DAYS,
  FeedbackSubmitSchema,
  type ApiErrorDetail,
  type FeedbackNotifyStatus,
  type FeedbackSubmitData,
} from "@portfolio/shared";
import type { ApiErrorKind } from "@/lib/api-client";

export const FEEDBACK_MESSAGE_MAX = 1000;
export const FEEDBACK_MIN_ELAPSED_MS = 2500;
export const FEEDBACK_PRIVACY_NOTE = `Your email, if you add one, is used only to reply to you and is visible only to me. Messages are deleted automatically after ${FEEDBACK_RETENTION_DAYS} days, or sooner if you ask.`;

export interface FeedbackFieldErrors {
  message?: string;
  name?: string;
  email?: string;
}

export function formatFeedbackCounter(message: string): string {
  return `${message.length} / ${FEEDBACK_MESSAGE_MAX}`;
}

export function computeElapsedMs(mountedAtMs: number, nowMs: number): number {
  return Math.max(0, Math.round(nowMs - mountedAtMs));
}

export function isElapsedBelowThreshold(elapsedMs: number): boolean {
  return elapsedMs < FEEDBACK_MIN_ELAPSED_MS;
}

export function mapFeedbackIssuesToFields(
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey | string | number> | string;
    message: string;
  }>,
): FeedbackFieldErrors {
  const fieldErrors: FeedbackFieldErrors = {};
  for (const issue of issues) {
    const key =
      typeof issue.path === "string"
        ? issue.path
        : issue.path.map(String).join(".");
    if (key === "message" && !fieldErrors.message) {
      fieldErrors.message = issue.message;
    } else if (key === "name" && !fieldErrors.name) {
      fieldErrors.name = issue.message;
    } else if (key === "email" && !fieldErrors.email) {
      fieldErrors.email = issue.message;
    }
  }
  return fieldErrors;
}

export function mapFeedbackApiDetails(
  details: readonly ApiErrorDetail[] | undefined,
): FeedbackFieldErrors {
  if (!details || details.length === 0) {
    return {};
  }
  return mapFeedbackIssuesToFields(details);
}

export function validateFeedbackForm(input: {
  message: string;
  name: string;
  email: string;
  website?: string;
  elapsedMs?: number;
}):
  | { ok: true; data: FeedbackSubmitData }
  | { ok: false; fieldErrors: FeedbackFieldErrors } {
  const parsed = FeedbackSubmitSchema.safeParse({
    message: input.message,
    name: input.name,
    email: input.email,
    ...(input.website !== undefined ? { website: input.website } : {}),
    ...(input.elapsedMs !== undefined ? { elapsedMs: input.elapsedMs } : {}),
  });

  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: mapFeedbackIssuesToFields(parsed.error.issues),
    };
  }

  return { ok: true, data: parsed.data };
}

export function getFeedbackErrorMessage(kind: ApiErrorKind): string {
  switch (kind) {
    case "rate_limited":
      return "You have sent a few messages recently. Please try again later.";
    case "validation_failed":
      return "Please check the highlighted fields below.";
    default:
      return "Could not send right now. Your message is still here, please try again.";
  }
}

export function getFeedbackNotifyLabel(status: FeedbackNotifyStatus): string {
  switch (status) {
    case "sent":
      return "Emailed";
    case "failed":
      return "Email failed";
    case "capped":
      return "Email limit reached";
    case "skipped":
      return "Email skipped";
  }
}
