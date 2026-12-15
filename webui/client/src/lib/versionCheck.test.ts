import assert from "node:assert/strict";
import test from "node:test";
import {
  FORCE_RELOAD_AFTER_API_AGE_MS,
  FORCE_RELOAD_COOLDOWN_MS,
  classifyVersionMismatch,
  compareVersions,
  shouldForceReload,
} from "./versionCheck.js";

test("versions compare including hotfix suffixes", () => {
  assert.equal(compareVersions("1.6.4", "1.6.5")! < 0, true);
  assert.equal(compareVersions("1.6.5", "1.6.5"), 0);
  assert.equal(compareVersions("1.6.2-hotfix", "1.6.2")! > 0, true);
  assert.equal(compareVersions("1.6.2-hotfix", "1.6.2-hotfix-2")! < 0, true);
  assert.equal(compareVersions("1.6.5", "unknown"), null);
});

test("mismatch direction matches client vs API version", () => {
  assert.equal(classifyVersionMismatch("1.6.5", "1.6.4"), "api-older");
  assert.equal(classifyVersionMismatch("1.6.4", "1.6.5"), "api-newer");
  assert.equal(classifyVersionMismatch("1.6.5", "1.6.5"), null);
});

test("newer API only forces reload after the API grace period and respects cooldown", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const oldApiBuild = new Date(now - FORCE_RELOAD_AFTER_API_AGE_MS - 1).toISOString();
  const freshApiBuild = new Date(now - 30 * 60 * 1000).toISOString();
  const base = { clientVersion: "1.6.4", apiVersion: "1.6.5", now, lastReloadAt: null };

  assert.equal(shouldForceReload({ ...base, apiBuildTime: null }), false);
  assert.equal(shouldForceReload({ ...base, apiBuildTime: freshApiBuild }), false);
  assert.equal(shouldForceReload({ ...base, apiBuildTime: oldApiBuild }), true);
  assert.equal(
    shouldForceReload({ ...base, apiBuildTime: oldApiBuild, lastReloadAt: now - FORCE_RELOAD_COOLDOWN_MS + 1000 }),
    false,
  );
  assert.equal(
    shouldForceReload({ ...base, apiBuildTime: oldApiBuild, lastReloadAt: now - FORCE_RELOAD_COOLDOWN_MS - 1 }),
    true,
  );
  // An older API never reloads the client.
  assert.equal(
    shouldForceReload({ ...base, clientVersion: "1.6.5", apiVersion: "1.6.4", apiBuildTime: oldApiBuild }),
    false,
  );
});
