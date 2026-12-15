import session from "express-session";
import { prisma } from "./db/client.js";
import { sessionExpiry } from "./session-expiry.js";

const TOUCH_MS = 24 * 60 * 60 * 1000;

function metadataFor(sess: session.SessionData) {
  return {
    userId: typeof sess.userId === "string" ? sess.userId : null,
    userAgent: typeof sess.userAgent === "string" ? sess.userAgent : null,
    ip: typeof sess.ip === "string" ? sess.ip : null,
    sessionStartedAt:
      typeof sess.sessionStartedAt === "number"
        ? new Date(sess.sessionStartedAt)
        : typeof sess.createdAt === "number"
          ? new Date(sess.createdAt)
          : null,
  };
}

function numberFrom(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringFrom(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * Fill session metadata columns on rows created before the metadata migration.
 * Safe to run repeatedly; malformed session rows are left untouched.
 */
export async function backfillSessionMetadata(): Promise<number> {
  const rows = await prisma.webSession.findMany({
    where: {
      OR: [
        { userId: null },
        { userAgent: null },
        { ip: null },
        { sessionStartedAt: null },
        { lastSeenAt: null },
      ],
    },
    select: {
      sid: true,
      sess: true,
      userId: true,
      userAgent: true,
      ip: true,
      sessionStartedAt: true,
      lastSeenAt: true,
    },
  });
  let updated = 0;
  for (const row of rows) {
    let data: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(row.sess);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      data = parsed as Record<string, unknown>;
    } catch {
      continue;
    }
    const started = numberFrom(data["sessionStartedAt"]) ?? numberFrom(data["createdAt"]);
    const seen = numberFrom(data["lastSeenAt"]);
    const patch: {
      userId?: string;
      userAgent?: string;
      ip?: string;
      sessionStartedAt?: Date;
      lastSeenAt?: Date;
    } = {};
    const userId = stringFrom(data["userId"]);
    const userAgent = stringFrom(data["userAgent"]);
    const ip = stringFrom(data["ip"]);
    if (row.userId === null && userId !== null) patch.userId = userId;
    if (row.userAgent === null && userAgent !== null) patch.userAgent = userAgent;
    if (row.ip === null && ip !== null) patch.ip = ip;
    if (row.sessionStartedAt === null && started !== null) patch.sessionStartedAt = new Date(started);
    if (row.lastSeenAt === null && seen !== null) patch.lastSeenAt = new Date(seen);
    if (Object.keys(patch).length === 0) continue;
    await prisma.webSession.update({ where: { sid: row.sid }, data: patch });
    updated += 1;
  }
  return updated;
}

/** Login cookies share the game database, so they survive restarts and any API instance can read them. */
export function createSessionStore(): session.Store {
  const lastTouch = new Map<string, number>();

  const sweep = (): void => {
    void prisma.webSession
      .deleteMany({ where: { expired: { lt: BigInt(Date.now()) } } })
      .catch((err) => console.error("Session sweep failed.", err));
    void prisma.verificationCode
      .deleteMany({ where: { expiresAt: { lt: new Date() } } })
      .catch((err) => console.error("Verification code sweep failed.", err));
  };
  sweep();
  const timer = setInterval(sweep, 60 * 60 * 1000);
  timer.unref();

  class PrismaStore extends session.Store {
    override get(sid: string, callback: (err: Error | null, session?: session.SessionData | null) => void): void {
      void prisma.webSession
        .findUnique({ where: { sid } })
        .then((row) => {
          if (!row) {
            callback(null, null);
            return;
          }
          if (Number(row.expired) < Date.now()) {
            void prisma.webSession.deleteMany({ where: { sid } });
            lastTouch.delete(sid);
            callback(null, null);
            return;
          }
          callback(null, JSON.parse(row.sess) as session.SessionData);
        })
        .catch((err) => callback(err instanceof Error ? err : new Error(String(err))));
    }

    override set(sid: string, sess: session.SessionData, callback?: (err?: Error) => void): void {
      const expired = sessionExpiry(sess);
      const meta = metadataFor(sess);
      void prisma.webSession
        .upsert({
          where: { sid },
          create: {
            sid,
            sess: JSON.stringify(sess),
            expired: BigInt(expired),
            ...meta,
            lastSeenAt: new Date(),
          },
          update: {
            sess: JSON.stringify(sess),
            expired: BigInt(expired),
            ...meta,
            lastSeenAt: new Date(),
          },
        })
        .then(() => callback?.())
        .catch((err) => callback?.(err instanceof Error ? err : new Error(String(err))));
    }

    override destroy(sid: string, callback?: (err?: Error) => void): void {
      lastTouch.delete(sid);
      void prisma.webSession
        .deleteMany({ where: { sid } })
        .then(() => callback?.())
        .catch((err) => callback?.(err instanceof Error ? err : new Error(String(err))));
    }

    /** Refresh the sliding expiry at most once a day, so active users are not logged out monthly. */
    override touch(sid: string, sess: session.SessionData, callback?: (err?: Error) => void): void {
      const now = Date.now();
      const last = lastTouch.get(sid) ?? 0;
      if (now - last < TOUCH_MS) {
        callback?.();
        return;
      }
      lastTouch.set(sid, now);
      if (typeof sess.createdAt !== "number") sess.createdAt = now;
      if (typeof sess.sessionStartedAt !== "number") sess.sessionStartedAt = sess.createdAt;
      sess.lastSeenAt = now;
      const expired = sessionExpiry(sess, now);
      void prisma.webSession
        .updateMany({
          where: { sid },
          data: {
            sess: JSON.stringify(sess),
            expired: BigInt(expired),
            ...metadataFor(sess),
            lastSeenAt: new Date(now),
          },
        })
        .then(() => callback?.())
        .catch((err) => {
          lastTouch.delete(sid);
          callback?.(err instanceof Error ? err : new Error(String(err)));
        });
    }
  }

  return new PrismaStore();
}
