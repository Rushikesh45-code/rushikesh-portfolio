import mongoose from "mongoose";
import type { Logger } from "pino";

export type DbConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "disconnecting";

export interface DbDependency {
  getDbState: () => DbConnectionState;
  pingDb: () => Promise<boolean>;
}

export interface ConnectDbOptions {
  autoIndex?: boolean;
  logger?: Logger;
  onConnected?: () => Promise<void>;
}

const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 30000;

let activeUri: string | undefined;
let activeOptions: ConnectDbOptions = {};
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryAttempt = 0;
let listenersAttached = false;
let shuttingDown = false;
let isConnecting = false;

export function getDbState(): DbConnectionState {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    case 3:
      return "disconnecting";
    case 0:
    default:
      return "disconnected";
  }
}

export async function pingDb(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }

  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}

function scheduleReconnect(): void {
  if (shuttingDown || !activeUri || retryTimer) {
    return;
  }

  const delayMs = Math.min(BASE_RETRY_MS * 2 ** retryAttempt, MAX_RETRY_MS);
  retryAttempt += 1;

  activeOptions.logger?.warn(
    { delayMs, attempt: retryAttempt },
    "Scheduling MongoDB reconnect attempt",
  );

  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    void attemptConnect();
  }, delayMs);
  retryTimer.unref();
}

async function attemptConnect(): Promise<void> {
  if (shuttingDown || !activeUri || isConnecting) {
    return;
  }
  if (
    mongoose.connection.readyState === 1 ||
    mongoose.connection.readyState === 2
  ) {
    return;
  }

  isConnecting = true;
  try {
    await mongoose.connect(activeUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: activeOptions.autoIndex ?? false,
    });
    retryAttempt = 0;
    activeOptions.logger?.info("Connected to MongoDB");
    if (activeOptions.onConnected) {
      await activeOptions.onConnected();
    }
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    activeOptions.logger?.error(
      { errorName },
      "MongoDB connection attempt failed; will retry",
    );
    scheduleReconnect();
  } finally {
    isConnecting = false;
  }
}

function attachListeners(): void {
  if (listenersAttached) {
    return;
  }
  listenersAttached = true;

  mongoose.connection.on("disconnected", () => {
    if (!shuttingDown && activeUri) {
      activeOptions.logger?.warn("MongoDB disconnected");
      scheduleReconnect();
    }
  });

  mongoose.connection.on("error", (error: unknown) => {
    const errorName = error instanceof Error ? error.name : "Error";
    activeOptions.logger?.error({ errorName }, "MongoDB connection error");
  });
}

export async function connectDb(
  uri?: string,
  options: ConnectDbOptions = {},
): Promise<void> {
  if (!uri) {
    options.logger?.info(
      "MONGODB_URI is not set; starting API without database connection",
    );
    return;
  }

  shuttingDown = false;
  activeUri = uri;
  activeOptions = options;
  mongoose.set("strictQuery", true);
  attachListeners();

  await attemptConnect();
}

export async function disconnectDb(): Promise<void> {
  shuttingDown = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
