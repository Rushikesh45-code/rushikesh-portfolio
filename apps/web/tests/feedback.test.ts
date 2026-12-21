import {
  FEEDBACK_RETENTION_DAYS,
  FeedbackSubmitSchema,
} from "@portfolio/shared";
import { describe, expect, it } from "vitest";
import {
  FEEDBACK_PRIVACY_NOTE,
  computeElapsedMs,
  formatFeedbackCounter,
  getFeedbackErrorMessage,
  getFeedbackNotifyLabel,
  isElapsedBelowThreshold,
  mapFeedbackApiDetails,
  validateFeedbackForm,
} from "../src/lib/feedback-utils";

describe("FeedbackSubmitSchema validation", () => {
  it("accepts a trimmed message with optional name and optional email", () => {
    const parsed = FeedbackSubmitSchema.parse({
      message: "  Really clear project architecture notes.  ",
      name: "  Riya  ",
      email: "  riya@example.test ",
      website: "",
      elapsedMs: 3200,
    });

    expect(parsed.message).toBe("Really clear project architecture notes.");
    expect(parsed.name).toBe("Riya");
    expect(parsed.email).toBe("riya@example.test");
  });

  it("treats blank optional name and email strings as undefined", () => {
    const parsed = FeedbackSubmitSchema.parse({
      message: "Nice work on the interactive mountain view.",
      name: "   ",
      email: "",
    });

    expect(parsed.name).toBeUndefined();
    expect(parsed.email).toBeUndefined();
  });

  it("returns humanized messages for short, long, control-char, and malformed email inputs", () => {
    const tooShort = FeedbackSubmitSchema.safeParse({ message: "hi" });
    expect(tooShort.success).toBe(false);
    if (!tooShort.success) {
      expect(tooShort.error.issues[0]?.message).toBe(
        "Please write at least 10 characters.",
      );
    }

    const tooLong = FeedbackSubmitSchema.safeParse({
      message: "a".repeat(1001),
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.message).toBe(
        "That message is too long (max 1000 characters).",
      );
    }

    const badEmail = FeedbackSubmitSchema.safeParse({
      message: "Enough characters for feedback here.",
      email: "not-an-email",
    });
    expect(badEmail.success).toBe(false);
    if (!badEmail.success) {
      expect(badEmail.error.issues[0]?.message).toBe(
        "That email address does not look right.",
      );
    }

    const crlfEmail = FeedbackSubmitSchema.safeParse({
      message: "Enough characters for feedback here.",
      email: "user@example.test\r\nBcc:other@example.test",
    });
    expect(crlfEmail.success).toBe(false);

    const ctrlMessage = FeedbackSubmitSchema.safeParse({
      message: "Valid prefix\u0007bell control char inside message.",
    });
    expect(ctrlMessage.success).toBe(false);

    const newlineTabAllowed = FeedbackSubmitSchema.safeParse({
      message: "Line one\n\tIndented line two looks good.",
    });
    expect(newlineTabAllowed.success).toBe(true);
  });

  it("rejects unknown extra fields", () => {
    const extra = FeedbackSubmitSchema.safeParse({
      message: "Testing strict object keys on submission.",
      extraField: "nope",
    });
    expect(extra.success).toBe(false);
  });
});

describe("feedback form and inbox helpers", () => {
  it("formats character counts consistently", () => {
    expect(formatFeedbackCounter("")).toBe("0 / 1000");
    expect(formatFeedbackCounter("hello world")).toBe("11 / 1000");
    expect(formatFeedbackCounter("  hello world  ")).toBe("15 / 1000");
  });

  it("computes elapsed duration safely and detects too-fast submits", () => {
    expect(computeElapsedMs(1000, 3800)).toBe(2800);
    expect(computeElapsedMs(5000, 3000)).toBe(0);
    expect(isElapsedBelowThreshold(2499)).toBe(true);
    expect(isElapsedBelowThreshold(2500)).toBe(false);
  });

  it("validates form fields client-side before sending", () => {
    const result = validateFeedbackForm({
      message: "short",
      name: "",
      email: "bad",
      website: "",
      elapsedMs: 4000,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.message).toBe(
        "Please write at least 10 characters.",
      );
      expect(result.fieldErrors.email).toBe(
        "That email address does not look right.",
      );
    }
  });

  it("maps API field details and rate-limit error messages calmly", () => {
    expect(
      mapFeedbackApiDetails([
        { path: "message", message: "Please write at least 10 characters." },
      ]),
    ).toEqual({ message: "Please write at least 10 characters." });

    expect(getFeedbackErrorMessage("rate_limited")).toContain(
      "You have sent a few messages recently",
    );
    expect(getFeedbackErrorMessage("timeout")).toContain(
      "Your message is still here",
    );
  });

  it("maps feedback notify statuses to clear owner inbox labels", () => {
    expect(getFeedbackNotifyLabel("sent")).toBe("Emailed");
    expect(getFeedbackNotifyLabel("failed")).toBe("Email failed");
    expect(getFeedbackNotifyLabel("capped")).toBe("Email limit reached");
    expect(getFeedbackNotifyLabel("skipped")).toBe("Email skipped");
  });

  it("builds the privacy retention notice from FEEDBACK_RETENTION_DAYS", () => {
    expect(FEEDBACK_RETENTION_DAYS).toBe(180);
    expect(FEEDBACK_PRIVACY_NOTE).toBe(
      "Your email, if you add one, is used only to reply to you and is visible only to me. Messages are deleted automatically after 180 days, or sooner if you ask.",
    );
  });
});
