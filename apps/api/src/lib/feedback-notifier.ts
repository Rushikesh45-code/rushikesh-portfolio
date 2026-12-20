import type { FeedbackNotifyStatus } from "@portfolio/shared";
import type { Logger } from "pino";
import { z } from "zod";
import type { FeedbackStore } from "./feedback-store.js";

const RESEND_EMAILS_ENDPOINT = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 5_000;
const MAX_EMAILS_PER_UTC_DAY = 20;
const MAX_BODY_MESSAGE_LENGTH = 1500;

export interface FeedbackNotifyInput {
  id: string;
  requestId: string;
  message: string;
  name?: string;
  email?: string;
  createdAt: Date;
}

export interface FeedbackNotifier {
  notify(item: FeedbackNotifyInput): Promise<FeedbackNotifyStatus>;
}

const ValidReplyToSchema = z
  .string()
  .refine((val) => !/[\s\r\n]/.test(val))
  .max(254)
  .pipe(z.email());

export interface ResendFeedbackNotifierOptions {
  apiKey?: string;
  toEmail?: string;
  fromEmail: string;
  feedbackStore: FeedbackStore;
  logger: Logger;
  now?: () => number;
  fetchImpl?: typeof fetch;
}

export class ResendFeedbackNotifier implements FeedbackNotifier {
  private readonly apiKey?: string;
  private readonly toEmail?: string;
  private readonly fromEmail: string;
  private readonly feedbackStore: FeedbackStore;
  private readonly logger: Logger;
  private readonly now: () => number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ResendFeedbackNotifierOptions) {
    this.apiKey = options.apiKey;
    this.toEmail = options.toEmail;
    this.fromEmail = options.fromEmail;
    this.feedbackStore = options.feedbackStore;
    this.logger = options.logger;
    this.now = options.now ?? (() => Date.now());
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async notify(item: FeedbackNotifyInput): Promise<FeedbackNotifyStatus> {
    if (!this.apiKey || !this.toEmail) {
      return "skipped";
    }

    const utcDayStart = new Date(this.now());
    utcDayStart.setUTCHours(0, 0, 0, 0);

    try {
      const sentTodayCount = await this.feedbackStore.countSince(utcDayStart);
      if (sentTodayCount >= MAX_EMAILS_PER_UTC_DAY) {
        return "capped";
      }
    } catch {
      // Proceed to attempt notification if countSince fails unexpectedly.
    }

    const replyToParsed =
      item.email !== undefined
        ? ValidReplyToSchema.safeParse(item.email)
        : null;

    const textBody = [
      `Received: ${item.createdAt.toISOString()}`,
      `From: ${item.name ?? "Anonymous"}`,
      `Email: ${item.email ?? "not provided"}`,
      "",
      item.message.slice(0, MAX_BODY_MESSAGE_LENGTH),
      "",
      "Open the Admin panel on your site to read or delete it.",
    ].join("\n");

    const payload = {
      from: this.fromEmail,
      to: [this.toEmail],
      subject: "New feedback on your portfolio",
      text: textBody,
      ...(replyToParsed?.success ? { reply_to: replyToParsed.data } : {}),
    };

    try {
      const response = await this.fetchImpl(RESEND_EMAILS_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.logger.warn(
          { requestId: item.requestId, statusCode: response.status },
          "feedback.notify.failed",
        );
        return "failed";
      }

      return "sent";
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "UnknownError";
      this.logger.warn(
        { requestId: item.requestId, errorName },
        "feedback.notify.failed",
      );
      return "failed";
    }
  }
}
