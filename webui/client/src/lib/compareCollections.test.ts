import assert from "node:assert/strict";
import test from "node:test";
import { dropSwapWants, editCompare, wantQuery, type CompareState } from "./compareCollections.js";

const me = "player-me";
const them = "player-them";

function board(leftPlayer: string, rightPlayer: string, want = false): CompareState {
  return {
    left: { userId: leftPlayer, q: "", order: "auto", want },
    right: { userId: rightPlayer, q: "", order: "auto", want },
    linked: false,
  };
}

test("your binder looks for what the other player wants", () => {
  const state = board(me, them);
  assert.equal(wantQuery(state, "left", me), "owner");
});

test("their binder looks for what you want", () => {
  const state = board(me, them);
  assert.equal(wantQuery(state, "right", me), "1");
});

test("the role follows the player, not the side", () => {
  const state = board(them, me);
  assert.equal(wantQuery(state, "left", me), "1");
  assert.equal(wantQuery(state, "right", me), "owner");
});

test("the same player on both boards has no wishlist to compare", () => {
  assert.equal(wantQuery(board(me, me), "left", me), null);
  assert.equal(wantQuery(board(them, them), "right", me), null);
});

test("an unrelated watcher still compares against the other board's owner", () => {
  // Signed in as someone who is on neither board: whichever binder you show,
  // the toggle reads the wishlist of the player beside it.
  const state = board("player-a", "player-b");
  assert.equal(wantQuery(state, "left", me), "owner");
  assert.equal(wantQuery(state, "right", me), "owner");
});

test("changing the player clears a stale wishlist toggle", () => {
  const state = board(me, them, true);
  const next = editCompare(state, "left", { userId: "player-a" });
  assert.equal(next.left.want, false);
  assert.equal(next.right.want, true);
});

test("a same-player swap keeps the toggle, since nothing about it changes", () => {
  const state = board(me, me, true);
  const next = dropSwapWants(state, "left", "right");
  assert.equal(next.left.want, true);
});

test("rewriting a side's search leaves its toggle alone", () => {
  const state = board(me, them, true);
  const next = editCompare(state, "left", { q: "makima" });
  assert.equal(next.left.want, true);
});
