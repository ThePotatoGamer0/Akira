import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { AuthBrand, AuthLayout } from "./AuthLayout.js";
import { authErrorMessage } from "./authError.js";
import { useToast } from "../../components/Toast.js";
import type { useAuth } from "../../hooks/useAuth.js";
import { safeNext, usernameHref } from "../../lib/authRoutes.js";

type Auth = ReturnType<typeof useAuth>;

export function DmVerifyPage(props: { auth: Auth; next: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const username = params.get("u")?.trim() ?? "";
  const next = safeNext(props.next);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const submitting = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (code.length !== 6 || submitting.current) return;
    void verify(code);
  }, [code]);

  async function verify(value: string) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      const res = await props.auth.fetchApi("/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(authErrorMessage(body, "That code is wrong or expired."), "error");
        input.current?.focus();
        return;
      }
      if (!(await props.auth.refreshMe())) {
        toast("Verified, but Akira couldn't load your profile. Reload and try again.", "error");
        return;
      }
      navigate(next, { replace: true });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    setResending(true);
    try {
      const res = await props.auth.fetchApi("/auth/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(authErrorMessage(body, "Akira couldn't send another code."), "error");
        return;
      }
      setCode("");
      toast("A fresh code is in your DMs.", "success");
      input.current?.focus();
    } finally {
      setResending(false);
    }
  }

  if (!username) return <Navigate to="/login" replace />;

  return (
    <AuthLayout cardId="dm-title">
      <AuthBrand />
      <h1 id="dm-title" className="auth-title">
        Check your Discord <span className="gradient-text">DMs</span>
      </h1>
      <p className="auth-copy">
        Akira sent a one-time code to <strong>@{username}</strong>.
      </p>

      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) void verify(code);
        }}
      >
        <label htmlFor="dm-code">Code from Akira</label>
        <input
          id="dm-code"
          ref={input}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete="one-time-code"
          autoFocus
          disabled={busy}
        />
        <button type="submit" className="auth-secondary" disabled={busy || code.length !== 6}>
          {busy ? "Verifying…" : "Verify"}
        </button>
      </form>

      <div className="auth-actions-row">
        <button type="button" className="auth-link-button" onClick={() => void resend()} disabled={resending || busy}>
          {resending ? "Sending…" : "Resend code"}
        </button>
        <Link className="auth-back" to={usernameHref(username, next)}>
          <ArrowLeft size={16} aria-hidden="true" /> Use a different username
        </Link>
      </div>
    </AuthLayout>
  );
}
