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

/** Which side of the other board a compare state mirrors. */
export function otherSide(side: "left" | "right"): "left" | "right" {
  return side === "left" ? "right" : "left";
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
  const next: CompareState = { ...state, [side]: { ...state[side], ...patch } };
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
