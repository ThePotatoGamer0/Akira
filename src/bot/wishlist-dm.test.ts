import assert from "node:assert/strict";
import test from "node:test";
import { mergeHeadsUps } from "./wishlist-dm.js";

test("a watcher keeps every name the drop found, even when the later query has a subset", () => {
  const merged = mergeHeadsUps(
    [{ discordId: "watcher", names: ["Denji", "Aki"] }],
    [{ discordId: "watcher", names: ["Denji"], grabbedBy: ["grabber"] }],
  );
  assert.deepEqual(merged.get("watcher"), {
    discordId: "watcher",
    names: ["Denji", "Aki"],
    grabbedBy: ["grabber", null],
  });
});

test("a watcher missing from the later query still gets their drop-time names", () => {
  const merged = mergeHeadsUps(
    [{ discordId: "watcher", names: ["Denji", "Aki"] }],
    [],
  );
  assert.deepEqual(merged.get("watcher"), {
    discordId: "watcher",
    names: ["Denji", "Aki"],
    grabbedBy: [null, null],
  });
});
