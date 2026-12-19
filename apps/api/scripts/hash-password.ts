import { createInterface, emitKeypressEvents } from "node:readline";
import { hashPassword } from "../src/lib/password.js";

const MIN_PASSWORD_LENGTH = 12;

function readHiddenLineTty(promptText: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    stdout.write(promptText);
    emitKeypressEvents(stdin);
    const previousRawMode = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    let value = "";

    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(Boolean(previousRawMode));
      stdin.pause();
    };

    const onData = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      for (const ch of text) {
        if (ch === "\u0003") {
          cleanup();
          stdout.write("\n");
          reject(new Error("Aborted"));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          cleanup();
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
          continue;
        }
        value += ch;
      }
    };

    stdin.on("data", onData);
  });
}

async function promptPasswords(): Promise<{
  password: string;
  confirmation: string;
}> {
  if (process.stdin.isTTY) {
    const password = await readHiddenLineTty(
      "Enter owner password (min 12 chars): ",
    );
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      );
    }
    const confirmation = await readHiddenLineTty("Confirm owner password: ");
    return { password, confirmation };
  }

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const lines: string[] = [];
  process.stdout.write("Enter owner password (min 12 chars): ");
  for await (const line of rl) {
    lines.push(line);
    if (lines.length === 1) {
      if (line.length < MIN_PASSWORD_LENGTH) {
        rl.close();
        throw new Error(
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
        );
      }
      process.stdout.write("Confirm owner password: ");
    } else if (lines.length >= 2) {
      break;
    }
  }
  rl.close();

  return {
    password: lines[0] ?? "",
    confirmation: lines[1] ?? "",
  };
}

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    console.error(
      "Error: Do not pass the password as a command-line argument.",
    );
    process.exit(1);
  }

  const { password, confirmation } = await promptPasswords();
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(
      `Error: Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    );
    process.exit(1);
  }

  if (password !== confirmation) {
    console.error("Error: Passwords do not match.");
    process.exit(1);
  }

  const hash = await hashPassword(password);
  if (!process.stdin.isTTY) {
    process.stdout.write("\n");
  }
  console.log(hash);
  console.log(
    "Put this in OWNER_PASSWORD_HASH (Render dashboard, and local apps/api/.env in single quotes). Never commit it.",
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Failed";
  console.error(`Error: ${message}`);
  process.exit(1);
});
