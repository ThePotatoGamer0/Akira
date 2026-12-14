import { useEffect, useState } from "react";
import { LogOut, MonitorSmartphone } from "lucide-react";
import { ConfirmPop } from "./ConfirmPop.js";
import { useToast } from "./Toast.js";

type SessionRow = {
  id: string;
  current: boolean;
  device: string;
  ip: string | null;
  startedAt: string | null;
  lastSeenAt: string | null;
  expiresAt: string;
};

function shortIp(ip: string | null): string {
  if (!ip) return "Unknown";
  if (!ip.includes(":") || ip.length <= 24) return ip;
  return `${ip.slice(0, 12)}…${ip.slice(-8)}`;
}

function when(value: string | null): string {
  if (!value) return "Unknown";
  try {
    return new Date(value).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Unknown";
  }
}

export function ActiveSessions(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
}) {
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function load() {
    const res = await props.fetchApi("/auth/sessions");
    if (!res.ok) {
      setSessions([]);
      return;
    }
    const body = (await res.json()) as { sessions?: SessionRow[] };
    setSessions(body.sessions ?? []);
  }

  useEffect(() => {
    void load();
    // The fetch helper is stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function revoke(id: string) {
    setBusy(true);
    try {
      const res = await props.fetchApi(`/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(body && typeof body === "object" && "error" in body ? String(body.error) : "Akira couldn't sign out that session.", "error");
        return;
      }
      toast("Session signed out.", "success");
      await load();
    } finally {
      setBusy(false);
    }
  }

  const pending = confirmId ? sessions?.find((row) => row.id === confirmId) : null;

  return (
    <div className="panel">
      <h2>
        <MonitorSmartphone size={17} aria-hidden="true" /> <span className="gradient-text">Active sessions</span>
      </h2>
      <p className="settings-hint">Older sessions appear as Unknown device.</p>

      {sessions === null ? (
        <p className="settings-hint" role="status">Loading sessions…</p>
      ) : sessions.length === 0 ? (
        <p className="settings-hint">No active sessions.</p>
      ) : (
        <ul className="session-list">
          {sessions.map((session) => (
            <li key={session.id}>
              <div className="session-icon" aria-hidden="true">
                <MonitorSmartphone size={18} />
              </div>
              <div className="session-copy">
                <strong>
                  {session.device}
                  {session.current ? <span className="session-current">This device</span> : null}
                </strong>
                <div className="session-meta">
                  <span className="session-chip session-chip--last">
                    <strong>Last active</strong>
                    {when(session.lastSeenAt)}
                  </span>
                  <span className="session-chip session-chip--started">
                    <strong>Started</strong>
                    {when(session.startedAt)}
                  </span>
                  <span className="session-chip session-chip--ip">
                    <strong>IP</strong>
                    <span className="session-ip-value" title={session.ip ?? undefined}>
                      {shortIp(session.ip)}
                    </span>
                  </span>
                  {!session.current ? (
                    <button
                      type="button"
                      className="secondary session-signout"
                      disabled={busy}
                      onClick={() => setConfirmId(session.id)}
                    >
                      <LogOut size={15} aria-hidden="true" /> Sign out
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {confirmId ? (
        <ConfirmPop
          title="Sign out this session?"
          body={`Akira will sign out ${pending?.device ?? "this device"}. That device can sign in again with its password, passkey, or a Discord DM.`}
          confirmLabel="Sign out session"
          busy={busy}
          onConfirm={() => {
            const id = confirmId;
            setConfirmId(null);
            void revoke(id);
          }}
          onCancel={() => setConfirmId(null)}
        />
      ) : null}
    </div>
  );
}
