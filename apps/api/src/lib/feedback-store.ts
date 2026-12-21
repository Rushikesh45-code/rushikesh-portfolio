import { createHash, createHmac, randomUUID } from "node:crypto";
import type { FeedbackNotifyStatus } from "@portfolio/shared";
import mongoose from "mongoose";
import { FeedbackModel } from "../models/feedback.js";

export interface StoredFeedbackItem {
  id: string;
  message: string;
  name?: string;
  email?: string;
  createdAt: Date;
  readAt: Date | null;
  notify: FeedbackNotifyStatus;
  ipHash: string;
}

export interface CreateFeedbackInput {
  message: string;
  name?: string;
  email?: string;
  createdAt: Date;
  notify?: FeedbackNotifyStatus;
  ipHash: string;
}

export interface ListFeedbackResult {
  items: StoredFeedbackItem[];
  nextCursor?: string;
}

export interface FeedbackStore {
  create(input: CreateFeedbackInput): Promise<StoredFeedbackItem>;
  list(options: { limit: number; cursor?: string }): Promise<ListFeedbackResult>;
  countUnread(): Promise<number>;
  setRead(
    id: string,
    read: boolean,
    now?: Date,
  ): Promise<StoredFeedbackItem | null>;
  setNotify(id: string, notify: FeedbackNotifyStatus): Promise<void>;
  delete(id: string): Promise<boolean>;
  countSince(date: Date): Promise<number>;
  countSinceByIp(ipHash: string, date: Date): Promise<number>;
  findRecentDuplicate(
    ipHash: string,
    messageHash: string,
    since: Date,
  ): Promise<boolean>;
}

/**
 * Computes a keyed 32-hex-character IP hash so raw visitor IPs are never persisted.
 */
export function hashFeedbackIp(rawIp: string, sessionSecret: string): string {
  return createHmac("sha256", sessionSecret)
    .update(rawIp)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Computes a SHA-256 digest of whitespace-normalized lowercase feedback text
 * for short-window duplicate detection.
 */
export function hashNormalizedFeedbackMessage(message: string): string {
  const normalized = message.trim().replace(/\s+/g, " ").toLowerCase();
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({ c: createdAt.toISOString(), id }),
    "utf8",
  ).toString("base64url");
}

export function decodeFeedbackCursor(
  cursor: string,
): { createdAt: Date; id: string } | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { c?: unknown; id?: unknown };
    if (typeof parsed.c !== "string" || typeof parsed.id !== "string") {
      return null;
    }
    const date = new Date(parsed.c);
    if (Number.isNaN(date.getTime()) || !parsed.id) {
      return null;
    }
    return { createdAt: date, id: parsed.id };
  } catch {
    return null;
  }
}

function cloneItem(item: StoredFeedbackItem): StoredFeedbackItem {
  return {
    id: item.id,
    message: item.message,
    ...(item.name !== undefined ? { name: item.name } : {}),
    ...(item.email !== undefined ? { email: item.email } : {}),
    createdAt: new Date(item.createdAt.getTime()),
    readAt: item.readAt ? new Date(item.readAt.getTime()) : null,
    notify: item.notify,
    ipHash: item.ipHash,
  };
}

export class MongoFeedbackStore implements FeedbackStore {
  async create(input: CreateFeedbackInput): Promise<StoredFeedbackItem> {
    const doc = await FeedbackModel.create({
      message: input.message,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      createdAt: input.createdAt,
      readAt: null,
      notify: input.notify ?? "skipped",
      ipHash: input.ipHash,
    });

    return {
      id: String(doc._id),
      message: doc.message,
      ...(doc.name !== undefined ? { name: doc.name } : {}),
      ...(doc.email !== undefined ? { email: doc.email } : {}),
      createdAt: doc.createdAt,
      readAt: doc.readAt ?? null,
      notify: doc.notify,
      ipHash: doc.ipHash,
    };
  }

  async list(options: {
    limit: number;
    cursor?: string;
  }): Promise<ListFeedbackResult> {
    const filter: Record<string, unknown> = {};
    if (options.cursor) {
      const decoded = decodeFeedbackCursor(options.cursor);
      if (decoded && mongoose.isValidObjectId(decoded.id)) {
        const cursorObjId = new mongoose.Types.ObjectId(decoded.id);
        filter.$or = [
          { createdAt: { $lt: decoded.createdAt } },
          { createdAt: decoded.createdAt, _id: { $lt: cursorObjId } },
        ];
      }
    }

    const docs = await FeedbackModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(options.limit + 1)
      .lean();

    const hasMore = docs.length > options.limit;
    const sliced = hasMore ? docs.slice(0, options.limit) : docs;
    const items: StoredFeedbackItem[] = sliced.map((doc) => ({
      id: String(doc._id),
      message: doc.message,
      ...(doc.name !== undefined ? { name: doc.name } : {}),
      ...(doc.email !== undefined ? { email: doc.email } : {}),
      createdAt: doc.createdAt,
      readAt: doc.readAt ?? null,
      notify: doc.notify,
      ipHash: doc.ipHash,
    }));

    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last ? encodeCursor(last.createdAt, last.id) : undefined;

    return {
      items,
      ...(nextCursor ? { nextCursor } : {}),
    };
  }

