import { createHmac, randomBytes } from "node:crypto";
import { SessionModel } from "../models/session.js";

export const MAX_ACTIVE_SESSIONS = 5;
const MAX_USER_AGENT_LENGTH = 200;

export interface SessionRecord {
  tokenHash: string;
  csrfToken: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  userAgent: string;
}

export interface CreateSessionInput {
  tokenHash: string;
  csrfToken: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  userAgent: string;
}

export interface SessionStore {
  create(session: CreateSessionInput): Promise<SessionRecord>;
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  touch(tokenHash: string, lastSeenAt: Date): Promise<void>;
  delete(tokenHash: string): Promise<void>;
  deleteAll(): Promise<void>;
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("hex");
}

function truncateUserAgent(userAgent: string): string {
  return userAgent.slice(0, MAX_USER_AGENT_LENGTH);
}

export class MongoSessionStore implements SessionStore {
  async create(input: CreateSessionInput): Promise<SessionRecord> {
    await SessionModel.deleteMany({
      expiresAt: { $lte: input.createdAt },
    });

    const existing = await SessionModel.find({}, { _id: 1 })
      .sort({ createdAt: 1, _id: 1 })
      .lean();

    const overflow = existing.length - (MAX_ACTIVE_SESSIONS - 1);
    if (overflow > 0) {
      const oldestIds = existing.slice(0, overflow).map((doc) => doc._id);
      if (oldestIds.length > 0) {
        await SessionModel.deleteMany({ _id: { $in: oldestIds } });
      }
    }

    const record: SessionRecord = {
      tokenHash: input.tokenHash,
      csrfToken: input.csrfToken,
      createdAt: input.createdAt,
      lastSeenAt: input.lastSeenAt,
      expiresAt: input.expiresAt,
      userAgent: truncateUserAgent(input.userAgent),
    };

    await SessionModel.create(record);
    return record;
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const doc = await SessionModel.findOne({ tokenHash }).lean<SessionRecord | null>();
    if (!doc) {
      return null;
    }
    return {
      tokenHash: doc.tokenHash,
      csrfToken: doc.csrfToken,
      createdAt: new Date(doc.createdAt),
      lastSeenAt: new Date(doc.lastSeenAt),
      expiresAt: new Date(doc.expiresAt),
      userAgent: doc.userAgent,
    };
  }

  async touch(tokenHash: string, lastSeenAt: Date): Promise<void> {
    await SessionModel.updateOne({ tokenHash }, { $set: { lastSeenAt } });
  }

  async delete(tokenHash: string): Promise<void> {
    await SessionModel.deleteOne({ tokenHash });
  }

  async deleteAll(): Promise<void> {
    await SessionModel.deleteMany({});
  }
}

export class InMemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();

  async create(input: CreateSessionInput): Promise<SessionRecord> {
    const nowMs = input.createdAt.getTime();
    for (const [hash, existing] of this.sessions.entries()) {
      if (existing.expiresAt.getTime() <= nowMs) {
        this.sessions.delete(hash);
      }
    }

    while (this.sessions.size >= MAX_ACTIVE_SESSIONS) {
      let oldestHash: string | undefined;
      let oldestTime = Infinity;

      for (const [hash, existing] of this.sessions.entries()) {
        const createdMs = existing.createdAt.getTime();
        if (createdMs < oldestTime) {
          oldestTime = createdMs;
          oldestHash = hash;
        }
      }

      if (!oldestHash) {
        break;
      }
      this.sessions.delete(oldestHash);
    }

    const record: SessionRecord = {
      tokenHash: input.tokenHash,
      csrfToken: input.csrfToken,
      createdAt: new Date(input.createdAt),
      lastSeenAt: new Date(input.lastSeenAt),
      expiresAt: new Date(input.expiresAt),
      userAgent: truncateUserAgent(input.userAgent),
    };

    this.sessions.set(record.tokenHash, record);
    return { ...record };
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const found = this.sessions.get(tokenHash);
    if (!found) {
      return null;
    }
    return {
      ...found,
      createdAt: new Date(found.createdAt),
      lastSeenAt: new Date(found.lastSeenAt),
      expiresAt: new Date(found.expiresAt),
    };
  }

  async touch(tokenHash: string, lastSeenAt: Date): Promise<void> {
    const found = this.sessions.get(tokenHash);
    if (found) {
      found.lastSeenAt = new Date(lastSeenAt);
    }
  }

  async delete(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteAll(): Promise<void> {
    this.sessions.clear();
  }

  getStoredTokenHashes(): string[] {
    return Array.from(this.sessions.keys());
  }
}
