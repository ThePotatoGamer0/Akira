/**
 * Which home artwork a player sees.
 *
 * The plate rotates through the whole pool by default. A player who has picked
 * one piece keeps it on every visit instead, on this device, in both directions
 * of the sign-in gate: the choice is made before the account exists on the
 * landing page, so it cannot live on the server with the other preferences.
 */

import { HEROES } from "./heroArt.js";

export const ART_STORAGE_KEY = "akira-home-art";

/** The stored choice. `null` means the rotation. */
export type ArtChoice = string | null;

/** Every piece the player could have chosen. */
export const HERO_SOURCES: readonly string[] = HEROES.map((hero) => hero.src);

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // A blocked storage is a rotation, not a crash.
    return null;
  }
}

/**
 * The chosen piece, or `null` for the rotation. Anything that is no longer in
 * the pool (an art that was removed, a hand-edited value) reads as the rotation,
 * so a stale choice can never leave the page without a plate.
 */
export function readArtChoice(known: readonly string[] = HERO_SOURCES): ArtChoice {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(ART_STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (!raw || !known.includes(raw)) return null;
  return raw;
}

/** Save a choice, or `null` to go back to the rotation. */
export function writeArtChoice(choice: ArtChoice): void {
  try {
    const store = storage();
    if (!store) return;
    if (choice === null) store.removeItem(ART_STORAGE_KEY);
    else store.setItem(ART_STORAGE_KEY, choice);
  } catch {
    // Storage full or blocked: the page still shows whatever it was showing.
  }
}
