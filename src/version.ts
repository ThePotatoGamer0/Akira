import { readFileSync } from "node:fs";

/**
 * The version of the bot process, read from the root package.json. Both `src/version.ts` and
 * `dist/version.js` sit one directory below the manifest, so the same relative path works in
 * development and in the built image.
 */
function readVersion(): string {
  try {
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version?: unknown;
    };
    return typeof manifest.version === "string" ? manifest.version : "unknown";
  } catch {
    return "unknown";
  }
}

export const BOT_VERSION = readVersion();
