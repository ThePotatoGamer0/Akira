/**
 * Cooldown bookkeeping for the header clock.
 *
 * The server sends, for each timer, when it ends and whether it is already done.
 * Readiness comes from `ready` rather than from comparing a deadline with the
 * local clock: a finished timer's deadline is `serverNow`, and the milliseconds
 * between the server stamping that and the response arriving are enough to push
 * it to the wrong side of "now", which made the clock flicker a ready timer back
 * to a few seconds and relight the dot for a drop that never happened.
 */

export type TimerKey = "drop" | "grab" | "daily";

export const TIMER_KEYS: readonly TimerKey[] = ["drop", "grab", "daily"];

/** Epoch milliseconds when each timer ends, already shifted onto this device. */
export type TimerEnds = Record<TimerKey, number>;

/** Whether each timer was ready as of the poll. */
export type TimerReady = Record<TimerKey, boolean>;

/** Which timers were ready as of the previous poll. */
export type Announced = TimerReady;

export type Announcement = {
  /** Timers that just became ready, in display order. */
  ready: TimerKey[];
  /** The state to carry into the next poll. */
  mark: Announced;
};

/**
 * Compare this poll with the last one.
 *
 * `previous` is null on the first poll of a page: that call records the state
 * without announcing anything, so opening the page with a finished timer doesn't
 * pop a toast for something that happened while the tab was closed.
 */
export function nextAnnouncements(previous: Announced | null, ready: TimerReady): Announcement {
  if (previous === null) {
    return { ready: [], mark: { drop: ready.drop, grab: ready.grab, daily: ready.daily } };
  }
  const fresh: TimerKey[] = [];
  const mark = { ...previous };
  for (const key of TIMER_KEYS) {
    if (ready[key] && !previous[key]) fresh.push(key);
    mark[key] = ready[key];
  }
  return { ready: fresh, mark };
}

/**
 * Whether a timer's countdown is spent as of `now`. Used only between polls, to
 * stop the display counting a timer that has visibly run out; a timer the server
 * has said is ready stays ready whatever the local clock claims.
 */
export function timerIsReady(key: TimerKey, ends: TimerEnds, serverReady: TimerReady, now: number): boolean {
  return serverReady[key] || ends[key] <= now;
}

/** True when any cooldown is ready, which is what the header dot means. */
export function anyCooldownReady(ready: TimerReady): boolean {
  return TIMER_KEYS.some((key) => ready[key]);
}

/** The set of ready timers, as a stable key. */
export function readyKey(ready: TimerReady): string {
  return TIMER_KEYS.filter((key) => ready[key]).join(",");
}

/**
 * Whether the header dot should show.
 *
 * A ready timer lights it until the player has looked: opening the clock counts
 * as seeing whatever ended, so `dismissed` holds the ready set that was read. It
 * comes back only when the ready set changes — another cooldown ends, or one the
 * player dismissed is used and finishes again.
 */
export function showsReadyDot(ready: TimerReady, dismissed: string | null): boolean {
  if (!anyCooldownReady(ready)) return false;
  return readyKey(ready) !== dismissed;
}
