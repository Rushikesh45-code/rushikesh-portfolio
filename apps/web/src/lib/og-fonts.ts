import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Loads a local .woff font from src/fonts for next/og ImageResponse rendering.
 * Satori accepts .woff / .ttf / .otf buffers and does not parse .woff2.
 */
export async function loadLocalOgFont(filename: string): Promise<ArrayBuffer> {
  const candidates = [
    path.join(process.cwd(), "src", "fonts", filename),
    path.join(process.cwd(), "apps", "web", "src", "fonts", filename),
  ];

  for (const filePath of candidates) {
    try {
      const buffer = await readFile(filePath);
      return buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      );
    } catch {
      // Try next candidate when cwd differs between workspace and monorepo root.
    }
  }

  throw new Error(`Unable to load local OG font file: ${filename}`);
}
