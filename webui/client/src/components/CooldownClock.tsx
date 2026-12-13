import { useEffect, useRef, useState } from "react";
import {
  TIMER_KEYS,
  clearUnready,
  markSeen,
  nextAnnouncements,
  showsReadyDot,
  timerIsReady,
  type Announced,
  type TimerEnds,
  type TimerKey,
  type TimerReady,
} from "../lib/cooldowns.js";

type TimerBody = {
  serverNow: number;
  drop: number;
  grab: number;
  daily: number;
  /** Omitted by an older server; then a zero-length deadline means ready. */
  ready?: TimerReady;
};

type Row = {
  key: TimerKey;
  label: string;
  /** Sentence used by the ready toast, matching the Discord reminder. */
  ready: string;
};

const ROWS: Row[] = [
  { key: "drop", label: "Drop", ready: "Your drop is ready." },
  { key: "grab", label: "Grab", ready: "Your grab is ready." },
  { key: "daily", label: "Daily", ready: "Your daily bits are ready." },
];

const POLL_MS = 20_000;

function remainingText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}

/** Clock in the header showing the three live cooldowns. Nothing is stored or listed. */
export function CooldownClock(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
}) {
  // Epoch milliseconds when each timer ends, already shifted onto this device's clock.
  const [ends, setEnds] = useState<TimerEnds | null>(null);
  // What the server said at the last poll. Readiness is this, not a comparison.
  const [ready, setReady] = useState<TimerReady | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<string[]>([]);
  const host = useRef<HTMLDivElement>(null);
  const announced = useRef<Announced | null>(null);
  // Timers the player has already seen ready. Kept per timer so using one does
  // not make another, already-seen timer look new.
  const [seen, setSeen] = useState<TimerReady>(() => ({ drop: false, grab: false, daily: false }));

  async function load() {
    const res = await props.fetchApi("/economy/cooldowns");
    if (!res.ok) return;
    const json = (await res.json()) as TimerBody;
    const skew = json.serverNow - Date.now();
    const nextEnds: TimerEnds = {
      drop: json.drop - skew,
      grab: json.grab - skew,
      daily: json.daily - skew,
    };
    const nextReady: TimerReady = json.ready ?? {
      drop: nextEnds.drop <= json.serverNow,
      grab: nextEnds.grab <= json.serverNow,
      daily: nextEnds.daily <= json.serverNow,
    };
    setEnds(nextEnds);
    setReady(nextReady);
    setSeen((current) => clearUnready(current, nextReady));
    // A timer that was running last poll and is ready now is announced once. The
    // first poll only records state, so a page load never toasts an old timer.
    const result = nextAnnouncements(announced.current, nextReady);
    announced.current = result.mark;
    if (result.ready.length > 0) {
      const lines = ROWS.filter((row) => result.ready.includes(row.key)).map((row) => row.ready);
      setToasts((list) => [...list, ...lines]);
    }
  }

  useEffect(() => {
    void load();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") setNow(Date.now());
    }, 1_000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      window.removeEventListener("focus", onFocus);
    };
  }, [props.fetchApi]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setTimeout(() => setToasts((current) => current.slice(1)), 8_000);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!host.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const remaining = (key: TimerKey) => (ends ? ends[key] - now : 0);
  const rowReady = (key: TimerKey) => {
    if (!ends || !ready) return false;
    // Between polls the countdown can run out on its own; a server "ready" is
    // final, so a finished timer never slips back to counting for a few ms.
    return timerIsReady(key, ends, ready, now);
  };
  const shownReady = Object.fromEntries(
    TIMER_KEYS.map((key) => [key, rowReady(key)]),
  ) as TimerReady;
  // Something is ready; the player sees it in the panel. The dot clears when they
  // open the clock and returns when another cooldown ends after that.
  const anyReady = ready !== null && showsReadyDot(shownReady, seen);

  function toggle() {
    setOpen((value) => {
      if (!value) setSeen((current) => markSeen(current, shownReady));
      return !value;
    });
  }

  return (
    <>
      <div className="notice-bell-host" ref={host}>
        <button
          type="button"
          className="notice-bell"
          aria-label={anyReady ? "Cooldowns, some ready" : "Cooldowns"}
          aria-expanded={open}
          onClick={toggle}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M12 7v5l3.2 2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {anyReady ? <span className="notice-count cooldown-ready" aria-hidden="true" /> : null}
        </button>
        {open ? (
          <div className="notice-panel cooldown-panel" role="dialog" aria-label="Cooldowns">
            <div className="notice-panel-head">
              <strong>Cooldowns</strong>
            </div>
            {ends === null ? (
              <p className="settings-hint">Reading your timers…</p>
            ) : (
              <ul className="cooldown-list">
                {ROWS.map((row) => {
                  const isReady = rowReady(row.key);
                  return (
                    <li
                      key={row.key}
                      className={isReady ? (seen[row.key] ? "cooldown-row ready seen" : "cooldown-row ready") : "cooldown-row"}
                    >
                      <span>{row.label}</span>
                      <time>{isReady ? "Ready" : remainingText(remaining(row.key))}</time>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}
      </div>
      {toasts.length > 0 ? (
        <div className="notice-toasts">
          {toasts.map((text) => (
            <button key={text} type="button" className="notice-toast" onClick={() => setToasts((list) => list.filter((item) => item !== text))}>
              {text}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
