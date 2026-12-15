// Runs every *.test.ts file under the source trees in one Node test process spawn.
// The DB URL defaults to a throwaway /tmp file just like the old npm test command.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const roots = [
  "packages/core/src",
  "src",
  "modules",
  "webui/server/src",
  "webui/client/src",
];
const skipDirs = new Set(["node_modules", "dist", "generated", "build"]);

function collect(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      collect(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

const files = roots.flatMap((dir) => collect(path.join(root, dir))).sort();
if (files.length === 0) {
  console.error("No test files found.");
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", ...files],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL ?? "file:/tmp/akira-test-import-only.db",
    },
  },
);
process.exit(result.status ?? 1);
