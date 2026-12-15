import assert from "node:assert/strict";
import test from "node:test";
import { parseAliases } from "./aliases.js";

test("parseAliases reads string arrays and ignores malformed data", () => {
  assert.deepEqual(parseAliases('["Aki", "Hayakawa"]'), ["Aki", "Hayakawa"]);
  assert.deepEqual(parseAliases('["Aki", 3, null]'), ["Aki"]);
  assert.deepEqual(parseAliases("not json"), []);
  assert.deepEqual(parseAliases(null), []);
  assert.deepEqual(parseAliases('{"aki":true}'), []);
});
