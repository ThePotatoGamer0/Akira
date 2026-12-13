import assert from "node:assert/strict";
import test from "node:test";
import { pollOptions, pollWinners, pollWinnersByKind, type PollAnswer } from "./pool-poll.js";

const answer = (id: number, text: string, voteCount: number): PollAnswer => ({ id, text, voteCount });

test("the most voted buff wins the single slot", () => {
  const winners = pollWinners(
    ["Drop cooldown", "Grab cooldown", "Four cards"],
    [answer(1, "Drop cooldown", 4), answer(2, "Grab cooldown", 9), answer(3, "Four cards", 2)],
    1,
  );
  assert.deepEqual(winners, ["grab_cooldown"]);
});

test("fifty thousand takes the top two, most voted first", () => {
  const winners = pollWinners(
    ["Shiny luck", "Quality over quantity", "Four cards", "Tracked pull"],
    [answer(1, "Shiny luck", 5), answer(2, "Quality over quantity", 8), answer(3, "Four cards", 1), answer(4, "Tracked pull", 6)],
    2,
  );
  assert.deepEqual(winners, ["quality_over_quantity", "tracked_pull"]);
});

test("a tie goes to the answer listed first", () => {
  const winners = pollWinners(["Four cards", "Burn value"], [answer(2, "Burn value", 3), answer(1, "Four cards", 3)], 1);
  assert.deepEqual(winners, ["four_cards"]);
});

test("an answer nobody voted for is never a winner", () => {
  assert.deepEqual(pollWinners(["Four cards"], [answer(1, "Four cards", 0)], 1), []);
  assert.deepEqual(pollWinners(["Four cards"], null, 1), []);
  assert.deepEqual(pollWinners(["Four cards"], [answer(1, "Four cards", 5)], 0), []);
});

test("a winner the roll cannot place is skipped for the next one down", () => {
  const winners = pollWinners(["Something odd", "Shiny luck"], [answer(1, "Something odd", 9), answer(2, "Shiny luck", 1)], 2);
  assert.deepEqual(winners, ["shiny_luck"]);
});

test("poll labels read back as the buffs they name", () => {
  const labels = [
    "Drop cooldown",
    "Grab cooldown",
    "Burn value",
    "Four cards",
    "Shiny luck",
    "Featured series",
    "Quality over quantity",
    "Tracked pull",
  ];
  const expected = [
    "drop_cooldown",
    "grab_cooldown",
    "burn_value",
    "four_cards",
    "shiny_luck",
    "featured_series",
    "quality_over_quantity",
    "tracked_pull",
  ];
  const winners = pollWinners(
    labels,
    labels.map((text, index) => answer(index + 1, text, labels.length - index)),
    labels.length,
  );
  assert.deepEqual(winners, expected);
});

test("embed reaction counts pick the top one or two numbered options", () => {
  const options = ["grab_cooldown", "drop_cooldown", "four_cards"] as const;
  assert.deepEqual(pollWinnersByKind(options, [2, 5, 1], 1), ["drop_cooldown"]);
  assert.deepEqual(pollWinnersByKind(options, [2, 5, 3], 2), ["drop_cooldown", "four_cards"]);
  assert.deepEqual(pollWinnersByKind(options, [0, 0, 0], 2), []);
  assert.deepEqual(pollWinnersByKind(options, [4, 4, 1], 1), ["grab_cooldown"]);
});

test("the poll leaves out active buffs and never asks about tracked pull", () => {
  assert.deepEqual(pollOptions(["grab_cooldown", "tracked_pull"]), [
    "drop_cooldown",
    "shiny_luck",
    "four_cards",
  ]);
});
