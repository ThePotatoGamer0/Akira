import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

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

/** The image build supplies these. The git fallback is for `npm run dev` on a checkout. */
function readGitInfo(): { commit: string; time: string } {
  try {
    const [commit, time] = execFileSync("git", ["log", "-1", "--format=%H%n%cI"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .split("\n");
    return { commit: commit || "unknown", time: time || "unknown" };
  } catch {
    return { commit: "unknown", time: "unknown" };
  }
}

const envCommit = process.env["AKIRA_GIT_COMMIT"]?.trim() || process.env["GIT_COMMIT"]?.trim();
const envTime = process.env["AKIRA_BUILD_TIME"]?.trim() || process.env["BUILD_TIME"]?.trim();
const git = envCommit && envTime ? { commit: envCommit, time: envTime } : readGitInfo();

export const BOT_VERSION = readVersion();
export const BOT_GIT_COMMIT = envCommit || git.commit;
export const BOT_BUILD_TIME = envTime || git.time;
