import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import type session from "express-session";
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS, sessionExpiry } from "./session-expiry.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akira-sessions-"));
const dbFile = path.join(dir, "test.db");

let store: session.Store;
let prisma: typeof import("@akira/core/db/client.js").prisma;

before(async () => {
  process.env["DATABASE_URL"] = `file:${dbFile}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: root,
    env: process.env,
    stdio: "pipe",
  });
  prisma = (await import("@akira/core/db/client.js")).prisma;
  store = (await import("./session-store.js")).createSessionStore();
});

after(async () => {
  await prisma.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

function get(sid: string): Promise<session.SessionData | null> {
  return new Promise((resolve, reject) => {
    store.get(sid, (err, sess) => (err ? reject(err) : resolve(sess ?? null)));
  });
}

function set(sid: string, data: session.SessionData): Promise<void> {
  return new Promise((resolve, reject) => {
    store.set(sid, data, (err) => (err ? reject(err) : resolve()));
  });
}

test("a logged-in session slides for 30 idle days", () => {
  const now = 1_800_000_000_000;
  const sess = { cookie: {}, createdAt: now } as session.SessionData;
  assert.equal(sessionExpiry(sess, now), now + SESSION_IDLE_MS);
});

test("the 180-day absolute cap wins over a fresh idle window", () => {
  const now = 1_800_000_000_000;
  const createdAt = now - (SESSION_ABSOLUTE_MS - 10 * 24 * 60 * 60 * 1000);
  const sess = { cookie: {}, createdAt } as session.SessionData;
  assert.equal(sessionExpiry(sess, now), createdAt + SESSION_ABSOLUTE_MS);
});

test("a challenge session uses its short cookie, not the login window", () => {
  const now = 1_800_000_000_000;
  const sess = { cookie: { originalMaxAge: 5 * 60 * 1000 } } as session.SessionData;
  assert.equal(sessionExpiry(sess, now), now + 5 * 60 * 1000);
});

test("a login cookie round-trips through the game database", async () => {
  await set("sid-1", { cookie: { originalMaxAge: 60_000 }, userId: "player-1" });
  const loaded = await get("sid-1");
  assert.equal(loaded?.userId, "player-1");
});

test("destroying a session removes it", async () => {
  await set("sid-2", { cookie: { originalMaxAge: 60_000 }, userId: "player-2" });
  await new Promise<void>((resolve, reject) => {
    store.destroy("sid-2", (err) => (err ? reject(err) : resolve()));
  });
  assert.equal(await get("sid-2"), null);
});

test("an expired session is not returned", async () => {
  await prisma.webSession.create({
    data: { sid: "sid-3", sess: JSON.stringify({ userId: "player-3" }), expired: BigInt(Date.now() - 1_000) },
  });
  assert.equal(await get("sid-3"), null);
});

test("legacy sessions gain metadata columns on backfill and malformed rows are skipped", async () => {
  const storeModule = await import("./session-store.js");
  await prisma.webSession.create({
    data: {
      sid: "sid-legacy-meta",
      sess: JSON.stringify({
        userId: "player-legacy",
        userAgent: "OldBrowser/1",
        ip: "192.0.2.5",
        sessionStartedAt: 1_700_000_000_000,
        lastSeenAt: 1_700_000_060_000,
      }),
      expired: BigInt(Date.now() + 60_000),
    },
  });
  await prisma.webSession.create({
    data: { sid: "sid-malformed", sess: "not json", expired: BigInt(Date.now() + 60_000) },
  });
  await storeModule.backfillSessionMetadata();
  const filled = await prisma.webSession.findUnique({ where: { sid: "sid-legacy-meta" } });
  assert.equal(filled?.userId, "player-legacy");
  assert.equal(filled?.userAgent, "OldBrowser/1");
  assert.equal(filled?.ip, "192.0.2.5");
  assert.equal(filled?.sessionStartedAt?.getTime(), 1_700_000_000_000);
  assert.equal(filled?.lastSeenAt?.getTime(), 1_700_000_060_000);
  const malformed = await prisma.webSession.findUnique({ where: { sid: "sid-malformed" } });
  assert.equal(malformed?.userId, null);
});
