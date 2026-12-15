import { createHmac, randomInt } from "node:crypto";
import { prisma } from "../db/client.js";

const ttlMs = 10 * 60 * 1000;

export type VerificationPurpose = "login" | "step-up";

function codeHash(code: string): string {
  const secret = process.env["SESSION_SECRET"]?.trim() || "dev-change-me";
  return createHmac("sha256", secret).update(code.trim()).digest("hex");
}

export async function createVerificationCode(
  userId: string,
  purpose: VerificationPurpose,
): Promise<{ code: string; expiresAt: number }> {
  const code = String(randomInt(100000, 1000000));
  const expiresAt = Date.now() + ttlMs;
  const hash = codeHash(code);
  const now = new Date();
  await prisma.verificationCode.upsert({
    where: { codeHash: hash },
    create: { codeHash: hash, userId, purpose, expiresAt: new Date(expiresAt) },
    update: { userId, purpose, expiresAt: new Date(expiresAt), createdAt: now },
  });
  return { code, expiresAt };
}

export async function consumeVerificationCode(
  code: string,
  purpose: VerificationPurpose,
): Promise<string | null> {
  const hash = codeHash(code);
  const row = await prisma.verificationCode.findUnique({ where: { codeHash: hash } });
  if (!row) return null;
  if (row.purpose !== purpose || row.expiresAt.getTime() < Date.now()) {
    await prisma.verificationCode.deleteMany({ where: { codeHash: hash } });
    return null;
  }
  const deleted = await prisma.verificationCode.deleteMany({
    where: { codeHash: hash, purpose, expiresAt: { gte: new Date() } },
  });
  return deleted.count === 1 ? row.userId : null;
}

export async function peekUserForCode(
  code: string,
  purpose: VerificationPurpose,
): Promise<string | null> {
  const row = await prisma.verificationCode.findUnique({ where: { codeHash: codeHash(code) } });
  if (!row || row.purpose !== purpose || row.expiresAt.getTime() < Date.now()) return null;
  return row.userId;
}

export async function discardVerificationCode(code: string): Promise<void> {
  await prisma.verificationCode.deleteMany({ where: { codeHash: codeHash(code) } });
}

export async function sweepVerificationCodes(now = new Date()): Promise<number> {
  const deleted = await prisma.verificationCode.deleteMany({ where: { expiresAt: { lt: now } } });
  return deleted.count;
}
