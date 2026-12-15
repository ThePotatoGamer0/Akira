// Ensures every workspace manifest carries the same version.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifests = [
  "package.json",
  "packages/core/package.json",
  "webui/server/package.json",
  "webui/client/package.json",
  "docs/package.json",
];
const versions = manifests.map((file) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  return { file, version: manifest.version };
});
const first = versions[0]?.version;
const mismatched = versions.filter((entry) => entry.version !== first);
if (!first || mismatched.length > 0) {
  console.error("Package versions do not match:", versions.map((v) => `${v.file}=${v.version}`).join(", "));
  process.exit(1);
}
console.log(`All package manifests are at version ${first}.`);
