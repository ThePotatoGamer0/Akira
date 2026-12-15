import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akira-auth-"));
const dbFile = path.join(dir, "test.db");

let prisma: typeof import("@akira/core/db/client.js").prisma;
let server: http.Server;
let base = "";
let createApp: typeof import("./index.js").createApp;
let errorHandler: typeof import("./index.js").errorHandler;
let loadServerConfig: typeof import("./config.js").loadServerConfig;
let rateLimit: typeof import("./utils/rateLimit.js");
let sessions: typeof import("./session-store.js");
let userWithPassword: { id: string; discordId: string };
let userWithoutPassword: { id: string; discordId: string };

before(async () => {
  process.env["DATABASE_URL"] = `file:${dbFile}`;
  process.env["NODE_ENV"] = "test";
  process.env["SESSION_SECRET"] = "test-session-secret";
  process.env["AKIRA_INTERNAL_SECRET"] = "test-internal-secret";
  process.env["TRUST_CLOUDFLARE"] = "0";
  delete process.env["BOT_INTERNAL_URL"];
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: root,
    env: process.env,
    stdio: "pipe",
  });
  prisma = (await import("@akira/core/db/client.js")).prisma;
  ({ createApp, errorHandler } = await import("./index.js"));
  ({ loadServerConfig } = await import("./config.js"));
  rateLimit = await import("./utils/rateLimit.js");
  sessions = await import("./session-store.js");
  userWithPassword = await prisma.user.create({
    data: {
      discordId: "1001",
      discordUsername: "alice",
      preferredName: "Alice",
      passwordHash: await bcrypt.hash("correct horse battery", 10),
    },
  });
  userWithoutPassword = await prisma.user.create({
    data: { discordId: "1002", discordUsername: "bob", preferredName: "Bob" },
  });
  const config = loadServerConfig();
  const { app } = createApp({ ...config, trustProxy: false, trustCloudflare: false });
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

function post(pathName: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${base}${pathName}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

test("lookup keeps its existing shape and no longer exposes hasPasskey", async () => {
  const found = await fetch(`${base}/auth/lookup?username=alice`).then((r) => r.json()) as Record<string, unknown>;
  assert.equal(found["found"], true);
  assert.equal(found["displayName"], "Alice");
  assert.equal(found["hasPassword"], true);
  assert.equal("hasPasskey" in found, false);
  const missing = await fetch(`${base}/auth/lookup?username=nobody`).then((r) => r.json()) as Record<string, unknown>;
  assert.deepEqual(missing, { found: false });
});

test("login keeps its descriptive error codes and messages", async () => {
  rateLimit.resetRateLimits();
  const missing = await post("/auth/login", { username: "nobody", password: "x" });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "No player found for that username.", code: "no_account" });

  const noPassword = await post("/auth/login", { username: "bob", password: "x" });
  assert.equal(noPassword.status, 409);
  assert.deepEqual(await noPassword.json(), {
    error: "This account doesn't use a password. Use a Discord DM instead.",
    code: "password_not_set",
  });

  const wrong = await post("/auth/login", { username: "alice", password: "wrong" });
  assert.equal(wrong.status, 401);
  assert.deepEqual(await wrong.json(), { error: "That password doesn't match.", code: "invalid_password" });
});

test("failed DM sends return dm_failed and leave no verification code behind", async () => {
  rateLimit.resetRateLimits();
  const res = await post("/auth/init", { username: "alice" });
  assert.equal(res.status, 502);
  const body = (await res.json()) as { code?: string; error?: string };
  assert.equal(body.code, "dm_failed");
  assert.equal(body.error, "Akira couldn't reach the bot to send your DM. Try again soon.");
  assert.equal(await prisma.verificationCode.count({ where: { userId: userWithPassword.id } }), 0);
  const verify = await post("/auth/verify", { code: "000000" });
  assert.equal(verify.status, 400);
  assert.equal(((await verify.json()) as { code?: string }).code, "invalid_code");
});