  async countUnread(): Promise<number> {
    return FeedbackModel.countDocuments({ readAt: null });
  }

  async setRead(
    id: string,
    read: boolean,
    now: Date = new Date(),
  ): Promise<StoredFeedbackItem | null> {
    if (!mongoose.isValidObjectId(id)) {
      return null;
    }

    const updated = await FeedbackModel.findByIdAndUpdate(
      id,
      { $set: { readAt: read ? now : null } },
      { returnDocument: "after" },
    ).lean();

    if (!updated) {
      return null;
    }

    return {
      id: String(updated._id),
      message: updated.message,
      ...(updated.name !== undefined ? { name: updated.name } : {}),
      ...(updated.email !== undefined ? { email: updated.email } : {}),
      createdAt: updated.createdAt,
      readAt: updated.readAt ?? null,
      notify: updated.notify,
      ipHash: updated.ipHash,
    };
  }

  async setNotify(id: string, notify: FeedbackNotifyStatus): Promise<void> {
    if (!mongoose.isValidObjectId(id)) {
      return;
    }
    await FeedbackModel.updateOne({ _id: id }, { $set: { notify } });
  }

  async delete(id: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(id)) {
      return false;
    }
    const result = await FeedbackModel.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  async countSince(date: Date): Promise<number> {
    return FeedbackModel.countDocuments({ createdAt: { $gte: date } });
  }

  async countSinceByIp(ipHash: string, date: Date): Promise<number> {
    return FeedbackModel.countDocuments({ ipHash, createdAt: { $gte: date } });
  }

  async findRecentDuplicate(
    ipHash: string,
    messageHash: string,
    since: Date,
  ): Promise<boolean> {
    const candidates = await FeedbackModel.find({
      ipHash,
      createdAt: { $gte: since },
    })
      .select({ message: 1 })
      .limit(20)
      .lean();

    return candidates.some(
      (doc) => hashNormalizedFeedbackMessage(doc.message) === messageHash,
    );
  }
}

export class InMemoryFeedbackStore implements FeedbackStore {
  private readonly items: StoredFeedbackItem[] = [];

  async create(input: CreateFeedbackInput): Promise<StoredFeedbackItem> {
    const created: StoredFeedbackItem = {
      id: randomUUID(),
      message: input.message,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      createdAt: new Date(input.createdAt.getTime()),
      readAt: null,
      notify: input.notify ?? "skipped",
      ipHash: input.ipHash,
    };
    this.items.push(created);
    return cloneItem(created);
  }

  async list(options: {
    limit: number;
    cursor?: string;
  }): Promise<ListFeedbackResult> {
    const sorted = [...this.items].sort((a, b) => {
      const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.id.localeCompare(a.id);
    });

    let filtered = sorted;
    if (options.cursor) {
      const decoded = decodeFeedbackCursor(options.cursor);
      if (decoded) {
        const cursorMs = decoded.createdAt.getTime();
        filtered = sorted.filter((item) => {
          const ms = item.createdAt.getTime();
          if (ms < cursorMs) return true;
          if (ms === cursorMs) return item.id.localeCompare(decoded.id) < 0;
          return false;
        });
      }
    }

    const hasMore = filtered.length > options.limit;
    const sliced = hasMore ? filtered.slice(0, options.limit) : filtered;
    const cloned = sliced.map(cloneItem);
    const last = cloned[cloned.length - 1];
    const nextCursor =
      hasMore && last ? encodeCursor(last.createdAt, last.id) : undefined;

    return {
      items: cloned,
      ...(nextCursor ? { nextCursor } : {}),
    };
  }

  async countUnread(): Promise<number> {
    return this.items.filter((item) => item.readAt === null).length;
  }

  async setRead(
    id: string,
    read: boolean,
    now: Date = new Date(),
  ): Promise<StoredFeedbackItem | null> {
    const found = this.items.find((item) => item.id === id);
    if (!found) {
      return null;
    }
    found.readAt = read ? new Date(now.getTime()) : null;
    return cloneItem(found);
  }

  async setNotify(id: string, notify: FeedbackNotifyStatus): Promise<void> {
    const found = this.items.find((item) => item.id === id);
    if (found) {
      found.notify = notify;
    }
  }

  async delete(id: string): Promise<boolean> {
    const idx = this.items.findIndex((item) => item.id === id);
    if (idx === -1) {
      return false;
    }
    this.items.splice(idx, 1);
    return true;
  }

  async countSince(date: Date): Promise<number> {
    const cutoff = date.getTime();
    return this.items.filter((item) => item.createdAt.getTime() >= cutoff)
      .length;
  }

  async countSinceByIp(ipHash: string, date: Date): Promise<number> {
    const cutoff = date.getTime();
    return this.items.filter(
      (item) => item.ipHash === ipHash && item.createdAt.getTime() >= cutoff,
    ).length;
  }

  async findRecentDuplicate(
    ipHash: string,
    messageHash: string,
    since: Date,
  ): Promise<boolean> {
    const cutoff = since.getTime();
    return this.items.some(
      (item) =>
        item.ipHash === ipHash &&
        item.createdAt.getTime() >= cutoff &&
        hashNormalizedFeedbackMessage(item.message) === messageHash,
    );
  }
}
