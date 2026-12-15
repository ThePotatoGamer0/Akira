import assert from "node:assert/strict";
import test from "node:test";
import { adminDiscordIds, isAdminUser } from "./admin.js";

test("bootstrap admin ids parse from the environment", () => {
  const env = { AKIRA_ADMIN_DISCORD_IDS: " 111 , 222,, " };
  assert.deepEqual([...adminDiscordIds(env)], ["111", "222"]);
  assert.equal(isAdminUser({ discordId: "111", isAdmin: false }, env), true);
  assert.equal(isAdminUser({ discordId: "333", isAdmin: false }, env), false);
  assert.equal(isAdminUser({ discordId: "333", isAdmin: true }, env), true);
});

test("an unset or blank admin list keeps the original host account", () => {
  assert.equal(isAdminUser({ discordId: "639906782658953256", isAdmin: false }, {}), true);
  assert.equal(isAdminUser({ discordId: "639906782658953256", isAdmin: false }, { AKIRA_ADMIN_DISCORD_IDS: "   " }), true);
  assert.equal(isAdminUser({ discordId: "123", isAdmin: false }, {}), false);
  assert.equal(isAdminUser({ discordId: "123", isAdmin: false }, { AKIRA_ADMIN_DISCORD_IDS: "123" }), true);
});
