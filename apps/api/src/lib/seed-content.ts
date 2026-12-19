import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  CONTENT_KEYS,
  CONTENT_SCHEMAS,
  type ContentKey,
} from "@portfolio/shared";
import type { ContentStore, SeedKeyOutcome } from "./content-store.js";

export interface SeedResultEntry {
  key: ContentKey;
  action: SeedKeyOutcome;
}

export async function seedContent(options: {
  contentDir: string;
  contentStore: ContentStore;
  force?: boolean;
  now?: Date;
}): Promise<SeedResultEntry[]> {
  const results: SeedResultEntry[] = [];

  for (const key of CONTENT_KEYS) {
    const filePath = path.join(options.contentDir, `${key}.json`);
    const raw = await readFile(filePath, "utf-8");
    const parsedJson: unknown = JSON.parse(raw);

    const schema = CONTENT_SCHEMAS[key];
    const validated = schema.safeParse(parsedJson);
    if (!validated.success) {
      const issues = validated.error.issues
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("; ");
      throw new Error(`Invalid content in ${key}.json: ${issues}`);
    }

    const action = await options.contentStore.seedIfMissing(key, validated.data, {
      force: options.force,
      now: options.now,
    });
    results.push({ key, action });
  }

  return results;
}
