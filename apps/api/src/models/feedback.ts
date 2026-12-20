import type { FeedbackNotifyStatus } from "@portfolio/shared";
import mongoose, { Schema, type Model } from "mongoose";
import type { Logger } from "pino";

export interface FeedbackDoc {
  message: string;
  name?: string;
  email?: string;
  createdAt: Date;
  readAt?: Date | null;
  notify: FeedbackNotifyStatus;
  ipHash: string;
}

const feedbackSchema = new Schema<FeedbackDoc>(
  {
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    name: {
      type: String,
      required: false,
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      required: false,
      trim: true,
      maxlength: 254,
    },
    createdAt: {
      type: Date,
      required: true,
    },
    readAt: {
      type: Date,
      required: false,
      default: null,
    },
    notify: {
      type: String,
      required: true,
      enum: ["sent", "failed", "skipped", "capped"],
      default: "skipped",
    },
    ipHash: {
      type: String,
      required: true,
      minlength: 32,
      maxlength: 32,
    },
  },
  {
    versionKey: false,
  },
);

feedbackSchema.index({ createdAt: -1, _id: -1 });
feedbackSchema.index({ ipHash: 1, createdAt: -1 });

export const FeedbackModel: Model<FeedbackDoc> =
  (mongoose.models.Feedback as Model<FeedbackDoc> | undefined) ??
  mongoose.model<FeedbackDoc>("Feedback", feedbackSchema);

export async function ensureFeedbackIndexes(logger?: Logger): Promise<void> {
  try {
    await FeedbackModel.createIndexes();
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    logger?.error(
      { errorName },
      "Failed to ensure Feedback collection indexes",
    );
  }
}
