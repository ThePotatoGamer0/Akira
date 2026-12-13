import { randomInt } from "node:crypto";

const ttlMs = 10 * 60 * 1000;

export type VerificationPurpose = "login" | "step-up";

type Entry = { userId: string; purpose: VerificationPurpose; expiresAt: number };

const byCode = new Map<string, Entry>();

export function createVerificationCode(
  userId: string,
  purpose: VerificationPurpose,
): { code: string; expiresAt: number } {
  const code = String(randomInt(100000, 1000000));
  const expiresAt = Date.now() + ttlMs;
  byCode.set(code, { userId, purpose, expiresAt });
  return { code, expiresAt };
}

export function consumeVerificationCode(code: string, purpose: VerificationPurpose): string | null {
  const trimmed = code.trim();
  const entry = byCode.get(trimmed);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt || entry.purpose !== purpose) {
    byCode.delete(trimmed);
    return null;
  }
  byCode.delete(trimmed);
  return entry.userId;
}

export function peekUserForCode(code: string, purpose: VerificationPurpose): string | null {
  const entry = byCode.get(code.trim());
  if (!entry || Date.now() > entry.expiresAt || entry.purpose !== purpose) return null;
  return entry.userId;
}
