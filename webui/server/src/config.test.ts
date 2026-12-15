import assert from "node:assert/strict";
import test from "node:test";
import { loadServerConfig } from "./config.js";

test("production refuses to boot without a real SESSION_SECRET", () => {
  assert.throws(() => loadServerConfig({ NODE_ENV: "production", AKIRA_INTERNAL_SECRET: "internal" }));
  assert.throws(() =>
    loadServerConfig({
      NODE_ENV: "production",
      AKIRA_INTERNAL_SECRET: "internal",
      SESSION_SECRET: "dev-change-me",
    }),
  );
});

test("production refuses to boot without AKIRA_INTERNAL_SECRET", () => {
  assert.throws(() =>
    loadServerConfig({ NODE_ENV: "production", SESSION_SECRET: "a-real-session-secret" }),
  );
});

test("production accepts configured secrets and defaults preserve dev behavior", () => {
  const prod = loadServerConfig({
    NODE_ENV: "production",
    SESSION_SECRET: "s".repeat(32),
    AKIRA_INTERNAL_SECRET: "i".repeat(32),
  });
  assert.equal(prod.isProduction, true);
  assert.equal(prod.port, 3333);
  assert.equal(prod.trustProxy, 1);
  assert.equal(prod.trustCloudflare, true);

  const dev = loadServerConfig({});
  assert.equal(dev.sessionSecret, "dev-change-me");
  assert.equal(dev.trustProxy, 1);
  assert.equal(loadServerConfig({ TRUST_PROXY: "false" }).trustProxy, false);
  assert.equal(loadServerConfig({ TRUST_CLOUDFLARE: "0" }).trustCloudflare, false);
});

test("invalid ports are rejected", () => {
  assert.throws(() => loadServerConfig({ WEBUI_SERVER_PORT: "not-a-port" }));
});
