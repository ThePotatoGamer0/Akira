import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akira-admin-"));
const dbFile = path.join(dir, "test.db");

let prisma: typeof import("@akira/core/db/client.js").prisma;
let server: http.Server;
let base = "";
let cookie = "";
let createApp: typeof import("./index.js").createApp;
let loadServerConfig: typeof import("./config.js").loadServerConfig;
let databaseInfo: typeof import("./admin-system.js").databaseInfo;
let playerId = "";
let cardId = "";
let characterId = "";

before(async () => {
  process.env["DATABASE_URL"] = `file:${dbFile}`;
  process.env["NODE_ENV"] = "test";
  process.env["SESSION_SECRET"] = "test-admin-session-secret";
  process.env["AKIRA_INTERNAL_SECRET"] = "test-internal-secret";
  process.env["TRUST_CLOUDFLARE"] = "0";
  delete process.env["BOT_INTERNAL_URL"];
  execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: root, env: process.env, stdio: "pipe" });
  prisma = (await import("@akira/core/db/client.js")).prisma;
  ({ createApp } = await import("./index.js"));
  ({ databaseInfo } = await import("./admin-system.js"));
  ({ loadServerConfig } = await import("./config.js"));

  await prisma.user.create({
    data: {
      discordId: "2001",
      discordUsername: "adminuser",
      passwordHash: await bcrypt.hash("admin-pass-123", 10),
      isAdmin: true,
    },
  });
  const player = await prisma.user.create({
    data: { discordId: "2002", discordUsername: "playeruser" },
  });
  playerId = player.id;
  await prisma.cooldown.create({
    data: { userId: player.id, type: "GRAB", expiresAt: new Date(Date.now() + 60_000) },
  });
  const series = await prisma.series.create({ data: { name: "Admin Test", slug: "admin-test" } });
  const character = await prisma.character.create({
    data: { name: "Tester", slug: "tester", seriesId: series.id },
  });
  characterId = character.id;
  const variant = await prisma.cardVariant.create({
    data: { id: "admin-test-base", name: "Base", rarity: "Common", image: "base.png", characterId: character.id },
  });
  const card = await prisma.card.create({
    data: { id: "admint1", variantId: variant.id, printNumber: 1, quality: "COMMON", ownerId: player.id },
  });
  cardId = card.id;

  const config = loadServerConfig();
  const { app } = createApp({ ...config, trustProxy: false, trustCloudflare: false });
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}`;
  const login = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "adminuser", password: "admin-pass-123" }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.getSetCookie?.() ?? [login.headers.get("set-cookie") ?? ""];
  cookie = setCookie.map((value) => value.split(";")[0]).filter(Boolean).join("; ");
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

function adminFetch(pathname: string, init: RequestInit = {}) {
  return fetch(`${base}${pathname}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Cookie: cookie },
  });
}

test("databaseInfo detects local, Turso and other remote databases", () => {
  assert.equal(databaseInfo({ DATABASE_URL: "file:/data/akira.db" }).kind, "local");
  const turso = databaseInfo({ DATABASE_URL: "https://akira-user.turso.io", DATABASE_AUTH_TOKEN: "x" });
  assert.equal(turso.kind, "turso");
  assert.equal(turso.editorUrl, "https://app.turso.tech/");
  assert.equal(turso.hasAuthToken, true);
  assert.equal(databaseInfo({ DATABASE_URL: "https://db.example.com" }).kind, "remote");
});

test("admin endpoints require an authenticated admin", async () => {
  const unauth = await fetch(`${base}/admin/system`);
  assert.equal(unauth.status, 401);
});

test("admin system and audit endpoints report local database and actions", async () => {
  const systemRes = await adminFetch("/admin/system");
  assert.equal(systemRes.status, 200);
  const system = (await systemRes.json()) as {
    database: { kind: string; editorUrl: string | null };
    bot: { connected: boolean };
  };
  assert.equal(system.database.kind, "local");
  assert.equal(system.database.editorUrl, null);
  assert.equal(system.bot.connected, false);

  const auditRes = await adminFetch("/admin/audit?limit=10");
  assert.equal(auditRes.status, 200);
  const audit = (await auditRes.json()) as { actions: Array<{ action: string }> };
  assert.ok(Array.isArray(audit.actions));
});

