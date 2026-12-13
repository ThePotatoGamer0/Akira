// Trims production node_modules for the runtime image.
//
// The Prisma CLI is a dev dependency and is pruned before this runs. What remains is the
// generated client, the libSQL adapter and the game's own runtime dependencies. The Docker
// build runs the migration runner after this script, so a missing runtime package fails the
// build instead of the container.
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
