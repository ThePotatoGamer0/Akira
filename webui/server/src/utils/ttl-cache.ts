type Entry<T> = { expiresAt: number; value: T };

/** Tiny in-process TTL cache for expensive read-only dashboard queries. */
export function createTtlCache<T>(ttlMs: number) {
  const entries = new Map<string, Entry<T>>();
  return {
    get(key: string): T | null {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= Date.now()) {
        entries.delete(key);
        return null;
      }
      return entry.value;
    },
    set(key: string, value: T): void {
      entries.set(key, { expiresAt: Date.now() + ttlMs, value });
    },
    deletePrefix(prefix: string): void {
      for (const key of entries.keys()) {
        if (key.startsWith(prefix)) entries.delete(key);
      }
    },
    clear(): void {
      entries.clear();
    },
  };
}
