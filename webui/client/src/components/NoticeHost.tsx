import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { NoticeModal } from "./NoticeModal.js";
import { passkeysSupported } from "../lib/passkeys.js";
import type { Me, Notice, NoticeAction } from "../types/index.js";

const SHOWN_KEY = "akira.notice.shown";
const PASSKEY_KEY = "akira.notice.passkey";

function standalone(): boolean {
  try {
    return window.matchMedia("(display-mode: standalone)").matches;
  } catch {
    return false;
  }
}

export function NoticeHost(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  apiUp: boolean;
  isDiscordActivity?: boolean;
}) {
  const navigate = useNavigate();
  const started = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  function state(notice: Notice, action: "seen" | "snooze" | "dismiss" | "complete"): void {
    void props
      .fetchApi(`/notices/${encodeURIComponent(notice.id)}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: notice.version, action }),
      })
      .catch(() => undefined);
  }

  useEffect(() => {
    if (started.current || !props.apiUp || props.isDiscordActivity) return;
    started.current = true;
    const shownKey = `${SHOWN_KEY}:${props.me.id}`;
    try {
      if (sessionStorage.getItem(shownKey)) return;
    } catch {
      // Storage blocked: still try one fetch.
    }
    void (async () => {
      const query = new URLSearchParams({
        supportsPasskey: passkeysSupported() ? "1" : "0",
        standalone: standalone() ? "1" : "0",
      });
      const res = await props.fetchApi(`/notices?${query.toString()}`).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json().catch(() => null)) as { notices?: Notice[] } | null;
      const next = body?.notices?.[0];
      if (!next) return;
      try {
        sessionStorage.setItem(shownKey, `${next.id}:${next.version}`);
      } catch {
        // A blocked sessionStorage only means another tab may show it too.
      }
      state(next, "seen");
      setNotice(next);
    })();
    // The profile object changes on every poll; this is an app-launch effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.apiUp, props.isDiscordActivity, props.fetchApi, props.me.id]);

  function close(action: "snooze" | "dismiss" | "complete"): void {
    if (!notice) return;
    state(notice, action);
    setNotice(null);
  }

  function run(action: NoticeAction): void {
    if (!notice) return;
    if (action.kind === "passkey-register") {
      try {
        sessionStorage.setItem(PASSKEY_KEY, JSON.stringify({ id: notice.id, version: notice.version }));
      } catch {
        // Without storage the flow still opens; it just cannot auto-complete.
      }
      state(notice, "snooze");
      setNotice(null);
      navigate("/settings/account");
      return;
    }
    if (action.kind === "password-change") {
      state(notice, "snooze");
      setNotice(null);
      navigate("/settings/account");
      return;
    }
    if (action.kind === "navigate") {
      if (action.target?.startsWith("/") && !action.target.startsWith("//")) {
        state(notice, "snooze");
        setNotice(null);
        navigate(action.target);
        return;
      }
      close("snooze");
      return;
    }
    if (action.kind === "external") {
      if (action.target) {
        try {
          if (new URL(action.target).protocol === "https:") {
            window.open(action.target, "_blank", "noopener,noreferrer");
            close("snooze");
            return;
          }
        } catch {
          // Fall through to a snooze.
        }
      }
      close("snooze");
      return;
    }
    if (action.kind === "dismiss") {
      close("dismiss");
      return;
    }
    if (action.kind === "complete") {
      close("complete");
      return;
    }
    close("snooze");
  }

  if (!notice) return null;
  return (
    <NoticeModal
      notice={notice}
      onClose={() => close("snooze")}
      onDismiss={() => close("dismiss")}
      onAction={run}
    />
  );
}
