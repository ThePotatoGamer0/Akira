import { useEffect, useRef, useState } from "react";

type TimersResponse = { serverNow: number; drop: number; grab: number; daily: number };
type TimerKey = "drop" | "grab" | "daily";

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
  const [ends, setEnds] = useState<Record<TimerKey, number> | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<string[]>([]);
  const host = useRef<HTMLDivElement>(null);
  const announced = useRef<Record<TimerKey, boolean> | null>(null);

  async function load() {
    const res = await props.fetchApi("/economy/cooldowns");
    if (!res.ok) return;
    const json = (await res.json()) as TimersResponse;
    const skew = json.serverNow - Date.now();
    const next = {
      drop: json.drop - skew,
      grab: json.grab - skew,
      daily: json.daily - skew,
    };
    setEnds(next);
    // A timer that was running and came back as ready is announced once.
    const current = announced.current;
    if (current === null) {
      // First poll only records state, so a page load doesn't toast old timers.
      announced.current = {
        drop: next.drop <= Date.now(),
        grab: next.grab <= Date.now(),
        daily: next.daily <= Date.now(),
      };
      return;
    }
    const ready: string[] = [];
    for (const row of ROWS) {
      const done = next[row.key] <= Date.now();
      if (done && !current[row.key]) ready.push(row.ready);
      current[row.key] = done;
    }
    if (ready.length > 0) setToasts((list) => [...list, ...ready]);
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
  const soonest = ends ? Math.min(...ROWS.map((row) => remaining(row.key))) : 0;
  const allReady = ends !== null && soonest <= 0;

  return (
    <>
      <div className="notice-bell-host" ref={host}>
        <button
          type="button"
          className="notice-bell"
          aria-label={allReady ? "Cooldowns, all ready" : "Cooldowns"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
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
          {allReady ? <span className="notice-count cooldown-ready" aria-hidden="true" /> : null}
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
                  const ms = remaining(row.key);
                  const ready = ms <= 0;
                  return (
                    <li key={row.key} className={ready ? "cooldown-row ready" : "cooldown-row"}>
                      <span>{row.label}</span>
                      <time>{ready ? "Ready" : remainingText(ms)}</time>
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
