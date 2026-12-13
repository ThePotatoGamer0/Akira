import { useState } from "react";
import { LockKeyhole, Trash2 } from "lucide-react";
import { PasswordInput } from "./PasswordInput.js";
import { authErrorMessage } from "../pages/auth/authError.js";
import { StepUpDialog } from "./StepUpDialog.js";
import { ConfirmPop } from "./ConfirmPop.js";
import { useToast } from "./Toast.js";
import type { Me } from "../types/index.js";

export function PasswordSettings(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  onSaved: () => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpAction, setStepUpAction] = useState<"save" | "remove">("save");
  const [confirmRemove, setConfirmRemove] = useState(false);

  function close() {
    setOpen(false);
    setCurrent("");
    setNext("");
    setConfirm("");
  }

  async function save(bypass = false) {
    if (next.length < 8) {
      toast("Use at least 8 characters.", "error");
      return;
    }
    if (next !== confirm) {
      toast("Those passwords don't match.", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await props.fetchApi("/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: next, oldPassword: current }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const code = body && typeof body === "object" && "code" in body ? (body as { code?: string }).code : "";
        if (code === "assurance_required" && !bypass) {
          setStepUpAction("save");
          setStepUpOpen(true);
          return;
        }
        toast(authErrorMessage(body, "Akira couldn't save that password."), "error");
        return;
      }
      toast(props.me.hasPassword ? "Password changed." : "Password added.", "success");
      close();
      props.onSaved();
    } finally {
      setBusy(false);
    }
  }

  async function remove(bypass = false) {
    setBusy(true);
    try {
      const res = await props.fetchApi("/auth/password", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPassword: current }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const code = body && typeof body === "object" && "code" in body ? (body as { code?: string }).code : "";
        if (code === "assurance_required" && !bypass) {
          setStepUpAction("remove");
          setStepUpOpen(true);
          return;
        }
        toast(authErrorMessage(body, "Akira couldn't remove the password."), "error");
        return;
      }
      toast("Password removed. Use a passkey or Discord DM to sign in.", "success");
      close();
      props.onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-method">
      <div className="login-method-row">
        <div>
          <span className="settings-label">Password</span>
          <p className="settings-hint">
            {props.me.hasPassword ? "A password is set for this account." : "No password set."}
          </p>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => (open ? close() : setOpen(true))}
          disabled={props.readOnly || busy}
        >
          <LockKeyhole size={15} aria-hidden="true" />{" "}
          {open ? "Cancel" : props.me.hasPassword ? "Change password" : "Add password"}
        </button>
      </div>

      {open ? (
        <form
          className="settings-password-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {props.me.hasPassword ? (
            <label>
              Current password
              <PasswordInput
                value={current}
                onChange={setCurrent}
                autoComplete="current-password"
                disabled={props.readOnly || busy}
              />
            </label>
          ) : null}
          <label>
            {props.me.hasPassword ? "New password" : "Password"}
            <PasswordInput
              value={next}
              onChange={setNext}
              autoComplete="new-password"
              disabled={props.readOnly || busy}
            />
          </label>
          <label>
            Confirm password
            <PasswordInput
              value={confirm}
              onChange={setConfirm}
              autoComplete="new-password"
              disabled={props.readOnly || busy}
            />
          </label>
          <div className="login-method-actions">
            <button type="submit" className="secondary" disabled={props.readOnly || busy}>
              {busy ? "Saving…" : props.me.hasPassword ? "Save password" : "Add password"}
            </button>
            {props.me.hasPassword ? (
              <button
                type="button"
                className="danger"
                disabled={props.readOnly || busy}
                onClick={() => setConfirmRemove(true)}
              >
                <Trash2 size={15} aria-hidden="true" /> Remove password
              </button>
            ) : null}
          </div>
        </form>
      ) : null}


      {confirmRemove ? (
        <ConfirmPop
          title="Remove password?"
          body="You can still sign in with a passkey or a Discord DM. Removing the password does not change your Discord account."
          confirmLabel="Remove password"
          busy={busy}
          onConfirm={() => {
            setConfirmRemove(false);
            void remove();
          }}
          onCancel={() => setConfirmRemove(false)}
        />
      ) : null}

      <StepUpDialog
        open={stepUpOpen}
        fetchApi={props.fetchApi}
        onClose={() => setStepUpOpen(false)}
        onVerified={() => (stepUpAction === "remove" ? remove(true) : save(true))}
        title="Verify with Discord"
        body={
          stepUpAction === "remove"
            ? "Enter the code Akira sent to your DMs to remove your password."
            : "Enter the code Akira sent to your DMs to change your password."
        }
      />
    </div>
  );
}
