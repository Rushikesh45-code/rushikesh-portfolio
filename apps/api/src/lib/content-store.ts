import { CONTENT_KEYS, type ContentKey } from "@portfolio/shared";
import {
  ContentDocumentModel,
  ContentRevisionModel,
} from "../models/content.js";

export const MAX_REVISIONS_PER_KEY = 20;

export interface StoredContentDocument {
  key: ContentKey;
  data: unknown;
  version: number;
  updatedAt: Date;
  updatedBy: string;
}

export interface StoredContentRevision {
  key: ContentKey;
  version: number;
  data: unknown;
  savedAt: Date;
}

export type ReplaceContentResult =
  | { ok: true; document: StoredContentDocument }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "conflict"; currentVersion: number };

export type SeedKeyOutcome = "inserted" | "skipped (already exists)" | "overwritten";

export interface ContentStore {
  get(key: ContentKey): Promise<StoredContentDocument | null>;
  getAll(): Promise<Partial<Record<ContentKey, StoredContentDocument>>>;
  replace(
    key: ContentKey,
    data: unknown,
    expectedVersion: number,
    now?: Date,
  ): Promise<ReplaceContentResult>;
  listRevisions(key: ContentKey): Promise<StoredContentRevision[]>;
  getRevision(
    key: ContentKey,
    version: number,
  ): Promise<StoredContentRevision | null>;
  seedIfMissing(
    key: ContentKey,
    data: unknown,
    options?: { force?: boolean; now?: Date },
  ): Promise<SeedKeyOutcome>;
}

function cloneJson<T>(value: T): T {
  return structuredClone(value);
}

export class MongoContentStore implements ContentStore {
  async get(key: ContentKey): Promise<StoredContentDocument | null> {
    const doc = await ContentDocumentModel.findById(key).lean();
    if (!doc) {
      return null;
    }
    return {
      key,
      data: doc.data,
      version: doc.version,
      updatedAt: new Date(doc.updatedAt),
      updatedBy: doc.updatedBy,
    };
  }

  async getAll(): Promise<Partial<Record<ContentKey, StoredContentDocument>>> {
    const docs = await ContentDocumentModel.find({
      _id: { $in: [...CONTENT_KEYS] },
    }).lean();

    const result: Partial<Record<ContentKey, StoredContentDocument>> = {};
    for (const doc of docs) {
      const key = doc._id as ContentKey;
      result[key] = {
        key,
        data: doc.data,
        version: doc.version,
        updatedAt: new Date(doc.updatedAt),
        updatedBy: doc.updatedBy,
      };
    }
    return result;
  }

  async replace(
    key: ContentKey,
    data: unknown,
    expectedVersion: number,
    now: Date = new Date(),
  ): Promise<ReplaceContentResult> {
    const previous = await ContentDocumentModel.findOneAndUpdate(
      { _id: key, version: expectedVersion },
      {
        $set: {
          data,
          updatedAt: now,
          updatedBy: "owner",
        },
        $inc: { version: 1 },
      },
      { returnDocument: "before" },
    ).lean();

    if (!previous) {
      const current = await ContentDocumentModel.findById(key, {
        version: 1,
      }).lean();
      if (!current) {
        return { ok: false, reason: "not_found" };
      }
      return {
        ok: false,
        reason: "conflict",
        currentVersion: current.version,
      };
    }

    await ContentRevisionModel.create({
      key,
      version: previous.version,
      data: previous.data,
      savedAt: now,
    });

    const staleRevisions = await ContentRevisionModel.find({ key }, { _id: 1 })
      .sort({ version: -1 })
      .skip(MAX_REVISIONS_PER_KEY)
      .lean();

    if (staleRevisions.length > 0) {
      await ContentRevisionModel.deleteMany({
        _id: { $in: staleRevisions.map((item) => item._id) },
      });
    }

    return {
      ok: true,
      document: {
        key,
        data,
        version: previous.version + 1,
        updatedAt: now,
        updatedBy: "owner",
      },
    };
  }

  async listRevisions(key: ContentKey): Promise<StoredContentRevision[]> {
    const docs = await ContentRevisionModel.find({ key })
      .sort({ version: -1 })
      .limit(MAX_REVISIONS_PER_KEY)
      .lean();

    return docs.map((doc) => ({
      key,
      version: doc.version,
      data: doc.data,
      savedAt: new Date(doc.savedAt),
    }));
  }

  async getRevision(
    key: ContentKey,
    version: number,
  ): Promise<StoredContentRevision | null> {
    const doc = await ContentRevisionModel.findOne({ key, version }).lean();
    if (!doc) {
      return null;
    }
    return {
      key,
      version: doc.version,
      data: doc.data,
      savedAt: new Date(doc.savedAt),
    };
  }

