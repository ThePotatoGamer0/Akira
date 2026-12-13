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

/** Mark every timer that is ready now as seen. */
export function markSeen(seen: TimerReady, ready: TimerReady): TimerReady {
  return {
    drop: seen.drop || ready.drop,
    grab: seen.grab || ready.grab,
    daily: seen.daily || ready.daily,
  };
}

/**
 * Forget a timer the moment it stops being ready. Using a cooldown starts it
 * again, so its next ending has to be allowed to light the dot even if the
 * previous ending was already seen.
 */
export function clearUnready(seen: TimerReady, ready: TimerReady): TimerReady {
  return {
    drop: ready.drop ? seen.drop : false,
    grab: ready.grab ? seen.grab : false,
    daily: ready.daily ? seen.daily : false,
  };
}

/**
 * Whether the header dot should show.
 *
 * The dot is per timer, not per ready set: opening the clock marks the timers
 * that are ready as seen, and using one of those timers clears only its mark.
 * That way using Drop while Grab is also ready cannot make the dot look new.
 */
export function showsReadyDot(ready: TimerReady, seen: TimerReady): boolean {
  return TIMER_KEYS.some((key) => ready[key] && !seen[key]);
}
