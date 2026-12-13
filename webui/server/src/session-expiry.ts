import type session from "express-session";

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 30 * DAY_MS;
export const SESSION_ABSOLUTE_MS = 180 * DAY_MS;

function cookieExpiry(sess: session.SessionData, now: number): number {
  const cookie = sess.cookie;
  if (cookie?.expires) {
    const at = new Date(cookie.expires).getTime();
    if (Number.isFinite(at)) return at;
  }
  const maxAge = cookie?.originalMaxAge;
  if (typeof maxAge === "number" && maxAge > 0) return now + maxAge;
  return now + SESSION_IDLE_MS;
}

/**
 * Logged-in sessions slide for 30 idle days but never past 180 days from login.
 * Challenge-only sessions have no createdAt and use their short cookie instead.
 */
export function sessionExpiry(sess: session.SessionData, now = Date.now()): number {
  if (typeof sess.createdAt !== "number") return cookieExpiry(sess, now);
  return Math.min(now + SESSION_IDLE_MS, sess.createdAt + SESSION_ABSOLUTE_MS);
}
