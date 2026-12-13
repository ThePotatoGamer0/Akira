import assert from "node:assert/strict";
import test from "node:test";
import { checkRateLimit, resetRateLimits } from "./rateLimit.js";

test("a rate limit allows the budget and then refuses", () => {
  resetRateLimits();
  const key = "lookup:test";
  for (let i = 0; i < 20; i += 1) assert.equal(checkRateLimit(key, 20, 60_000, 1_000), true);
  assert.equal(checkRateLimit(key, 20, 60_000, 1_000), false);
});

test("the window resets", () => {
  resetRateLimits();
  assert.equal(checkRateLimit("init:test", 1, 60_000, 1_000), true);
  assert.equal(checkRateLimit("init:test", 1, 60_000, 2_000), false);
  assert.equal(checkRateLimit("init:test", 1, 60_000, 61_001), true);
});
