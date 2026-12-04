import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./repo-root.js";

function startGenerator(root: string): ChildProcess {
  // The production image ships compiled JavaScript and no tsx; development runs the TypeScript.
  const compiled = path.join(root, "dist", "init", "generator", "index.js");
  if (process.env["NODE_ENV"] === "production" && fs.existsSync(compiled)) {
    return spawn(process.execPath, [compiled], { cwd: root, stdio: "inherit", env: process.env });
  }
  return spawn("npm", ["run", "generate"], { cwd: root, shell: true, stdio: "inherit", env: process.env });
}

export function runGenerateDetached(): void {
  const root = process.env["AKIRA_REPO_ROOT"] ?? REPO_ROOT;
  const proc = startGenerator(root);
  proc.on("close", (code) => {
    if (code !== 0) console.error(`[webui] Asset generation exited with ${code}`);
    else console.log("[webui] Asset generation finished.");
  });
}
