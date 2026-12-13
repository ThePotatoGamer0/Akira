import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Fingerprint, MessageCircle } from "lucide-react";
import { AuthBrand, AuthLayout } from "./AuthLayout.js";
import { authErrorMessage } from "./authError.js";
import { useToast } from "../../components/Toast.js";
import type { useAuth } from "../../hooks/useAuth.js";
import { passkeyErrorMessage, passkeysSupported, authenticateWithPasskey } from "../../lib/passkeys.js";
import { safeNext, usernameHref } from "../../lib/authRoutes.js";

const DISCORD_URL = "https://discord.gg/H7BcjqtYgs";

type Auth = ReturnType<typeof useAuth>;

export function LoginPage(props: { auth: Auth; next: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [username, setUsername] = useState(params.get("u") ?? "");
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const supported = passkeysSupported();
  const next = safeNext(props.next);

  function showFailure(message: string) {
    toast(message, "error");
    window.setTimeout(() => usernameInput.current?.focus(), 0);
  }

  async function signInWithPasskey() {
    setPasskeyBusy(true);
    try {
      const optionsRes = await props.auth.fetchApi("/auth/passkey/login/options", { method: "POST" });
      if (!optionsRes.ok) {
        showFailure("Passkey sign-in isn't available right now. Use your username below.");
        return;
      }
      const options = await optionsRes.json();
      let response;
      try {
        response = await authenticateWithPasskey(options);
      } catch (err) {
        showFailure(passkeyErrorMessage(err));
        return;
      }
      const verifyRes = await props.auth.fetchApi("/auth/passkey/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response }),
      });
      if (!verifyRes.ok) {
        showFailure(authErrorMessage(await verifyRes.json().catch(() => null), "Passkey sign-in didn't work. Use your username below."));
        return;
      }
      if (!(await props.auth.refreshMe())) {
        showFailure("Signed in, but Akira couldn't load your profile. Reload and try again.");
        return;
      }
      navigate(next, { replace: true });
    } finally {
      setPasskeyBusy(false);
    }
  }

  return (
    <AuthLayout cardId="login-title">
      <AuthBrand />
      <h1 id="login-title" className="auth-title">
        Welcome <span className="gradient-text">back</span>
      </h1>
      <p className="auth-copy">Sign in with a passkey, or start with your Discord username.</p>

      {supported ? (
        <>
          <button type="button" className="auth-primary" onClick={() => void signInWithPasskey()} disabled={passkeyBusy}>
            <Fingerprint size={19} aria-hidden="true" />
            {passkeyBusy ? "Waiting for your passkey…" : "Continue with Passkey"}
          </button>
          <div className="auth-divider">
            <span>or</span>
          </div>
        </>
      ) : null}

      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!username.trim()) {
            showFailure("Enter your Discord username first.");
            return;
          }
          navigate(usernameHref(username.trim(), next));
        }}
      >
        <label htmlFor="login-username">Discord username</label>
        <input
          id="login-username"
          ref={usernameInput}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username webauthn"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
        <button type="submit" className="auth-secondary">
          Continue
        </button>
      </form>

      <p className="auth-footnote">
        First time?{" "}
        <a href={DISCORD_URL} target="_blank" rel="noreferrer">
          <MessageCircle size={14} aria-hidden="true" /> Start with the bot in Discord
        </a>
      </p>
    </AuthLayout>
  );
}
