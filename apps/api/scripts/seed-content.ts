import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { MongoContentStore } from "../src/lib/content-store.js";
import { seedContent } from "../src/lib/seed-content.js";
import { ensureContentIndexes } from "../src/models/content.js";

dotenv.config();

const DEFAULT_CONTENT_DIR = fileURLToPath(
  new URL("../../../apps/web/content", import.meta.url),
);

async function confirmOverwrite(): Promise<boolean> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await rl.question(
      "Type 'overwrite' to replace existing content documents in MongoDB: ",
    );
    return answer.trim() === "overwrite";
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    console.error(
      "Error: MONGODB_URI is missing. Set it in apps/api/.env or the environment before seeding.",
    );
    process.exit(1);
  }

  if (force) {
    const confirmed = await confirmOverwrite();
    if (!confirmed) {
      console.error("Aborted: confirmation did not match 'overwrite'.");
      process.exit(1);
    }
  }

  try {
    mongoose.set("strictQuery", true);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: false,
    });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error";
    console.error(`Error: Failed to connect to MongoDB (${errorName}).`);
    process.exit(1);
  }

  try {
    await ensureContentIndexes();
    const results = await seedContent({
      contentDir: path.resolve(DEFAULT_CONTENT_DIR),
      contentStore: new MongoContentStore(),
      force,
    });

    for (const entry of results) {
      console.log(`${entry.key}: ${entry.action}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Seed failed";
  console.error(`Error: ${message}`);
  process.exit(1);
});
