import assert from "node:assert/strict";
import test from "node:test";
import {
  anyCooldownReady,
  clearUnready,
  markSeen,
  nextAnnouncements,
  showsReadyDot,
  timerIsReady,
  type TimerReady,
} from "./cooldowns.js";

const T0 = 1_800_000_000_000;
const none: TimerReady = { drop: false, grab: false, daily: false };
const all: TimerReady = { drop: true, grab: true, daily: true };

test("the first poll only records state, so a reload doesn't toast old timers", () => {
  const first = nextAnnouncements(null, { drop: false, grab: false, daily: true });
  assert.deepEqual(first.ready, []);
  assert.deepEqual(first.mark, { drop: false, grab: false, daily: true });
});

test("a timer that was running and is now ready is announced once", () => {
  const next = nextAnnouncements(none, { drop: true, grab: false, daily: false });
  assert.deepEqual(next.ready, ["drop"]);
  assert.equal(next.mark.drop, true);
});

test("a timer already ready on the first poll is never announced later", () => {
  const before = nextAnnouncements(null, { drop: true, grab: false, daily: false }).mark;
  assert.deepEqual(nextAnnouncements(before, { drop: true, grab: false, daily: false }).ready, []);
});

test("two timers ending together are announced together", () => {
  const next = nextAnnouncements(none, { drop: true, grab: true, daily: false });
  assert.deepEqual(next.ready, ["drop", "grab"]);
});

test("a timer that is used and starts again can be announced again", () => {
  const spent = { drop: true, grab: false, daily: false };
  const running = nextAnnouncements(spent, { drop: false, grab: false, daily: false });
  assert.equal(running.mark.drop, false);
  assert.deepEqual(nextAnnouncements(running.mark, spent).ready, ["drop"]);
});

test("the dot means something is ready, not everything", () => {
  assert.equal(anyCooldownReady(none), false);
  assert.equal(anyCooldownReady({ drop: true, grab: false, daily: false }), true);
  assert.equal(anyCooldownReady(all), true);
});

test("a timer the server calls ready stays ready even if the local clock is behind", () => {
  // The server says done, but the shifted deadline still looks a few ms away.
  assert.equal(timerIsReady("drop", { drop: T0 + 40, grab: T0, daily: T0 }, all, T0), true);
  // The server hasn't seen it end yet; the local clock has caught up.
  assert.equal(timerIsReady("drop", { drop: T0 - 1, grab: T0, daily: T0 }, none, T0), true);
  assert.equal(timerIsReady("drop", { drop: T0 + 5_000, grab: T0, daily: T0 }, none, T0), false);
});

test("opening the clock clears the dot, and only a new ending brings it back", () => {
  const drop = { drop: true, grab: false, daily: false };
  // Nothing ready: no dot, nothing to see.
  assert.equal(showsReadyDot(none, none), false);
  // A drop ends: dot on.
  assert.equal(showsReadyDot(drop, none), true);
  // The player opens the clock: every ready timer is seen.
  const seen = markSeen(none, drop);
  assert.equal(showsReadyDot(drop, seen), false);
  // Later polls with the same ready set keep it off.
  assert.equal(showsReadyDot({ drop: true, grab: false, daily: false }, seen), false);
  // A second cooldown ends: only the new one lights the dot.
  assert.equal(showsReadyDot({ drop: true, grab: true, daily: false }, seen), true);
  assert.equal(showsReadyDot({ drop: true, grab: true, daily: false }, markSeen(seen, { drop: true, grab: true, daily: false })), false);
});

test("using a cooldown does not relight the dot for another ready timer", () => {
  const both = { drop: true, grab: true, daily: false };
  const seen = markSeen(none, both);
  // Drop is used while Grab is still ready. Nothing new ended.
  const afterUse = clearUnready(seen, { drop: false, grab: true, daily: false });
  assert.equal(showsReadyDot({ drop: false, grab: true, daily: false }, afterUse), false);
  // Drop ends again later: that is a new ending, so the dot returns.
  assert.equal(showsReadyDot(both, afterUse), true);
});

test("zero-vote timers stay unseen without creating a dot", () => {
  const seen = clearUnready(none, none);
  assert.equal(anyCooldownReady(none), false);
  assert.equal(showsReadyDot(none, seen), false);
});
