// Compiles the bot and the WebUI API to plain JavaScript for the production image.
//
// Every .ts file becomes one .js file in the same relative place, with no bundling, so
// import.meta.url paths, worker files beside their modules, and package lookups behave
// exactly as they do under tsx. It is the same esbuild transform tsx runs at start-up,
// done once at build time. Types are checked separately with `tsc --noEmit`.
//
//   src/**            -> dist/**
//   webui/server/src  -> webui/server/dist
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const targets = [
  { name: "bot", srcDir: path.join(root, "src"), outDir: path.join(root, "dist") },
  {
    name: "webui api",
    srcDir: path.join(root, "webui", "server", "src"),
    outDir: path.join(root, "webui", "server", "dist"),
  },
];

const botTarget = targets[0];

function listFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function isSource(file) {
  return file.endsWith(".ts") && !file.endsWith(".d.ts") && !file.endsWith(".test.ts");
}

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"']*)\2/g;

/**
 * The API imports the bot's game code as ../../../../src/..., which only exists as
 * TypeScript. Point those imports at the compiled copy in dist/ instead.
 */
function pointAtCompiledBot(code, sourceFile, outFile, target) {
  if (target === botTarget) return code;
  return code.replace(SPECIFIER, (match, lead, quote, specifier) => {
    const resolved = path.resolve(path.dirname(sourceFile), specifier);
    const inBotSource = resolved.startsWith(botTarget.srcDir + path.sep);
    if (!inBotSource) return match;
    const compiled = path.join(botTarget.outDir, path.relative(botTarget.srcDir, resolved));
    let relative = path.relative(path.dirname(outFile), compiled).split(path.sep).join("/");
    if (!relative.startsWith(".")) relative = `./${relative}`;
    return `${lead}${quote}${relative}${quote}`;
  });
}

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
    if (!output.path.endsWith(".js")) {
      fs.writeFileSync(output.path, output.contents);
      continue;
    }
    const relativeOut = path.relative(target.outDir, output.path);
    const sourceFile = path.join(target.srcDir, relativeOut.replace(/\.js$/, ".ts"));
    fs.writeFileSync(output.path, pointAtCompiledBot(output.text, sourceFile, output.path, target));
  }
  for (const file of listFiles(target.srcDir)) {
    if (file.endsWith(".ts") || file.endsWith(".mjs")) continue;
    const out = path.join(target.outDir, path.relative(target.srcDir, file));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(file, out);
  }
  console.log(`Compiled ${entryPoints.length} files: ${path.relative(root, target.srcDir)} -> ${path.relative(root, target.outDir)}`);
}

/** A broken relative import would only show up when the bot first reaches it, so check them all now. */
function assertRelativeImportsResolve(target) {
  const missing = [];
  for (const file of listFiles(target.outDir).filter((f) => f.endsWith(".js"))) {
    const code = fs.readFileSync(file, "utf8");
    for (const match of code.matchAll(SPECIFIER)) {
      const resolved = path.resolve(path.dirname(file), match[3]);
      if (!fs.existsSync(resolved)) missing.push(`${path.relative(root, file)} -> ${match[3]}`);
    }
  }
  if (missing.length > 0) {
    console.error(`Relative imports that do not resolve in ${path.relative(root, target.outDir)}:\n  ${missing.join("\n  ")}`);
    process.exit(1);
  }
}

for (const target of targets) await compile(target);
for (const target of targets) assertRelativeImportsResolve(target);
