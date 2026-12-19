import mongoose, { Schema, type Model } from "mongoose";
import type { Logger } from "pino";

export interface SessionDocument {
  tokenHash: string;
  csrfToken: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  userAgent: string;
}

const sessionSchema = new Schema<SessionDocument>(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    csrfToken: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      required: true,
    },
    lastSeenAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    userAgent: {
      type: String,
      required: true,
      default: "",
      maxlength: 200,
    },
  },
  {
    versionKey: false,
  },
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel: Model<SessionDocument> =
  (mongoose.models.Session as Model<SessionDocument> | undefined) ??
  mongoose.model<SessionDocument>("Session", sessionSchema);

export async function ensureSessionIndexes(logger?: Logger): Promise<void> {
  try {
    await SessionModel.createIndexes();
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    logger?.error(
      { errorName },
      "Failed to ensure Session collection indexes",
    );
  }
}
