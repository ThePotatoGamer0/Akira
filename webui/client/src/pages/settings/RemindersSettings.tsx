import { useEffect, useState } from "react";
import { useToast } from "../../components/Toast.js";

export function RemindersSettings(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  readOnly?: boolean;
}) {
  const [reminders, setReminders] = useState<{ action: string; enabled: boolean }[] | null>(null);
  const [down, setDown] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await props.fetchApi("/reminders");
      if (cancelled) return;
      if (!res.ok) {
        setDown(true);
        return;
      }
      const json = (await res.json()) as { reminders?: { action: string; enabled: boolean }[] };
      setDown(false);
      setReminders(json.reminders ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [props.fetchApi]);

  async function setReminder(action: string, enabled: boolean) {
    setBusy(action);
    const res = await props.fetchApi("/reminders", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, enabled }),
    });
    setBusy(null);
    if (!res.ok) {
      toast("Akira couldn't save that reminder.", "error");
      return false;
    }
    const json = (await res.json()) as { reminders?: { action: string; enabled: boolean }[] };
    setReminders(json.reminders ?? []);
    return true;
  }

  return (
    <div>
      <h2 className="page-title">
        <span className="gradient-text">Reminders</span>
      </h2>
      <p className="webui-lede">These are the same switches as /reminders.</p>

      <div className="panel">
        {down ? (
          <p className="settings-hint">She'll take reminder notes when she's back.</p>
        ) : reminders === null ? (
          <p className="settings-hint">Loading…</p>
        ) : (
          reminders.map((row) => (
            <div className="settings-row settings-switch" key={row.action}>
              <div>
                <span className="settings-label">
                  {row.action === "daily" ? "Daily" : row.action === "drop" ? "Drop" : "Grab"}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={row.enabled}
                aria-label={`${row.action} reminder`}
                disabled={busy !== null || props.readOnly}
                onClick={() => {
                  const next = !row.enabled;
                  setReminders((current) =>
                    current?.map((item) => (item.action === row.action ? { ...item, enabled: next } : item)) ?? current,
                  );
                  void setReminder(row.action, next).then((saved) => {
                    if (!saved) {
                      setReminders((current) =>
                        current?.map((item) => (item.action === row.action ? { ...item, enabled: !next } : item)) ?? current,
                      );
                    }
                  });
                }}
              >
                <span />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
