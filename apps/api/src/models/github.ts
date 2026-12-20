import type {
  GithubContributionCalendar,
  GithubPinnedRepo,
} from "@portfolio/shared";
import mongoose, { Schema, type Model } from "mongoose";
import type { Logger } from "pino";

export interface GithubSnapshotDoc {
  _id: string;
  username: string;
  pinned: GithubPinnedRepo[];
  calendar: GithubContributionCalendar;
  syncedAt: Date;
}

const githubSnapshotSchema = new Schema<GithubSnapshotDoc>(
  {
    _id: {
      type: String,
      required: true,
    },
    username: {
      type: String,
      required: true,
    },
    pinned: {
      type: Schema.Types.Mixed,
      required: true,
    },
    calendar: {
      type: Schema.Types.Mixed,
      required: true,
    },
    syncedAt: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
    minimize: false,
  },
);

export const GithubSnapshotModel: Model<GithubSnapshotDoc> =
  (mongoose.models.GithubSnapshot as Model<GithubSnapshotDoc> | undefined) ??
  mongoose.model<GithubSnapshotDoc>("GithubSnapshot", githubSnapshotSchema);

export async function ensureGithubIndexes(logger?: Logger): Promise<void> {
  try {
    await GithubSnapshotModel.createIndexes();
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    logger?.error(
      { errorName },
      "Failed to ensure GithubSnapshot collection indexes",
    );
  }
}
