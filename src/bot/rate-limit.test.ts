import assert from "node:assert/strict";
import { test } from "node:test";
import { allowCommand, rateLimitFor, resetRateLimits } from "./rate-limit.js";
import type { AkiraCommand } from "../types/commands.js";

function command(name: string, rateLimitMs?: number | null): AkiraCommand {
  return {
    data: { name } as AkiraCommand["data"],
    execute: async () => undefined,
    ...(rateLimitMs === undefined ? {} : { rateLimitMs }),
  };
}

test("every command has a default limit and /ping has none", () => {
  assert.equal(rateLimitFor(command("drop")), 5_000);
  assert.equal(rateLimitFor(command("multitrade")), 30_000);
  assert.equal(rateLimitFor(command("give")), 30_000);
  assert.equal(rateLimitFor(command("ping")), null);
  assert.equal(rateLimitFor(command("drop", null)), null);
  assert.equal(rateLimitFor(command("drop", 1_000)), 1_000);
});

test("a command inside its limit is dropped, a different one still runs", () => {
  resetRateLimits();
  const drop = command("drop");
  const burn = command("burn");
  assert.equal(allowCommand("alice", drop, 1_000), true);
  assert.equal(allowCommand("alice", drop, 1_500), false);
  // Another player and another command are unaffected.
  assert.equal(allowCommand("bob", drop, 1_500), true);
  assert.equal(allowCommand("alice", burn, 1_500), true);
  assert.equal(allowCommand("alice", drop, 6_000), true);
  resetRateLimits();
});

test("/ping is never throttled", () => {
  resetRateLimits();
  const ping = command("ping");
  assert.equal(allowCommand("alice", ping, 1_000), true);
  assert.equal(allowCommand("alice", ping, 1_001), true);
  assert.equal(allowCommand("alice", ping, 1_002), true);
});
