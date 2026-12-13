type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/** Exactly `limit` requests are allowed in each window. Returns false once exhausted. */
export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

/** Keeps the map from growing forever in a long-lived API process. */
export function pruneRateLimits(now = Date.now()): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}

setInterval(() => pruneRateLimits(), 10 * 60 * 1000).unref?.();
