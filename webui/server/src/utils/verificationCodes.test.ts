import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akira-codes-"));
const dbFile = path.join(dir, "test.db");
let prisma: typeof import("@akira/core/db/client.js").prisma;
let codes: typeof import("./verificationCodes.js");

before(async () => {
  process.env["DATABASE_URL"] = `file:${dbFile}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: root,
    env: process.env,
    stdio: "pipe",
  });
  prisma = (await import("@akira/core/db/client.js")).prisma;
  codes = await import("./verificationCodes.js");
});

after(async () => {
  await prisma.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a login code cannot be used as a step-up code", async () => {
  const issued = await codes.createVerificationCode("user-1", "login");
  assert.equal(await codes.consumeVerificationCode(issued.code, "step-up"), null);
});

test("a code is single use and carries its purpose", async () => {
  const issued = await codes.createVerificationCode("user-2", "step-up");
  assert.equal(await codes.consumeVerificationCode(issued.code, "step-up"), "user-2");
  assert.equal(await codes.consumeVerificationCode(issued.code, "step-up"), null);
});

test("codes are six digits and stored hashed", async () => {
  const issued = await codes.createVerificationCode("user-3", "login");
  assert.match(issued.code, /^\d{6}$/);
  const rows = await prisma.verificationCode.findMany();
  assert.equal(rows.some((row) => row.codeHash === issued.code), false);
  assert.equal(rows.some((row) => row.userId === "user-3"), true);
});

test("expired and discarded codes cannot be consumed", async () => {
  const issued = await codes.createVerificationCode("user-4", "login");
  await codes.discardVerificationCode(issued.code);
  assert.equal(await codes.consumeVerificationCode(issued.code, "login"), null);
  const expired = await codes.createVerificationCode("user-5", "login");
  await prisma.verificationCode.update({
    where: { codeHash: (await prisma.verificationCode.findFirst({ where: { userId: "user-5" } }))!.codeHash },
    data: { expiresAt: new Date(Date.now() - 1_000) },
  });
  assert.equal(await codes.consumeVerificationCode(expired.code, "login"), null);
});
