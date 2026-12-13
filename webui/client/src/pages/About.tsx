import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { LegalFooter } from "../lib/legalLinks.js";
import { apiDebugInfo } from "../lib/api.js";
import {
  DEBUG_CONTACT,
  browserLabel,
  collectDebugInfo,
  copyText,
  debugFileName,
  deviceLabel,
  downloadJson,
  osLabel,
  type ProbeApi,
} from "../lib/debugInfo.js";
import { readCapturedErrors } from "../lib/debugCapture.js";
import type { Me } from "../types/index.js";

type HealthState = {
  checking: boolean;
  ok: boolean | null;
  status: number | null;
  latencyMs: number | null;
  version: string | null;
  checkedAt: string | null;
  error: string | null;
};

function media(query: string): boolean {
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

function healthLabel(health: HealthState): string {
  if (health.checking) return "Checking…";
  if (health.ok === null) return "Not checked yet";
  if (health.ok) return "Reachable";
  return "Unreachable";
}

export function AboutPage(props: {
  me: Me | null;
  apiUp: boolean;
  loading: boolean;
  isDiscordActivity: boolean;
  probeApi: ProbeApi;
}) {
  const [health, setHealth] = useState<HealthState>({
    checking: true,
    ok: null,
    status: null,
    latencyMs: null,
    version: null,
    checkedAt: null,
    error: null,
  });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [payload, setPayload] = useState<string | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const api = useMemo(() => apiDebugInfo(), []);
  const browser = browserLabel(navigator.userAgent);
  const os = osLabel(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  const device = deviceLabel(navigator.userAgent, navigator.maxTouchPoints);
  const standalone =
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone) ||
    media("(display-mode: standalone)");
  const recentErrors = readCapturedErrors();

  const checkHealth = useCallback(async () => {
    setHealth((current) => ({ ...current, checking: true, error: null }));
    const started = performance.now();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await props.probeApi("/health", { signal: controller.signal });
      const body = (await res.json().catch(() => null)) as { ok?: unknown; version?: unknown } | null;
      setHealth({
        checking: false,
        ok: res.ok && body?.ok === true,
        status: res.status,
        latencyMs: Math.round(performance.now() - started),
        version: typeof body?.version === "string" ? body.version : null,
        checkedAt: new Date().toISOString(),
        error: null,
      });
    } catch (err) {
      setHealth({
        checking: false,
        ok: false,
        status: null,
        latencyMs: Math.round(performance.now() - started),
        version: null,
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      window.clearTimeout(timer);
    }
  }, [props.probeApi]);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  async function buildPayload(): Promise<{ text: string; name: string }> {
    const info = await collectDebugInfo(
      {
        me: props.me
          ? { id: props.me.id, displayName: props.me.displayName, isAdmin: props.me.isAdmin }
          : null,
        apiUp: props.apiUp,
        loading: props.loading,
        isDiscordActivity: props.isDiscordActivity,
        probeApi: props.probeApi,
      },
      setProgress,
    );
    const text = JSON.stringify(info, null, 2);
    const name = debugFileName();
    setPayload(text);
    setFilename(name);
    return { text, name };
  }

  async function exportJson() {
    setBusy(true);
    setStatus(null);
    setProgress("Starting debug export…");
    try {
      const { text, name } = await buildPayload();
      downloadJson(text, name);
      setStatus(`Downloaded ${name}.`);
    } catch (err) {
      setStatus(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  async function copyJson() {
    setBusy(true);
    setStatus(null);
    setProgress("Preparing debug export…");
    try {
      const text = payload ?? (await buildPayload()).text;
      const copied = await copyText(text);
      if (copied) {
        setStatus("Copied the debug information. Send it to the contact below.");
      } else {
        setShowRaw(true);
        setStatus("Clipboard access was blocked. Copy the raw export below instead.");
      }
    } catch (err) {
      setStatus(`Copy failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  return (
    <div className="about-page">
      <div className="about-head">
        <h2 className="page-title">
          <span className="gradient-text">About</span>
        </h2>
        <p className="about-lead">
          Technical details about this WebUI client and the API it is talking to.
        </p>
      </div>

      <div className="about-grid">
        <section className="panel about-card">
          <h3>Client</h3>
          <dl className="about-list">
            <dt>Version</dt>
            <dd>{__AKIRA_CLIENT_VERSION__}</dd>
            <dt>Built</dt>
            <dd>{new Date(__AKIRA_BUILD_TIME__).toLocaleString()}</dd>
            <dt>Mode</dt>
            <dd>{props.isDiscordActivity ? "Discord Activity" : standalone ? "Installed / standalone" : "Browser tab"}</dd>
            <dt>Signed in</dt>
            <dd>{props.me ? `${props.me.displayName}${props.me.isAdmin ? " (admin)" : ""}` : props.loading ? "Checking…" : "No"}</dd>
          </dl>
        </section>

        <section className="panel about-card">
          <h3>API</h3>
          <dl className="about-list">
            <dt>Status</dt>
            <dd className={health.ok === false ? "about-bad" : health.ok ? "about-good" : ""}>
              {healthLabel(health)}
              {health.status !== null ? ` · HTTP ${health.status}` : ""}
              {health.latencyMs !== null ? ` · ${health.latencyMs} ms` : ""}
            </dd>
            <dt>Version</dt>
            <dd>{health.version ?? "Unknown"}</dd>
            <dt>Endpoint</dt>
            <dd><code>{api.healthAbsolute}</code></dd>
            <dt>Mode</dt>
            <dd>{api.proxyMode ? "Discord proxy (/api)" : api.configuredBase || "Same origin"}</dd>
          </dl>
          {health.error ? <p className="about-error">{health.error}</p> : null}
        </section>

        <section className="panel about-card">
          <h3>This device</h3>
          <dl className="about-list">
            <dt>Browser</dt>
            <dd>{browser}</dd>
            <dt>System</dt>
            <dd>{os} · {device}</dd>
            <dt>Viewport</dt>
            <dd>{window.innerWidth} × {window.innerHeight} at {window.devicePixelRatio}×</dd>
            <dt>Language</dt>
            <dd>{navigator.language} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</dd>
            <dt>Online</dt>
            <dd>{navigator.onLine ? "Yes" : "No"} · API {health.ok ? "up" : health.ok === false ? "down" : "checking"}</dd>
          </dl>
        </section>

        <section className="panel about-card">
          <h3>Diagnostics</h3>
          <dl className="about-list">
            <dt>Recent errors</dt>
            <dd>{recentErrors.length}</dd>
            <dt>Service worker</dt>
            <dd>{"serviceWorker" in navigator ? (navigator.serviceWorker.controller ? "Active" : "Registered / not controlling") : "Unsupported"}</dd>
            <dt>Last check</dt>
            <dd>{health.checkedAt ? new Date(health.checkedAt).toLocaleString() : "—"}</dd>
            <dt>Current page</dt>
            <dd><code>{window.location.pathname}</code></dd>
          </dl>
          {recentErrors.length > 0 ? (
            <p className="about-error about-error--small">
              Latest: {recentErrors[recentErrors.length - 1]?.message}
            </p>
          ) : null}
        </section>
      </div>

      <section className="panel about-export">
        <h3>Debug export</h3>
        <p>
          Export device, browser, PWA, session, and read-only API endpoint results. Mutating endpoints
          are never called. The export may contain account-specific information, so only send it to
          Akira&apos;s maintainer.
        </p>
        <div className="about-actions">
          <button type="button" className="secondary" onClick={() => void checkHealth()} disabled={health.checking || busy}>
            Refresh checks
          </button>
          <button type="button" className="secondary" onClick={() => void exportJson()} disabled={busy}>
            Download JSON
          </button>
          <button type="button" className="secondary" onClick={() => void copyJson()} disabled={busy}>
            Copy debug info
          </button>
        </div>
        {progress ? <p className="about-status" role="status">{progress}</p> : null}
        {status ? <p className="about-status" role="status">{status}</p> : null}
        {filename ? <p className="about-status">Prepared: <code>{filename}</code></p> : null}
        <p className="about-contact">
          Send logs to <strong>{DEBUG_CONTACT.discord}</strong> on Discord or{" "}
          <a href={`mailto:${DEBUG_CONTACT.email}`}>{DEBUG_CONTACT.email}</a>.
        </p>
        {showRaw && payload ? (
          <details className="about-raw" open>
            <summary>Raw export</summary>
            <textarea readOnly value={payload} aria-label="Raw debug export" />
          </details>
        ) : null}
      </section>

      <div className="about-footer">
        <Link to="/" className="secondary about-back">Back to Akira</Link>
        <LegalFooter />
      </div>
    </div>
  );
}
