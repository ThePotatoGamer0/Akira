import fs from "node:fs";
import { fetchWithTimeout } from "@akira/core/utils/fetch-timeout.js";

export type DatabaseInfo = {
  kind: "local" | "turso" | "remote" | "unknown";
  label: string;
  location: string;
  editorUrl: string | null;
  hasAuthToken: boolean;
};

export function databaseInfo(env: NodeJS.ProcessEnv = process.env): DatabaseInfo {
  const url = env["DATABASE_URL"]?.trim() ?? "";
  const hasAuthToken = Boolean(env["DATABASE_AUTH_TOKEN"]?.trim());
  if (url.startsWith("file:")) {
    return {
      kind: "local",
      label: "Local SQLite",
      location: url.slice("file:".length) || url,
      editorUrl: null,
      hasAuthToken,
    };
  }
  if (!url) {
    return { kind: "unknown", label: "Not configured", location: "", editorUrl: null, hasAuthToken };
  }
  try {
    const parsed = new URL(url);
    const isTurso = parsed.hostname === "turso.io" || parsed.hostname.endsWith(".turso.io");
    const editorUrl =
      env["TURSO_DASHBOARD_URL"]?.trim() ||
      (isTurso ? "https://app.turso.tech/" : null);
    return {
      kind: isTurso ? "turso" : "remote",
      label: isTurso ? "Turso (hosted)" : "Hosted libSQL",
      location: parsed.hostname,
      editorUrl,
      hasAuthToken,
    };
  } catch {
    return { kind: "unknown", label: "Unrecognised database URL", location: "", editorUrl: null, hasAuthToken };
  }
}

export type BotStatus = {
  configured: boolean;
  connected: boolean;
  ready: boolean;
  user: string | null;
};

export async function botStatus(env: NodeJS.ProcessEnv = process.env): Promise<BotStatus> {
  const base = env["BOT_INTERNAL_URL"]?.replace(/\/$/, "") ?? "";
  const secret = env["AKIRA_INTERNAL_SECRET"] ?? "";
  if (!base || !secret) {
    return { configured: false, connected: false, ready: false, user: null };
  }
  try {
    const res = await fetchWithTimeout(
      `${base}/internal/health`,
      { headers: { Authorization: `Bearer ${secret}` } },
      1_500,
    );
    if (!res.ok) return { configured: true, connected: false, ready: false, user: null };
    const body = (await res.json()) as { ok?: unknown; ready?: unknown; user?: unknown };
    return {
      configured: true,
      connected: body.ok === true,
      ready: body.ready === true,
      user: typeof body.user === "string" ? body.user : null,
    };
  } catch {
    return { configured: true, connected: false, ready: false, user: null };
  }
}

export function serverVersion(): string {
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version?: unknown;
    };
    return typeof manifest.version === "string" ? manifest.version : "unknown";
  } catch {
    return "unknown";
  }
}
