// Compiles the workspace to plain JavaScript for the production image.
//
// Every .ts file becomes one .js file in the same relative place, with no bundling, so
// import.meta.url paths, worker files beside their modules, and package lookups behave
// exactly as they do under tsx. It is the same esbuild transform tsx runs at start-up,
// done once at build time. Types are checked separately with `npm run typecheck`.
//
//   packages/core/src -> packages/core/dist   (@akira/core, shared by the two below)
//   src               -> dist                 (the bot)
//   webui/server/src  -> webui/server/dist    (the WebUI API)
//
// The bot and the API import the core as @akira/core/<path>.js, which Node resolves through the
// workspace link and the package's "exports" map to packages/core/dist/<path>.js.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const core = { srcDir: path.join(root, "packages", "core", "src"), outDir: path.join(root, "packages", "core", "dist") };
const targets = [
  core,
  { srcDir: path.join(root, "src"), outDir: path.join(root, "dist") },
  { srcDir: path.join(root, "webui", "server", "src"), outDir: path.join(root, "webui", "server", "dist") },
];

function listFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function isSource(file) {
  return file.endsWith(".ts") && !file.endsWith(".d.ts") && !file.endsWith(".test.ts");
}

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"']+)\2/g;
const CORE_PREFIX = "@akira/core/";

async function compile(target) {
  fs.rmSync(target.outDir, { recursive: true, force: true });
  const entryPoints = listFiles(target.srcDir).filter(isSource);
  const result = await build({
    entryPoints,
    outdir: target.outDir,
    outbase: target.srcDir,
    bundle: false,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    sourcemap: "external",
    logLevel: "warning",
  });
  for (const output of result.outputFiles) {
    fs.mkdirSync(path.dirname(output.path), { recursive: true });
    fs.writeFileSync(output.path, output.contents);
  }
  for (const file of listFiles(target.srcDir)) {
    if (file.endsWith(".ts") || file.endsWith(".mjs")) continue;
    const out = path.join(target.outDir, path.relative(target.srcDir, file));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(file, out);
  }
  console.log(`Compiled ${entryPoints.length} files: ${path.relative(root, target.srcDir)} -> ${path.relative(root, target.outDir)}`);
}

/** A broken import would only show up when the process first reaches it, so check them all now. */
function assertImportsResolve(target) {
  const missing = [];
  for (const file of listFiles(target.outDir).filter((f) => f.endsWith(".js"))) {
    const code = fs.readFileSync(file, "utf8");
    for (const match of code.matchAll(SPECIFIER)) {
      const specifier = match[3];
      let resolved = null;
      if (specifier.startsWith("./") || specifier.startsWith("../")) {
        resolved = path.resolve(path.dirname(file), specifier);
      } else if (specifier.startsWith(CORE_PREFIX)) {
        resolved = path.join(core.outDir, specifier.slice(CORE_PREFIX.length));
      }
      if (resolved && !fs.existsSync(resolved)) missing.push(`${path.relative(root, file)} -> ${specifier}`);
    }
  }
  if (missing.length > 0) {
    console.error(`Imports that do not resolve in ${path.relative(root, target.outDir)}:\n  ${missing.join("\n  ")}`);
    process.exit(1);
  }
}

for (const target of targets) await compile(target);
for (const target of targets) assertImportsResolve(target);
