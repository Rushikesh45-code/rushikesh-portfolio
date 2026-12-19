import mongoose, { Schema, type Model } from "mongoose";
import type { Logger } from "pino";

export interface ContentDocumentDoc {
  _id: string;
  data: unknown;
  version: number;
  updatedAt: Date;
  updatedBy: string;
}

export interface ContentRevisionDoc {
  key: string;
  version: number;
  data: unknown;
  savedAt: Date;
}

const contentDocumentSchema = new Schema<ContentDocumentDoc>(
  {
    _id: {
      type: String,
      required: true,
    },
    data: {
      type: Schema.Types.Mixed,
      required: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    updatedAt: {
      type: Date,
      required: true,
    },
    updatedBy: {
      type: String,
      required: true,
      default: "owner",
    },
  },
  {
    versionKey: false,
    minimize: false,
  },
);

const contentRevisionSchema = new Schema<ContentRevisionDoc>(
  {
    key: {
      type: String,
      required: true,
    },
    version: {
      type: Number,
      required: true,
    },
    data: {
      type: Schema.Types.Mixed,
      required: true,
    },
    savedAt: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
    minimize: false,
  },
);

contentRevisionSchema.index({ key: 1, version: -1 });

export const ContentDocumentModel: Model<ContentDocumentDoc> =
  (mongoose.models.ContentDocument as Model<ContentDocumentDoc> | undefined) ??
  mongoose.model<ContentDocumentDoc>("ContentDocument", contentDocumentSchema);

export const ContentRevisionModel: Model<ContentRevisionDoc> =
  (mongoose.models.ContentRevision as Model<ContentRevisionDoc> | undefined) ??
  mongoose.model<ContentRevisionDoc>("ContentRevision", contentRevisionSchema);

export async function ensureContentIndexes(logger?: Logger): Promise<void> {
  try {
    await Promise.all([
      ContentDocumentModel.createIndexes(),
      ContentRevisionModel.createIndexes(),
    ]);
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    logger?.error(
      { errorName },
      "Failed to ensure Content collection indexes",
    );
  }
}
