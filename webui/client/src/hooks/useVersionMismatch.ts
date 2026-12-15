import { useCallback, useEffect, useState } from "react";
import { apiHealth } from "../lib/api.js";
import { classifyVersionMismatch, shouldForceReload, type VersionMismatchKind } from "../lib/versionCheck.js";

const CHECK_MS = 60_000;
const DISMISS_KEY = "akira.version.dismissed";
const RELOAD_KEY = "akira.version.reloadedAt";

export type VersionNotice = {
  kind: VersionMismatchKind;
  apiVersion: string;
  clientVersion: string;
  key: string;
};

export function useVersionMismatch(): {
  notice: VersionNotice | null;
  dismiss: () => void;
} {
  const [notice, setNotice] = useState<VersionNotice | null>(null);
  const [dismissed, setDismissed] = useState("");

  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) ?? "");
    } catch {
      // Storage blocked means the notice simply is not dismissible across reloads.
    }
  }, []);

  const check = useCallback(async () => {
    const health = await apiHealth();
    if (!health?.ok || !health.version) {
      setNotice(null);
      return;
    }
    const clientVersion = __AKIRA_CLIENT_VERSION__;
    const kind = classifyVersionMismatch(clientVersion, health.version);
    if (!kind) {
      setNotice(null);
      return;
    }
    const key = `${kind}:${clientVersion}:${health.version}`;
    setNotice({ kind, apiVersion: health.version, clientVersion, key });

    let lastReloadAt: number | null = null;
    try {
      const raw = localStorage.getItem(RELOAD_KEY);
      const parsed = raw ? Number(raw) : NaN;
      lastReloadAt = Number.isFinite(parsed) ? parsed : null;
    } catch {
      lastReloadAt = null;
    }
    if (
      shouldForceReload({
        clientVersion,
        apiVersion: health.version,
        apiBuildTime: health.buildTime,
        now: Date.now(),
        lastReloadAt,
      })
    ) {
      try {
        localStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {
        // Without storage the page still reloads; the cooldown just cannot be remembered.
      }
      window.location.reload();
      return;
    }
  }, []);

  useEffect(() => {
    const run = () => {
      if (document.visibilityState !== "visible") return;
      void check().catch(() => undefined);
    };
    run();
    const id = window.setInterval(run, CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", run);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", run);
    };
  }, [check]);

  const dismiss = useCallback(() => {
    if (!notice) return;
    setDismissed(notice.key);
    try {
      sessionStorage.setItem(DISMISS_KEY, notice.key);
    } catch {
      // Dismissal still applies for this render.
    }
  }, [notice]);

  return { notice: notice && notice.key !== dismissed ? notice : null, dismiss };
}
