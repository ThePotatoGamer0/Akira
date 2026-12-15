import { useEffect, useState } from "react";
import { CardDesk } from "../components/admin/CardDesk.js";
import { CardPoolManager } from "../components/admin/CardPoolManager.js";
import { InitTrigger } from "../components/admin/InitTrigger.js";
import { PlayerDesk } from "../components/admin/PlayerDesk.js";
import { ServerPoolDesk } from "../components/admin/ServerPoolDesk.js";

type FetchApi = (path: string, init?: RequestInit) => Promise<Response>;
type Desk = "overview" | "players" | "cards" | "pools" | "maintenance";

type SystemInfo = {
  version: string;
  database: {
    kind: "local" | "turso" | "remote" | "unknown";
    label: string;
    location: string;
    editorUrl: string | null;
    hasAuthToken: boolean;
  };
  bot: { configured: boolean; connected: boolean; ready: boolean; user: string | null };
  uptimeSeconds: number;
};

type AuditEntry = { id: number; at: string; action: string; target: string; detail: string };

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function AdminPage(props: { fetchApi: FetchApi }) {
  const [desk, setDesk] = useState<Desk>("overview");
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  async function loadSystem() {
    const res = await props.fetchApi("/admin/system");
    if (!res.ok) {
      setSystemError("Akira couldn't read the system status.");
      return;
    }
    setSystemError(null);
    setSystem((await res.json()) as SystemInfo);
  }

  async function loadAudit() {
    setAuditLoading(true);
    try {
      const res = await props.fetchApi("/admin/audit?limit=50");
      if (res.ok) {
        const body = (await res.json()) as { actions: AuditEntry[] };
        setAudit(body.actions);
      }
    } finally {
      setAuditLoading(false);
    }
  }

  useEffect(() => {
    void loadSystem();
  }, [props.fetchApi]);

  useEffect(() => {
    if (desk === "overview") void loadAudit();
  }, [desk, props.fetchApi]);

  const db = system?.database;
  const bot = system?.bot;

  return (
    <div className="admin-page">
      <h2 className="page-title">
        <span className="gradient-text">Admin</span>
      </h2>
      <p className="admin-meta">
        Emergency console. These edits write straight to the database.
      </p>

      <div className="admin-system">
        <div className="admin-system__item">
          <span className="admin-system__label">Version</span>
          <strong>{system ? system.version : "…"}</strong>
          {system ? <span className="admin-meta">API up {formatUptime(system.uptimeSeconds)}</span> : null}
        </div>
        <div className="admin-system__item">
          <span className="admin-system__label">Database</span>
          <strong>
            <span className={`admin-badge admin-badge--${db?.kind === "local" ? "local" : db?.kind === "unknown" ? "unknown" : "hosted"}`}>
              {db?.label ?? "…"}
            </span>
          </strong>
          {db?.location ? <span className="admin-meta admin-mono">{db.location}</span> : null}
          {db?.editorUrl ? (
            <a href={db.editorUrl} target="_blank" rel="noreferrer noopener" className="admin-link">
              Open Turso dashboard ↗
            </a>
          ) : db?.kind === "local" ? (
            <span className="admin-meta">Local file database - no web editor.</span>
          ) : null}
        </div>
        <div className="admin-system__item">
          <span className="admin-system__label">Bot</span>
          <strong>
            <span className={`admin-dot ${bot?.connected ? "is-online" : ""}`} aria-hidden="true" />
            {bot === undefined || bot === null
              ? "…"
              : !bot.configured
                ? "Not configured"
                : bot.connected
                  ? bot.ready
                    ? `Connected${bot.user ? ` as ${bot.user}` : ""}`
                    : "Connected, preparing"
                  : "Offline"}
          </strong>
          {bot?.connected ? <span className="admin-meta">Internal API reachable</span> : null}
        </div>
      </div>
      {systemError ? <p className="admin-error">{systemError}</p> : null}

      <div className="admin-switch">
        {(
          [
            ["overview", "Overview"],
            ["players", "Players"],
            ["cards", "Cards"],
            ["pools", "Server Pool"],
            ["maintenance", "Characters"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={desk === id ? "active" : ""}
            onClick={() => setDesk(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {desk === "overview" ? (
        <div className="admin-overview">
          <div className="panel">
            <div className="admin-panel-head">
              <h3>Recent admin actions</h3>
              <button type="button" className="secondary" onClick={() => void loadAudit()} disabled={auditLoading}>
                {auditLoading ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            <p className="admin-meta">Session-only journal, newest first.</p>
            {audit.length === 0 ? (
              <p className="admin-empty">No admin actions yet this session.</p>
            ) : (
              <ul className="admin-audit">
                {audit.map((entry) => (
                  <li key={entry.id}>
                    <span className="admin-mono">{new Date(entry.at).toLocaleTimeString()}</span>
                    <strong>{entry.action}</strong>
                    <span>{entry.target}</span>
                    {entry.detail ? <span className="admin-meta">{entry.detail}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="admin-quick-links">
            <button type="button" className="admin-pick" onClick={() => setDesk("players")}>
              <span>Fix a player</span>
              <span className="admin-meta">Bits, cooldowns, cards, stuck trades</span>
            </button>
            <button type="button" className="admin-pick" onClick={() => setDesk("cards")}>
              <span>Card studio</span>
              <span className="admin-meta">Make, preview, edit or remove cards</span>
            </button>
            <button type="button" className="admin-pick" onClick={() => setDesk("pools")}>
              <span>Server pool</span>
              <span className="admin-meta">Pot, buffs, poll state and channels</span>
            </button>
            <button type="button" className="admin-pick" onClick={() => setDesk("maintenance")}>
              <span>Characters</span>
              <span className="admin-meta">Browse the card pool, add or remove characters, regenerate assets</span>
            </button>
          </div>
        </div>
      ) : null}
      {desk === "players" ? <PlayerDesk fetchApi={props.fetchApi} /> : null}
      {desk === "cards" ? <CardDesk fetchApi={props.fetchApi} /> : null}
      {desk === "pools" ? <ServerPoolDesk fetchApi={props.fetchApi} /> : null}
      {desk === "maintenance" ? (
        <>
          <InitTrigger fetchApi={props.fetchApi} />
          <CardPoolManager fetchApi={props.fetchApi} />
        </>
      ) : null}
    </div>
  );
}
