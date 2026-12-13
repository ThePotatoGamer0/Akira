import { useCallback, useEffect, useRef, useState } from "react";
import { authErrorMessage } from "../pages/auth/authError.js";
import { useToast } from "./Toast.js";

/**
 * A small DM step-up dialog. Opening it sends a fresh step-up code; verifying
 * raises the current session to Tier 2 and then hands control back to the caller.
 */
export function StepUpDialog(props: {
  open: boolean;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onVerified: () => void | Promise<void>;
  title?: string;
  body?: string;
}) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [sendFailed, setSendFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const requested = useRef(false);

  const send = useCallback(async () => {
    setBusy(true);
    setSendFailed(false);
    setSent(false);
    try {
      const res = await props.fetchApi("/auth/step-up/init", { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast(authErrorMessage(json, "Akira couldn't send the verification DM."), "error");
        setSendFailed(true);
        return;
      }
      setSent(true);
    } finally {
      setBusy(false);
    }
  }, [props.fetchApi]);

  useEffect(() => {
    if (!props.open) {
      requested.current = false;
      setCode("");
      setSendFailed(false);
      setSent(false);
      return;
    }
    if (requested.current) return;
    requested.current = true;
    void send();
  }, [props.open, send]);

  async function verify() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await props.fetchApi("/auth/step-up/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast(authErrorMessage(json, "That code is wrong or expired."), "error");
        return;
      }
      await props.onVerified();
      props.onClose();
    } finally {
      setBusy(false);
    }
  }

  if (!props.open) return null;

  return (
    <div className="passkey-dialog-backdrop">
      <div className="passkey-dialog" role="dialog" aria-modal="true" aria-labelledby="stepup-title">
        <h3 id="stepup-title">{props.title ?? "Verify with Discord"}</h3>
        <p className="settings-hint">
          {props.body ?? "Akira sent a six-digit code to your DMs. Enter it to continue."}
        </p>
        {!sent && !sendFailed ? <p role="status">Sending a code…</p> : null}
        {sendFailed && !sent ? (
          <button type="button" className="secondary" onClick={() => void send()} disabled={busy}>
            Try sending again
          </button>
        ) : null}
        {sent ? (
          <>
            <label>
              Code from Akira
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                autoFocus
              />
            </label>
            <div className="passkey-dialog-actions">
              <button type="button" className="secondary" onClick={props.onClose} disabled={busy}>
                Cancel
              </button>
              <button type="button" onClick={() => void verify()} disabled={busy || code.length !== 6}>
                {busy ? "Verifying…" : "Verify"}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
