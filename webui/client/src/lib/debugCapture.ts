export type CapturedError = {
  at: string;
  kind: "error" | "unhandledrejection";
  message: string;
  stack: string | null;
  source: string | null;
  line: number | null;
  column: number | null;
};

const KEY = "akira.debug.errors.v1";
const LIMIT = 50;
const STACK_LIMIT = 4_000;

let entries: CapturedError[] = [];
let installed = false;

function trimStack(value: string | undefined | null): string | null {
  if (!value) return null;
  return value.length > STACK_LIMIT ? `${value.slice(0, STACK_LIMIT)}\n…[truncated]` : value;
}

function readPersisted(): CapturedError[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row): row is CapturedError =>
      Boolean(row) && typeof row === "object" && typeof (row as CapturedError).message === "string",
    ).slice(-LIMIT);
  } catch {
    return [];
  }
}

function persist(): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    /* Private mode or a full store. The in-memory list still works. */
  }
}

function push(entry: CapturedError): void {
  entries = [...entries, entry].slice(-LIMIT);
  persist();
}

/** Install once, before React renders, so early start-up failures are caught too. */
export function installDebugCapture(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  entries = readPersisted();
  window.addEventListener("error", (event) => {
    push({
      at: new Date().toISOString(),
      kind: "error",
      message: event.message || "Unknown error",
      stack: trimStack(event.error instanceof Error ? event.error.stack : null),
      source: event.filename || null,
      line: Number.isFinite(event.lineno) ? event.lineno : null,
      column: Number.isFinite(event.colno) ? event.colno : null,
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : String(reason ?? "Unhandled rejection");
    push({
      at: new Date().toISOString(),
      kind: "unhandledrejection",
      message,
      stack: trimStack(reason instanceof Error ? reason.stack : null),
      source: null,
      line: null,
      column: null,
    });
  });
}

export function readCapturedErrors(): CapturedError[] {
  return entries.slice();
}

export function clearCapturedErrors(): void {
  entries = [];
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* Nothing stored. */
  }
}
