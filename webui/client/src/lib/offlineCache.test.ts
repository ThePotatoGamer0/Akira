import assert from "node:assert/strict";
import test from "node:test";
import { cacheableGet, forgetAccountOnUnauthorized, isProfileRead, clearCachedMe } from "./offlineCache.js";

/**
 * The offline store is a browser thing; these tests stand in a tiny one so the
 * rules about what may be cached, and what a 401 throws away, can be checked
 * without a page.
 */
function fakeLocalStorage(): Storage {
  const map = new Map<string, string>();
  const store = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
  };
  // A real Storage is keyed by its stored names, which is what code iterating
  // `Object.keys(localStorage)` relies on; a plain object would only give indices.
  return new Proxy(store, {
    ownKeys: () => [...map.keys()],
    getOwnPropertyDescriptor: (target, key) =>
      typeof key === "string" && map.has(key)
        ? { value: map.get(key), enumerable: true, configurable: true, writable: true }
        : Reflect.getOwnPropertyDescriptor(target, key),
    get: (target, key) => {
      if (typeof key === "string" && map.has(key) && !(key in target)) return map.get(key);
      return Reflect.get(target, key);
    },
  }) as unknown as Storage;
}

function withStorage(run: (store: Storage) => void): void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const store = fakeLocalStorage();
  Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
  try {
    run(store);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}

test("the profile read is told apart from every other /auth call", () => {
  assert.equal(isProfileRead("/auth/me"), true);
  assert.equal(isProfileRead("/auth/me?fresh=1"), true);
  // Login, verify and sign-out are POSTs; a GET on any of them is not a profile.
  assert.equal(isProfileRead("/auth/logout"), false);
  assert.equal(isProfileRead("/auth/verify"), false);
});

test("nothing under /auth is kept as a generic page cache", () => {
  for (const path of ["/auth/me", "/auth/me?x=1", "/auth/logout", "/auth/init", "/auth/verify"]) {
    assert.equal(cacheableGet(path), false, path);
  }
  // A normal page still caches, which is what the offline view depends on.
  assert.equal(cacheableGet("/collection/abc"), true);
  assert.equal(cacheableGet("/economy/cooldowns"), true);
});

test("a 401 forgets the previous player's profile and pages, but keeps the art choice", () => {
  withStorage((store) => {
    store.setItem("akira.offline.v1", JSON.stringify({ me: { id: "old", displayName: "Old" }, gets: { "/collection/old": { at: 1, body: "{}" } } }));
    store.setItem("akira.collection.order.old", "auto");
    store.setItem("akira.collection.scroll.old", "on");
    store.setItem("akira-webui-theme", "akira:dark");
    store.setItem("akira-home-art", "/landing/hero-aki.jpg");

    forgetAccountOnUnauthorized();

    // The key may stay as an empty shell; what matters is that no profile and
    // no cached page is left in it to be served to the next person.
    const kept = store.getItem("akira.offline.v1");
    const parsed = kept ? (JSON.parse(kept) as { me: unknown; gets: Record<string, unknown> }) : null;
    assert.equal(parsed?.me ?? null, null, "profile cache");
    assert.deepEqual(parsed?.gets ?? {}, {}, "cached pages");
    assert.equal(store.getItem("akira.collection.order.old"), null, "local collection order");
    assert.equal(store.getItem("akira.collection.scroll.old"), null, "local scroll pref");
    // A device setting is not account data, so the next visit keeps its look.
    assert.equal(store.getItem("akira-home-art"), "/landing/hero-aki.jpg");
    assert.equal(store.getItem("akira-webui-theme"), "akira:dark");
  });
});

test("clearing the cache is safe to repeat", () => {
  withStorage(() => {
    clearCachedMe();
    forgetAccountOnUnauthorized();
    forgetAccountOnUnauthorized();
  });
});
