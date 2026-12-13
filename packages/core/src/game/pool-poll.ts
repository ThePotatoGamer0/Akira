import { poolChoices, type BuffKind } from "./buffs.js";

/** One poll answer and how many votes it took. */
export type PollAnswer = { id: number; text: string; voteCount: number };

/**
 * What a server votes on: every buff a tier-4 pot could roll, minus the ones the
 * server already has running. Tracked pull is always added by the 10,000 goal,
 * so it is not a useful poll option.
 */
export function pollOptions(active: readonly BuffKind[] = []): BuffKind[] {
  const held = new Set(active);
  return poolChoices(4).filter((kind) => !held.has(kind));
}

function kindOf(text: string): BuffKind | null {
  const clean = text.toLowerCase();
  if (clean.includes("tracked pull")) return "tracked_pull";
  if (clean.includes("four cards")) return "four_cards";
  if (clean.includes("quality over quantity")) return "quality_over_quantity";
  if (clean.includes("featured series")) return "featured_series";
  if (clean.includes("shiny luck")) return "shiny_luck";
  if (clean.includes("burn value")) return "burn_value";
  if (clean.includes("drop cooldown")) return "drop_cooldown";
  if (clean.includes("grab cooldown")) return "grab_cooldown";
  return null;
}

/**
 * The buffs the poll sends into tonight's roll, most voted first. Ties go to the
 * answer listed first, the same order Discord shows them. An answer nobody can
 * place is skipped rather than fizzling the poll.
 */
export function pollWinners(labels: readonly string[], counts: readonly PollAnswer[] | null | undefined, slots: number): BuffKind[] {
  if (slots <= 0 || !counts) return [];
  const sorted = [...counts]
    // Discord answer IDs start at 1. Prefer the answer's own text; the labels
    // fallback is only for old data without it.
    .map((row) => ({ ...row, label: row.text || labels[row.id - 1] || "" }))
    .sort((left, right) => right.voteCount - left.voteCount || left.id - right.id);
  const winners: BuffKind[] = [];
  for (const row of sorted) {
    if (row.voteCount <= 0) break;
    const kind = kindOf(row.label);
    if (!kind || winners.includes(kind)) continue;
    winners.push(kind);
    if (winners.length >= slots) break;
  }
  return winners;
}

/** The same ranking for the embed poll, where the options are already buffs. */
export function pollWinnersByKind(options: readonly BuffKind[], counts: readonly number[], slots: number): BuffKind[] {
  if (slots <= 0) return [];
  return options
    .map((kind, index) => ({ kind, id: index + 1, count: Math.max(0, counts[index] ?? 0) }))
    .sort((left, right) => right.count - left.count || left.id - right.id)
    .filter((row) => row.count > 0)
    .slice(0, slots)
    .map((row) => row.kind);
}
