import assert from "node:assert/strict";
import test from "node:test";
import { ART_STORAGE_KEY, HERO_SOURCES, readArtChoice, writeArtChoice } from "./artPref.js";

/** The smallest localStorage the module touches. */
function fakeStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

function withStorage(store: Storage | null, run: () => void): void {
  const globals = globalThis as { localStorage?: Storage };
  const before = globals.localStorage;
  if (store) globals.localStorage = store;
  else delete globals.localStorage;
  try {
    run();
  } finally {
    if (before) globals.localStorage = before;
    else delete globals.localStorage;
  }
}

const makima = HERO_SOURCES[0]!;

test("no choice means the rotation", () => {
  withStorage(fakeStorage(), () => assert.equal(readArtChoice(), null));
});

test("a saved piece comes back", () => {
  const store = fakeStorage();
  withStorage(store, () => {
    writeArtChoice(makima);
    assert.equal(readArtChoice(), makima);
    assert.equal(store.getItem(ART_STORAGE_KEY), makima);
  });
});

test("clearing goes back to the rotation", () => {
  const store = fakeStorage({ [ART_STORAGE_KEY]: makima });
  withStorage(store, () => {
    writeArtChoice(null);
    assert.equal(readArtChoice(), null);
    assert.equal(store.getItem(ART_STORAGE_KEY), null);
  });
});

test("a piece that left the pool reads as the rotation, not a broken plate", () => {
  withStorage(fakeStorage({ [ART_STORAGE_KEY]: "/landing/hero-nobody.jpg" }), () => {
    assert.equal(readArtChoice(), null);
  });
});

test("storage that throws is a rotation, never a crash", () => {
  const angry = {
    get length() {
      throw new Error("blocked");
    },
    clear: () => {},
    getItem: () => {
      throw new Error("blocked");
    },
    key: () => null,
    removeItem: () => {},
    setItem: () => {
      throw new Error("blocked");
    },
  } as unknown as Storage;
  withStorage(angry, () => {
    assert.equal(readArtChoice(), null);
    assert.doesNotThrow(() => writeArtChoice(makima));
  });
});

test("no localStorage at all is a rotation", () => {
  withStorage(null, () => assert.equal(readArtChoice(), null));
});
