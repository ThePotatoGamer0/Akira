import type { CollectionOrder } from "./collectionView.js";

/** One side of the side-by-side compare view. */
export type CompareSide = {
  userId: string;
  q: string;
  order: CollectionOrder;
  /** Only characters the viewer is watching. */
  want: boolean;
};

export type CompareState = {
  left: CompareSide;
  right: CompareSide;
  /** When on, typing or sorting on either side copies to the other. */
  linked: boolean;
};

/** The player shown on the other board. */
export function otherPlayer(state: CompareState, side: "left" | "right"): string {
  return state[otherSide(side)].userId;
}

/**
 * What a side's Wished button looks for: the other board's player. Comparing
 * your binder against theirs shows what they want from you, and their binder
 * against yours shows what you want from them — the two halves of a trade.
 */
export function wantQuery(state: CompareState, side: "left" | "right", meId: string): "1" | "owner" | null {
  const other = otherPlayer(state, side);
  // Both boards on the same player has nothing to compare, so nothing to trade either.
  if (other === state[side].userId) return null;
  return other === meId ? "1" : "owner";
}

/** Which side of the other board a compare state mirrors. */
export function otherSide(side: "left" | "right"): "left" | "right" {
  return side === "left" ? "right" : "left";
}

/**
 * The wishlist now follows the other board, so a toggle made before the player
 * change would silently mean something else.
 */
export function dropSwapWants(state: CompareState, a: "left" | "right", b: "left" | "right"): CompareState {
  return {
    ...state,
    [a]: state[a].userId === state[b].userId ? state[a] : { ...state[a], want: false },
  };
}

/**
 * Apply an edit to one side. With the link on, search and sort copy across;
 * the player being viewed and the wishlist toggle stay per side.
 */
export function editCompare(
  state: CompareState,
  side: "left" | "right",
  patch: Partial<CompareSide>,
): CompareState {
  let next: CompareState = { ...state, [side]: { ...state[side], ...patch } };
  if (patch.userId !== undefined) next = dropSwapWants(next, side, otherSide(side));
  if (!state.linked) return next;
  const mirror: Partial<CompareSide> = {};
  if (patch.q !== undefined) mirror.q = patch.q;
  if (patch.order !== undefined) mirror.order = patch.order;
  if (Object.keys(mirror).length === 0) return next;
  const other = otherSide(side);
  return { ...next, [other]: { ...next[other], ...mirror } };
}

/** Toggling the link on pulls the right side onto the left's search and sort. */
export function setLinked(state: CompareState, linked: boolean): CompareState {
  if (!linked) return { ...state, linked };
  return {
    ...state,
    linked,
    right: { ...state.right, q: state.left.q, order: state.left.order },
  };
}