  async seedIfMissing(
    key: ContentKey,
    data: unknown,
    options: { force?: boolean; now?: Date } = {},
  ): Promise<SeedKeyOutcome> {
    const now = options.now ?? new Date();
    const existing = await ContentDocumentModel.findById(key, {
      version: 1,
    }).lean();

    if (!existing) {
      await ContentDocumentModel.findOneAndUpdate(
        { _id: key },
        {
          $setOnInsert: {
            _id: key,
            data,
            version: 1,
            updatedAt: now,
            updatedBy: "owner",
          },
        },
        { upsert: true, returnDocument: "after" },
      );
      return "inserted";
    }

    if (!options.force) {
      return "skipped (already exists)";
    }

    const replaced = await this.replace(key, data, existing.version, now);
    if (!replaced.ok) {
      throw new Error(`Failed to overwrite content document "${key}"`);
    }
    return "overwritten";
  }
}

export class InMemoryContentStore implements ContentStore {
  private readonly docs = new Map<ContentKey, StoredContentDocument>();
  private readonly revisions = new Map<ContentKey, StoredContentRevision[]>();

  async get(key: ContentKey): Promise<StoredContentDocument | null> {
    const doc = this.docs.get(key);
    if (!doc) {
      return null;
    }
    return {
      ...doc,
      data: cloneJson(doc.data),
      updatedAt: new Date(doc.updatedAt),
    };
  }

  async getAll(): Promise<Partial<Record<ContentKey, StoredContentDocument>>> {
    const result: Partial<Record<ContentKey, StoredContentDocument>> = {};
    for (const key of CONTENT_KEYS) {
      const doc = await this.get(key);
      if (doc) {
        result[key] = doc;
      }
    }
    return result;
  }

  async replace(
    key: ContentKey,
    data: unknown,
    expectedVersion: number,
    now: Date = new Date(),
  ): Promise<ReplaceContentResult> {
    const current = this.docs.get(key);
    if (!current) {
      return { ok: false, reason: "not_found" };
    }
    if (current.version !== expectedVersion) {
      return {
        ok: false,
        reason: "conflict",
        currentVersion: current.version,
      };
    }

    const existingRevisions = this.revisions.get(key) ?? [];
    existingRevisions.unshift({
      key,
      version: current.version,
      data: cloneJson(current.data),
      savedAt: new Date(now),
    });
    if (existingRevisions.length > MAX_REVISIONS_PER_KEY) {
      existingRevisions.length = MAX_REVISIONS_PER_KEY;
    }
    this.revisions.set(key, existingRevisions);

    const updated: StoredContentDocument = {
      key,
      data: cloneJson(data),
      version: current.version + 1,
      updatedAt: new Date(now),
      updatedBy: "owner",
    };
    this.docs.set(key, updated);

    return {
      ok: true,
      document: {
        ...updated,
        data: cloneJson(updated.data),
        updatedAt: new Date(updated.updatedAt),
      },
    };
  }

  async listRevisions(key: ContentKey): Promise<StoredContentRevision[]> {
    const list = this.revisions.get(key) ?? [];
    return [...list]
      .sort((a, b) => b.version - a.version)
      .slice(0, MAX_REVISIONS_PER_KEY)
      .map((rev) => ({
        ...rev,
        data: cloneJson(rev.data),
        savedAt: new Date(rev.savedAt),
      }));
  }

  async getRevision(
    key: ContentKey,
    version: number,
  ): Promise<StoredContentRevision | null> {
    const list = this.revisions.get(key) ?? [];
    const match = list.find((rev) => rev.version === version);
    if (!match) {
      return null;
    }
    return {
      ...match,
      data: cloneJson(match.data),
      savedAt: new Date(match.savedAt),
    };
  }

  async seedIfMissing(
    key: ContentKey,
    data: unknown,
    options: { force?: boolean; now?: Date } = {},
  ): Promise<SeedKeyOutcome> {
    const now = options.now ?? new Date();
    const existing = this.docs.get(key);

    if (!existing) {
      this.docs.set(key, {
        key,
        data: cloneJson(data),
        version: 1,
        updatedAt: new Date(now),
        updatedBy: "owner",
      });
      return "inserted";
    }

    if (!options.force) {
      return "skipped (already exists)";
    }

    const replaced = await this.replace(
      key,
      data,
      existing.version,
      now,
    );
    if (!replaced.ok) {
      throw new Error(`Failed to overwrite content document "${key}"`);
    }
    return "overwritten";
  }
}