test("server pool editor creates and updates pool state, clears poll and buff", async () => {
  const guildId = "900000000000000123";
  const createRes = await adminFetch(`/admin/pools/${guildId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dropChannelId: "900000000000000999",
      poolChannelId: null,
      defaultFrameId: 0,
      totalBits: 12345,
      carriedBits: 345,
      activeBuffKinds: ["drop_cooldown", "tracked_pull"],
      buffTier: 2,
      buffExpiry: new Date(Date.now() + 60_000).toISOString(),
      pollMessage: "900000000000000888/900000000000000777",
      pollDay: "2026-12-15",
      pollOptions: ["shiny_luck"],
      pollGoal: 25000,
    }),
  });
  assert.equal(createRes.status, 200);
  const created = (await createRes.json()) as {
    pool: { guildId: string; pool: { totalBits: number; activeBuffKinds: string[]; pollMessage: string | null }; config: { dropChannelId: string | null } };
  };
  assert.equal(created.pool.pool.totalBits, 12345);
  assert.deepEqual(created.pool.pool.activeBuffKinds, ["drop_cooldown", "tracked_pull"]);
  assert.equal(created.pool.config.dropChannelId, "900000000000000999");

  const clear = await adminFetch(`/admin/pools/${guildId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clearPoll: true, clearBuff: true, resetPool: true }),
  });
  assert.equal(clear.status, 200);
  const cleared = (await clear.json()) as {
    pool: { pool: { totalBits: number; activeBuff: string | null; pollMessage: string | null; buffExpiry: string | null } };
  };
  assert.equal(cleared.pool.pool.totalBits, 0);
  assert.equal(cleared.pool.pool.activeBuff, null);
  assert.equal(cleared.pool.pool.pollMessage, null);
  assert.equal(cleared.pool.pool.buffExpiry, null);

  const bad = await adminFetch(`/admin/pools/${guildId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ activeBuffKinds: ["not_a_buff"] }),
  });
  assert.equal(bad.status, 400);
});

test("player emergency actions clear cooldowns and return cards", async () => {
  const clear = await adminFetch(`/admin/players/${playerId}/clear-cooldowns`, { method: "POST" });
  assert.equal(clear.status, 200);
  assert.equal(await prisma.cooldown.count({ where: { userId: playerId } }), 0);

  const cards = await adminFetch(`/admin/players/${playerId}/cards`);
  assert.equal(cards.status, 200);
  const listed = (await cards.json()) as { cards: Array<{ id: string }> };
  assert.equal(listed.cards.some((row) => row.id === cardId), true);

  const returned = await adminFetch(`/admin/players/${playerId}/cards/${cardId}`, { method: "DELETE" });
  assert.equal(returned.status, 200);
  const card = await prisma.card.findUnique({ where: { id: cardId } });
  assert.equal(card?.ownerId, null);

  const trades = await adminFetch(`/admin/players/${playerId}/cancel-trades`, { method: "POST" });
  assert.equal(trades.status, 200);
  const drops = await adminFetch(`/admin/players/${playerId}/clear-drops`, { method: "POST" });
  assert.equal(drops.status, 200);
  assert.ok(characterId);
});

test("card preview rejects a missing edition", async () => {
  const res = await adminFetch("/admin/cards/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ variantId: "does-not-exist", kind: "normal" }),
  });
  assert.equal(res.status, 404);
  const frames = await adminFetch("/admin/cards/frames");
  assert.equal(frames.status, 200);
  const body = (await frames.json()) as { frames: Array<{ id: number; name: string }> };
  assert.equal(body.frames[0]?.id, 0);
});
