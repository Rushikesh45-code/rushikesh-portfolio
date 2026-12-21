import {
  FEEDBACK_RETENTION_DAYS,
  type FeedbackNotifyStatus,
} from "@portfolio/shared";
import mongoose, { Schema, type Model } from "mongoose";
import type { Logger } from "pino";

export const FEEDBACK_RETENTION_SECONDS = FEEDBACK_RETENTION_DAYS * 86_400;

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
feedbackSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: FEEDBACK_RETENTION_SECONDS },
);

export const FeedbackModel: Model<FeedbackDoc> =
  (mongoose.models.Feedback as Model<FeedbackDoc> | undefined) ??
  mongoose.model<FeedbackDoc>("Feedback", feedbackSchema);

interface ExistingIndexSpec {
  name?: string;
  key?: Record<string, unknown>;
  expireAfterSeconds?: number;
}

export interface FeedbackIndexTarget {
  db?: {
    db?: {
      command: (cmd: Record<string, unknown>) => Promise<unknown>;
    };
  };
  collection: {
    collectionName: string;
    indexes: () => Promise<ExistingIndexSpec[]>;
    dropIndex: (name: string) => Promise<unknown>;
  };
  createIndexes: () => Promise<unknown>;
}

function isCreatedAtAscIndex(index: ExistingIndexSpec): boolean {
  if (!index.key || typeof index.key !== "object") {
    return false;
  }
  const keys = Object.keys(index.key);
  return keys.length === 1 && index.key.createdAt === 1;
}

export async function ensureFeedbackIndexes(
  logger?: Logger,
  model: FeedbackIndexTarget = FeedbackModel,
): Promise<void> {
  try {
    let existingIndexes: ExistingIndexSpec[] = [];
    try {
      existingIndexes = await model.collection.indexes();
    } catch {
      // Collection does not exist yet on first boot; createIndexes will create it.
    }

    const ttlIndex = existingIndexes.find(isCreatedAtAscIndex);
    if (
      ttlIndex &&
      ttlIndex.expireAfterSeconds !== FEEDBACK_RETENTION_SECONDS
    ) {
      let updatedViaCollMod = false;
      const nativeDb = model.db?.db;
      if (ttlIndex.expireAfterSeconds !== undefined && nativeDb) {
        try {
          await nativeDb.command({
            collMod: model.collection.collectionName,
            index: {
              keyPattern: { createdAt: 1 },
              expireAfterSeconds: FEEDBACK_RETENTION_SECONDS,
            },
          });
          updatedViaCollMod = true;
        } catch {
          // Fall back to dropping and recreating that single index below.
        }
      }

      if (!updatedViaCollMod && ttlIndex.name) {
        await model.collection.dropIndex(ttlIndex.name);
      }
    }

    await model.createIndexes();
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    logger?.error(
      { errorName },
      "Failed to ensure Feedback collection indexes",
    );
  }
}
