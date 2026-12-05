import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// Same variable the API reads, so a machine where 3333 is taken can move both together.
const api = `http://127.0.0.1:${process.env.WEBUI_SERVER_PORT ?? "3333"}`;

function htmlBypass(req: { headers: { accept?: string } }): string | undefined {
  if (req.headers.accept?.includes("text/html")) return "/index.html";
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    fs: { allow: [repoRoot] },
    proxy: {
      "/auth": { target: api, changeOrigin: true },
      "/collection": { target: api, changeOrigin: true, bypass: htmlBypass },
      "/economy": { target: api, changeOrigin: true, bypass: htmlBypass },
      "/stats": { target: api, changeOrigin: true, bypass: htmlBypass },
      "/lookup": { target: api, changeOrigin: true },
      "/leaderboard": { target: api, changeOrigin: true, bypass: htmlBypass },
      "/admin": { target: api, changeOrigin: true, bypass: htmlBypass },
      "/channel": { target: api, changeOrigin: true, ws: true, bypass: htmlBypass },
      "/reminders": { target: api, changeOrigin: true },
      "/api": { target: api, changeOrigin: true },
      "/health": { target: api, changeOrigin: true },
    },
  },
});
