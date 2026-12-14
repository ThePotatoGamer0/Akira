import { useEffect, useRef, useState } from "react";
import { Fingerprint, KeyRound, Trash2 } from "lucide-react";
import { authErrorMessage } from "../pages/auth/authError.js";
import { passkeysSupported, registerPasskey } from "../lib/passkeys.js";
import { StepUpDialog } from "./StepUpDialog.js";
import { ConfirmPop } from "./ConfirmPop.js";
import { useToast } from "./Toast.js";

type Passkey = {
  id: string;
  name: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  backedUp: boolean;
  transports: string[];
};

function when(value: string | null): string {
  if (!value) return "Never";
  try {
    return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return "Unknown";
  }
}

export function PasskeySettings(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  readOnly?: boolean;
  isDiscordActivity?: boolean;
}) {
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpAction, setStepUpAction] = useState<"add" | "remove">("add");
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const pendingNotice = useRef<{ id: string; version: number } | null>(null);
  const supported = passkeysSupported();

  async function load() {
    const res = await props.fetchApi("/auth/passkeys");
    if (!res.ok) {
      setPasskeys([]);
      return;
    }
    const body = (await res.json()) as { passkeys?: Passkey[] };
    setPasskeys(body.passkeys ?? []);
  }

  useEffect(() => {
    void load();
    // The fetch helper is stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (props.readOnly || !supported) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem("akira.notice.passkey");
      if (raw) sessionStorage.removeItem("akira.notice.passkey");
    } catch {
      return;
    }
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { id?: unknown; version?: unknown };
      if (typeof parsed.id === "string" && Number.isInteger(parsed.version)) {
        pendingNotice.current = { id: parsed.id, version: Number(parsed.version) };
      }
    } catch {
      return;
    }
    if (pendingNotice.current) void addPasskey();
    // The notice action is consumed once, when this page mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addPasskey(afterStepUp = false): Promise<boolean> {
    if (props.readOnly) return false;
    setBusy("add");
    try {
      const optionsRes = await props.fetchApi("/auth/passkey/register/options", { method: "POST" });
      const optionsBody = await optionsRes.json().catch(() => null);
      if (!optionsRes.ok) {
        const code = optionsBody && typeof optionsBody === "object" && "code" in optionsBody ? (optionsBody as { code?: string }).code : "";
        if (code === "assurance_required" && !afterStepUp) {
          setStepUpAction("add");
          setStepUpOpen(true);
          return false;
        }
        toast(authErrorMessage(optionsBody, "Akira couldn't start passkey setup."), "error");
        return false;
      }

      let response;
      try {
        response = await registerPasskey(optionsBody);
      } catch {
        toast("Passkey setup was cancelled.", "info");
        return false;
      }

      const verifyRes = await props.fetchApi("/auth/passkey/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response, name: "Passkey" }),
      });
      const verifyBody = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok) {
        toast(authErrorMessage(verifyBody, "Akira couldn't save that passkey."), "error");
        return false;
      }
      toast("Passkey added. You can use it next time.", "success");
      setOpen(true);
      await load();
      const waiting = pendingNotice.current;
      if (waiting) {
        pendingNotice.current = null;
        await props
          .fetchApi(`/notices/${encodeURIComponent(waiting.id)}/state`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: waiting.version, action: "complete" }),
          })
          .catch(() => undefined);
      }
      return true;
    } finally {
      setBusy(null);
    }
  }

  async function removePasskey(id: string, afterStepUp = false) {
    if (props.readOnly) return;
    setBusy(id);
    try {
      const res = await props.fetchApi(`/auth/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const code = body && typeof body === "object" && "code" in body ? (body as { code?: string }).code : "";
        if (code === "assurance_required" && !afterStepUp) {
          setPendingRemove(id);
          setStepUpAction("remove");
          setStepUpOpen(true);
          return;
        }
        toast(authErrorMessage(body, "Akira couldn't remove that passkey."), "error");
        return;
      }
      toast("Passkey removed.", "success");
      setPendingRemove(null);
      await load();
    } finally {
      setBusy(null);
    }
  }

  const count = passkeys?.length ?? 0;
  const hasPasskeys = count > 0;
  const canAdd = supported && !props.isDiscordActivity;

  return (
    <div className="login-method">
      <div className="login-method-row">
        <div>
          <span className="settings-label">Passkeys</span>
          <p className="settings-hint">
            {!supported
              ? "This browser doesn’t support passkeys."
              : props.isDiscordActivity && !hasPasskeys
                ? "Passkeys aren’t available inside Discord. Open Akira in a browser to add one."
                : passkeys === null
                  ? "Loading…"
                  : hasPasskeys
                    ? `${count} passkey${count === 1 ? "" : "s"} saved.`
                    : "No passkeys yet."}
          </p>
        </div>
        {supported ? (
          <button
            type="button"
            className="secondary"
            onClick={() => (hasPasskeys ? setOpen((value) => !value) : void addPasskey())}
            disabled={props.readOnly || busy !== null || (!hasPasskeys && !canAdd)}
          >
            <Fingerprint size={15} aria-hidden="true" />{" "}
            {hasPasskeys ? (open ? "Close passkeys" : "Manage passkeys") : busy === "add" ? "Waiting…" : "Add passkey"}
          </button>
        ) : null}
      </div>

      {open && hasPasskeys ? (
        <div className="login-method-list">
          <ul className="passkey-list">
            {passkeys?.map((passkey) => (
              <li key={passkey.id}>
                <div>
                  <strong>
                    <KeyRound size={15} aria-hidden="true" /> {passkey.name || "Passkey"}
                  </strong>
                  <span>
                    Added {when(passkey.createdAt)} · last used {when(passkey.lastUsedAt)} ·{" "}
                    {passkey.backedUp ? "Synced" : "This device"}
                  </span>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setConfirmRemove(passkey.id)}
                  disabled={props.readOnly || busy !== null}
                  aria-label="Remove passkey"
                >
                  <Trash2 size={15} aria-hidden="true" /> Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="secondary"
            onClick={() => void addPasskey()}
            disabled={props.readOnly || busy !== null || !canAdd}
          >
            <Fingerprint size={16} aria-hidden="true" />{" "}
            {props.isDiscordActivity ? "Add in a browser" : busy === "add" ? "Waiting for your passkey…" : "Add another passkey"}
          </button>
        </div>
      ) : null}


      {confirmRemove ? (
        <ConfirmPop
          title="Remove passkey?"
          body="You can still sign in with another passkey, your password, or a Discord DM."
          confirmLabel="Remove passkey"
          busy={busy !== null}
          onConfirm={() => {
            const id = confirmRemove;
            setConfirmRemove(null);
            void removePasskey(id);
          }}
          onCancel={() => setConfirmRemove(null)}
        />
      ) : null}

      <StepUpDialog
        open={stepUpOpen}
        fetchApi={props.fetchApi}
        onClose={() => {
          setStepUpOpen(false);
          setPendingRemove(null);
        }}
        onVerified={async () => {
          if (stepUpAction === "remove" && pendingRemove) {
            await removePasskey(pendingRemove, true);
            return;
          }
          await addPasskey(true);
        }}
        title="Verify with Discord"
        body={
          stepUpAction === "remove"
            ? "Enter the code Akira sent to your DMs to remove this passkey."
            : "Enter the code Akira sent to your DMs to add a passkey."
        }
      />
    </div>
  );
}
