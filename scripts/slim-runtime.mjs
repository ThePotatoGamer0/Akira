// Trims production node_modules for the runtime image, after `npm prune --omit=dev`.
//
// prune leaves everything the Prisma CLI could ever load, but the image only runs
// `prisma migrate deploy`. The CLI requires @prisma/studio-core and @prisma/dev when it starts,
// so those two stay, but the heavy parts behind them are only used by `prisma studio` and
// `prisma dev` (a React UI, a local Postgres, a web server) and are never started here.
//
// Every entry below was checked by removing it and running `prisma migrate deploy`; the Docker
// build repeats that check after this script runs, so a Prisma upgrade that starts loading one
// of them fails the build instead of the container.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const modules = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), "node_modules");

const PACKAGES = [
  // Prisma Studio's UI and its dependencies
  "react",
  "react-dom",
  "scheduler",
  "chart.js",
  "@kurkle/color",
  "@radix-ui/primitive",
  "@radix-ui/react-compose-refs",
  "@radix-ui/react-primitive",
  "@radix-ui/react-slot",
  "@radix-ui/react-toggle",
  "@radix-ui/react-use-controllable-state",
  "@radix-ui/react-use-effect-event",
  "@radix-ui/react-use-layout-effect",
  // `prisma dev`: local Postgres, HTTP server, query-plan executor
  "@electric-sql/pglite",
  "@electric-sql/pglite-socket",
  "@electric-sql/pglite-tools",
  "@hono/node-server",
  "hono",
  "@prisma/query-plan-executor",
  "@prisma/streams-local",
  "better-result",
  "http-status-codes",
  "foreground-child",
  "ajv",
  "fast-uri",
  "json-schema-traverse",
  "require-from-string",
];

const PATHS = [
  "@prisma/studio-core/dist/ui",
  "@prisma/dev/dist/runtime-assets",
  // The bot reads icons/*.svg only.
  "lucide-static/font",
  "lucide-static/dist",
  // The compiled .node file is what loads, not the bundled SQLite source.
  "better-sqlite3/deps",
  "better-sqlite3/src",
];

// The generated client only needs the SQLite query compiler.
const UNUSED_DATABASES = ["postgresql", "mysql", "sqlserver", "cockroachdb"];

function sizeOf(target) {
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return 0;
  if (!stat.isDirectory()) return stat.size;
  let total = 0;
  for (const entry of fs.readdirSync(target)) total += sizeOf(path.join(target, entry));
  return total;
}

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

let freed = 0;
function remove(target) {
  freed += sizeOf(target);
  fs.rmSync(target, { recursive: true, force: true });
}

for (const name of [...PACKAGES, ...PATHS]) remove(path.join(modules, name));

const runtime = path.join(modules, "@prisma", "client", "runtime");
if (fs.existsSync(runtime)) {
  for (const file of fs.readdirSync(runtime)) {
    if (UNUSED_DATABASES.some((db) => file.includes(`.${db}.`) || file.includes(`_${db}.`))) remove(path.join(runtime, file));
  }
}

for (const file of walk(modules)) {
  if (/\.d\.[cm]?ts$/.test(file) || file.endsWith(".map")) remove(file);
}

console.log(`Trimmed ${(freed / 1e6).toFixed(0)} MB from node_modules.`);