test("spoofed forwarding headers cannot bypass a disabled trust-proxy rate limit", async () => {
  rateLimit.resetRateLimits();
  let lastStatus = 0;
  for (let i = 0; i < 21; i += 1) {
    const res = await fetch(`${base}/auth/lookup?username=alice`, {
      headers: {
        "x-forwarded-for": `203.0.113.${i}`,
        "cf-connecting-ip": `198.51.100.${i}`,
      },
    });
    lastStatus = res.status;
  }
  assert.equal(lastStatus, 429);
});

test("session metadata backfill and listing preserve the old response shape", async () => {
  const login = await post("/auth/login", { username: "alice", password: "correct horse battery" });
  assert.equal(login.status, 200);
  const setCookie = login.headers.getSetCookie?.() ?? [login.headers.get("set-cookie") ?? ""];
  const cookie = setCookie.map((value) => value.split(";")[0]).filter(Boolean).join("; ");
  assert.match(cookie, /akira\.sid=/);

  const future = BigInt(Date.now() + 60_000);
  await prisma.webSession.create({
    data: {
      sid: "legacy-raw-sid",
      sess: JSON.stringify({
        userId: userWithPassword.id,
        userAgent: "LegacyAgent/1.0",
        ip: "192.0.2.10",
        sessionStartedAt: 1_700_000_000_000,
        lastSeenAt: 1_700_000_100_000,
      }),
      expired: future,
    },
  });
  await sessions.backfillSessionMetadata();
  const legacy = await prisma.webSession.findUnique({ where: { sid: "legacy-raw-sid" } });
  assert.equal(legacy?.userId, userWithPassword.id);
  assert.equal(legacy?.userAgent, "LegacyAgent/1.0");
  assert.equal(legacy?.ip, "192.0.2.10");

  const other = await prisma.webSession.create({
    data: { sid: "other-user-sid", sess: "{}", expired: future, userId: userWithoutPassword.id },
  });
  const listed = await fetch(`${base}/auth/sessions`, { headers: { Cookie: cookie } });
  assert.equal(listed.status, 200);
  const body = (await listed.json()) as {
    sessions: Array<{ id: string; current: boolean; device: string; ip: string | null; startedAt: string | null; lastSeenAt: string | null; expiresAt: string }>;
  };
  assert.equal(body.sessions.length, 2);
  const legacyView = body.sessions.find((s) => s.ip === "192.0.2.10");
  assert.ok(legacyView);
  assert.equal(legacyView.device, "Browser");
  assert.equal(legacyView.startedAt, new Date(1_700_000_000_000).toISOString());
  assert.equal(legacyView.lastSeenAt, new Date(1_700_000_100_000).toISOString());
  assert.equal(body.sessions.some((s) => s.id === publicId(other.sid)), false);

  const removed = await fetch(`${base}/auth/sessions/${legacyView.id}`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(removed.status, 200);
  assert.equal(await prisma.webSession.findUnique({ where: { sid: "legacy-raw-sid" } }), null);
});

test("error responses hide internal details and malformed JSON is a 400", async () => {
  const bodies: Array<{ status?: number; json?: unknown }> = [];
  const res = {
    headersSent: false,
    status(code: number) {
      bodies.at(-1)!.status = code;
      return this;
    },
    json(value: unknown) {
      bodies.at(-1)!.json = value;
      return this;
    },
  };
  bodies.push({});
  errorHandler(new Error("secret sql detail"), {} as never, res as never, () => undefined);
  assert.equal(bodies[0]?.status, 500);
  assert.deepEqual(bodies[0]?.json, { error: "Internal server error", code: "internal_error" });

  const malformed = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not json",
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: "Bad request.", code: "bad_request" });
});

function publicId(sid: string): string {
  return createHash("sha256").update(sid).digest("hex").slice(0, 16);
}
