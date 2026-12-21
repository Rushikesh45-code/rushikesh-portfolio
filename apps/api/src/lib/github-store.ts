import {
  GithubSnapshotSchema,
  type GithubContributionCalendar,
  type GithubPinnedRepo,
} from "@portfolio/shared";
import { GithubSnapshotModel } from "../models/github.js";

export const GITHUB_SNAPSHOT_DOC_ID = "github";

export interface StoredGithubSnapshot {
  username: string;
  pinned: GithubPinnedRepo[];
  calendar: GithubContributionCalendar;
  syncedAt: Date;
}

export interface GithubStore {
  get(): Promise<StoredGithubSnapshot | null>;
  save(snapshot: StoredGithubSnapshot): Promise<StoredGithubSnapshot>;
}

function cloneJson<T>(value: T): T {
  return structuredClone(value);
}

function validateStoredDoc(raw: {
  username: unknown;
  pinned: unknown;
  calendar: unknown;
  syncedAt: Date | string;
}): StoredGithubSnapshot | null {
  const syncedDate =
    raw.syncedAt instanceof Date ? raw.syncedAt : new Date(raw.syncedAt);
  if (Number.isNaN(syncedDate.getTime())) {
    return null;
  }

  const parsed = GithubSnapshotSchema.safeParse({
    username: raw.username,
    pinned: raw.pinned,
    calendar: raw.calendar,
    syncedAt: syncedDate.toISOString(),
  });
  if (!parsed.success) {
    return null;
  }

  return {
    username: parsed.data.username,
    pinned: cloneJson(parsed.data.pinned),
    calendar: cloneJson(parsed.data.calendar),
    syncedAt: syncedDate,
  };
}

export class MongoGithubStore implements GithubStore {
  async get(): Promise<StoredGithubSnapshot | null> {
    const doc = await GithubSnapshotModel.findById(
      GITHUB_SNAPSHOT_DOC_ID,
    ).lean();
    if (!doc) {
      return null;
    }
    return validateStoredDoc(doc);
  }

  async save(snapshot: StoredGithubSnapshot): Promise<StoredGithubSnapshot> {
    const doc = await GithubSnapshotModel.findOneAndUpdate(
      { _id: GITHUB_SNAPSHOT_DOC_ID },
      {
        $set: {
          username: snapshot.username,
          pinned: cloneJson(snapshot.pinned),
          calendar: cloneJson(snapshot.calendar),
          syncedAt: snapshot.syncedAt,
        },
      },
      { upsert: true, returnDocument: "after" },
    ).lean();

    return {
      username: doc.username,
      pinned: cloneJson(doc.pinned),
      calendar: cloneJson(doc.calendar),
      syncedAt: doc.syncedAt,
    };
  }
}

export class InMemoryGithubStore implements GithubStore {
  private current: StoredGithubSnapshot | null = null;

  constructor(initialSnapshot: StoredGithubSnapshot | null = null) {
    if (initialSnapshot) {
      this.current = {
        username: initialSnapshot.username,
        pinned: cloneJson(initialSnapshot.pinned),
        calendar: cloneJson(initialSnapshot.calendar),
        syncedAt: new Date(initialSnapshot.syncedAt.getTime()),
      };
    }
  }

  async get(): Promise<StoredGithubSnapshot | null> {
    if (!this.current) {
      return null;
    }
    return {
      username: this.current.username,
      pinned: cloneJson(this.current.pinned),
      calendar: cloneJson(this.current.calendar),
      syncedAt: new Date(this.current.syncedAt.getTime()),
    };
  }

  async save(snapshot: StoredGithubSnapshot): Promise<StoredGithubSnapshot> {
    this.current = {
      username: snapshot.username,
      pinned: cloneJson(snapshot.pinned),
      calendar: cloneJson(snapshot.calendar),
      syncedAt: new Date(snapshot.syncedAt.getTime()),
    };
    return (await this.get()) as StoredGithubSnapshot;
  }
}
