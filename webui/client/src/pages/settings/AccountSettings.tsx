import { useEffect, useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { LoginMethods } from "../../components/LoginMethods.js";
import { ActiveSessions } from "../../components/ActiveSessions.js";
import { PREFERRED_NAME_MAX, sanitizePreferredName } from "../../lib/akiraAddressName.js";
import type { Me } from "../../types/index.js";
import { useToast } from "../../components/Toast.js";

export function AccountSettings(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  readOnly?: boolean;
  isDiscordActivity?: boolean;
  onSaved: () => void;
  onEndSession: (kind: "signed-out" | "deleted") => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(sanitizePreferredName(props.me.preferredName ?? "") ?? "");
  const [saving, setSaving] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const [signOutBusy, setSignOutBusy] = useState(false);
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState("");
  const deleteHandle = props.me.discordUsername ?? "";

  useEffect(() => {
    setName(sanitizePreferredName(props.me.preferredName ?? "") ?? "");
    setEditing(false);
  }, [props.me.preferredName, props.me.id]);

  useEffect(() => {
    setAvatarBroken(false);
  }, [props.me.avatarUrl]);

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  async function saveName(clear = false) {
    if (props.readOnly) return;
    setSaving(true);
    try {
      const value = clear ? "" : name.trim();
      const res = await props.fetchApi("/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredName: value }),
      });
      const body = (await res.json().catch(() => null)) as (Me & { error?: string }) | null;
      if (!res.ok) {
        toast(body?.error ?? "Akira couldn't save that name.", "error");
        return;
      }
      setName(body?.preferredName ?? "");
      setEditing(false);
      toast(value ? "Display name saved." : "Using your Discord name.", "success");
      props.onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    setSignOutBusy(true);
    try {
      const res = await props.fetchApi("/auth/logout", { method: "POST" });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        toast(json?.error ?? "Akira couldn't sign you out.", "error");
        return;
      }
      props.onEndSession("signed-out");
    } catch {
      toast("Akira couldn't reach the server to sign you out.", "error");
    } finally {
      setSignOutBusy(false);
    }
  }

  async function deleteAccount() {
    setSignOutBusy(true);
    try {
      const res = await props.fetchApi("/auth/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: deleteTyped }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        toast(json?.error ?? "Akira couldn't delete the account.", "error");
        return;
      }
      props.onEndSession("deleted");
    } catch {
      toast("Akira couldn't reach the server to delete the account.", "error");
    } finally {
      setSignOutBusy(false);
    }
  }

  const initial = (props.me.displayName || props.me.discordUsername || "A").slice(0, 1).toUpperCase();

  return (
    <div>
      <div className="panel account-profile">
        <div className="account-avatar" aria-hidden="true">
          {props.me.avatarUrl && !avatarBroken ? (
            <img src={props.me.avatarUrl} alt="" onError={() => setAvatarBroken(true)} />
          ) : (
            <span>{initial}</span>
          )}
        </div>
        <div className="account-identity">
          {editing ? (
            <form
              className="account-name-form"
              onSubmit={(e) => {
                e.preventDefault();
                void saveName();
              }}
            >
              <input
                ref={input}
                value={name}
                onChange={(e) => setName(sanitizePreferredName(e.target.value) ?? "")}
                maxLength={PREFERRED_NAME_MAX}
                autoComplete="nickname"
                spellCheck={false}
                aria-label="Akira display name"
                disabled={saving}
              />
              <button type="submit" className="secondary" disabled={saving} aria-label="Save display name">
                <Check size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="secondary"
                disabled={saving}
                aria-label="Cancel display name edit"
                onClick={() => {
                  setName(sanitizePreferredName(props.me.preferredName ?? "") ?? "");
                  setEditing(false);
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <button type="button" className="account-name-button" onClick={() => setEditing(true)} disabled={props.readOnly}>
              <span className="account-name">{props.me.displayName}</span>
              <Pencil size={14} aria-hidden="true" />
            </button>
          )}
          <p className="account-handle">@{props.me.discordUsername ?? "unknown"}</p>
        </div>
      </div>

      <LoginMethods
        me={props.me}
        fetchApi={props.fetchApi}
        onSaved={props.onSaved}
        readOnly={props.readOnly}
        isDiscordActivity={props.isDiscordActivity}
      />

      <ActiveSessions fetchApi={props.fetchApi} />

      <div className="panel panel--danger">
        <h2>
          <span className="gradient-text">Dangerous</span>
        </h2>
        <div className="settings-row">
          <div>
            <span className="settings-label">Sign out</span>
          </div>
          <button type="button" className="secondary" disabled={signOutBusy} onClick={() => void signOut()}>
            {signOutBusy ? "Working…" : "Sign out"}
          </button>
        </div>
        <div className="settings-row">
          <div>
            <span className="settings-label">Delete account</span>
            {confirmDelete ? (
              <p className="settings-hint">Cannot be undone. Type {deleteHandle || "your Discord handle"} to confirm.</p>
            ) : null}
          </div>
          {confirmDelete ? (
            <button
              type="button"
              className="secondary"
              disabled={signOutBusy}
              onClick={() => {
                setConfirmDelete(false);
                setDeleteTyped("");
                          }}
            >
              Cancel
            </button>
          ) : (
            <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>
              Delete account
            </button>
          )}
        </div>
        {confirmDelete ? (
          <form
            className="danger-confirm"
            onSubmit={(e) => {
              e.preventDefault();
              void deleteAccount();
            }}
          >
            <label>
              Type {deleteHandle || "your Discord handle"} to confirm
              <input
                value={deleteTyped}
                onChange={(e) => setDeleteTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                disabled={signOutBusy || !deleteHandle}
              />
            </label>
            <button
              type="submit"
              className="danger"
              disabled={
                signOutBusy ||
                !deleteHandle ||
                deleteTyped.trim().toLowerCase() !== deleteHandle.trim().toLowerCase()
              }
            >
              {signOutBusy ? "Deleting…" : "Delete forever"}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
