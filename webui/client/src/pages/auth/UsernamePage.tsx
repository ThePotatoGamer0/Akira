import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { AuthBrand, AuthLayout } from "./AuthLayout.js";
import { authErrorMessage } from "./authError.js";
import { useToast } from "../../components/Toast.js";
import { PasswordInput } from "../../components/PasswordInput.js";
import type { useAuth } from "../../hooks/useAuth.js";
import { dmVerifyHref, loginHref, safeNext } from "../../lib/authRoutes.js";

type Auth = ReturnType<typeof useAuth>;
type Lookup = {
  found: boolean;
  username?: string;
  displayName?: string;
  hasPassword?: boolean;
  hasPasskey?: boolean;
};

export function UsernamePage(props: { auth: Auth; next: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const username = params.get("u")?.trim() ?? "";
  const next = safeNext(props.next);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!username) {
      navigate(loginHref(undefined, next), { replace: true });
      return;
    }
    let cancelled = false;
    setLookup(null);
    setLoadError(null);
    void (async () => {
      try {
        const res = await props.auth.fetchApi(`/auth/lookup?username=${encodeURIComponent(username)}`);
        if (cancelled) return;
        if (!res.ok) {
          setLoadError("Akira couldn't look that up. Try again in a moment.");
          return;
        }
        setLookup((await res.json()) as Lookup);
      } catch {
        if (!cancelled) setLoadError("Akira couldn't look that up. Try again in a moment.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [props.auth.fetchApi, username, next, navigate]);

  useEffect(() => {
    if (lookup?.found && lookup.hasPassword) passwordInput.current?.focus();
  }, [lookup]);

  async function signInWithPassword(e: FormEvent) {
    e.preventDefault();
    if (!lookup?.found) return;
    setBusy(true);
    try {
      const res = await props.auth.fetchApi("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const code = body && typeof body === "object" && "code" in body ? (body as { code?: string }).code : "";
        if (code === "password_not_set") {
          setLookup((current) => (current ? { ...current, hasPassword: false } : current));
          setPassword("");
          toast("This account doesn't use a password.", "info");
          return;
        }
        toast(authErrorMessage(body, "That password doesn't match."), "error");
        setPassword("");
        passwordInput.current?.focus();
        return;
      }
      if (!(await props.auth.refreshMe())) {
        toast("Signed in, but Akira couldn't load your profile. Reload and try again.", "error");
        return;
      }
      navigate(next, { replace: true });
    } finally {
      setBusy(false);
    }
  }

  async function sendDiscordCode() {
    if (!lookup?.found) return;
    setBusy(true);
    try {
      const res = await props.auth.fetchApi("/auth/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(authErrorMessage(body, "Akira couldn't send that DM. Try again."), "error");
        return;
      }
      navigate(dmVerifyHref(username, next));
    } finally {
      setBusy(false);
    }
  }

  const back = loginHref(username, next);
  const title = lookup?.found ? `Hey, ${lookup.displayName ?? username}` : "Sign in";

  return (
    <AuthLayout cardId="username-title">
      <AuthBrand />
      <h1 id="username-title" className="auth-title">
        {title}
      </h1>

      {loadError ? (
        <p className="auth-message auth-message--error" role="alert">
          {loadError}
        </p>
      ) : lookup === null ? (
        <p className="auth-message" role="status">
          <span className="webui-spinner" aria-hidden="true" /> Looking up @{username}…
        </p>
      ) : !lookup.found ? (
        <>
          <p className="auth-copy">
            No player found for <strong>@{username}</strong>.
          </p>
          <p className="auth-copy">First time? Start with the bot in Discord, then come back.</p>
        </>
      ) : (
        <>
          <p className="auth-copy">Here are your login options.</p>
          {lookup.hasPassword ? (
            <form className="auth-form" onSubmit={(e) => void signInWithPassword(e)}>
              <label htmlFor="login-password">Password</label>
              <PasswordInput
                id="login-password"
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                inputRef={passwordInput}
              />
              <button type="submit" className="auth-secondary" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>
          ) : (
            <p className="auth-copy auth-copy--muted">This account doesn’t use a password.</p>
          )}

          <button type="button" className="auth-primary" onClick={() => void sendDiscordCode()} disabled={busy}>
            <MessageCircle size={18} aria-hidden="true" />
            {busy ? "Sending…" : "Send me a Discord DM!"}
          </button>
        </>
      )}

      <Link className="auth-back" to={back}>
        <ArrowLeft size={16} aria-hidden="true" /> Use a different username
      </Link>
    </AuthLayout>
  );
}
