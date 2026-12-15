import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, apiIsUp, apiProbe } from "../lib/api.js";
import { applyCollectionPrefs } from "../lib/collectionPrefs.js";
import { clearCachedMe, readCachedMe, writeCachedMe } from "../lib/offlineCache.js";
import type { Me } from "../types/index.js";
import { isDiscordActivityContext, useDiscordSDK } from "./useDiscordSDK.js";
import { useVisiblePoll } from "./useVisiblePoll.js";

export { apiFetch, apiUrl } from "../lib/api.js";

export function useAuth() {
  const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID;
  const { state: sdkState, connect, layout } = useDiscordSDK(clientId);

  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [apiUp, setApiUp] = useState(false);
  const [liveRev, setLiveRev] = useState(0);
  const meSnapshot = useRef("");
  const profileChanged = useRef(false);

  const isDiscordActivity = useMemo(() => isDiscordActivityContext(), []);

  const activityToken = sdkState.status === "ready" ? sdkState.accessToken : undefined;
  const discordUserId = sdkState.status === "ready" ? sdkState.discordUserId : undefined;

  const refreshMe = useCallback(async (overrideToken?: string) => {
    const token = overrideToken ?? activityToken;
    const res = await apiFetch("/auth/me", {}, isDiscordActivity ? token : undefined);
    if (!res.ok) {
      if (res.status === 401) clearCachedMe();
      setMe(res.status === 401 ? null : (readCachedMe() ?? null));
      if (isDiscordActivity) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Akira couldn't find a player with that Discord username.");
      }
      return false;
    }
    const data = (await res.json()) as Me;
    const next = applyCollectionPrefs(data);
    const snapshot = JSON.stringify(next);
    profileChanged.current = snapshot !== meSnapshot.current;
    meSnapshot.current = snapshot;
    writeCachedMe(next);
    setMe(next);
    setError(null);
    if (
      res.headers.get("X-Akira-Cache") !== "1" &&
      (next.collectionOrder !== data.collectionOrder || next.continuousScroll !== data.continuousScroll)
    ) {
      void apiFetch(
        "/auth/me",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            collectionOrder: next.collectionOrder,
            continuousScroll: next.continuousScroll,
          }),
        },
        isDiscordActivity ? token : undefined,
      );
    }
    return true;
  }, [isDiscordActivity, activityToken]);

  const fetchApi = useCallback(
    (path: string, init?: RequestInit) =>
      apiFetch(path, init, isDiscordActivity ? activityToken : undefined),
    [isDiscordActivity, activityToken, apiUp],
  );

  const probeApi = useCallback(
    (path: string, init?: RequestInit) =>
      apiProbe(path, init, isDiscordActivity ? activityToken : undefined),
    [isDiscordActivity, activityToken],
  );

  useEffect(() => {
    if (!isDiscordActivity) return;
    void connect();
  }, [isDiscordActivity, connect]);

  const checkConnection = useCallback(async (opts?: { quiet?: boolean }) => {
    if (!opts?.quiet) setLoading(true);
    const cached = readCachedMe();
    if (cached) setMe((current) => current ?? cached);
    const up = await apiIsUp();
    if (!up) {
      setApiUp(false);
      setMe((current) => current ?? cached);
      if (!opts?.quiet) setLoading(false);
      return false;
    }
    setApiUp(true);
    if (!isDiscordActivity || activityToken) {
      try {
        await refreshMe();
      } catch {
        setMe((current) => current ?? cached);
      }
    }
    if (!opts?.quiet) setLoading(false);
    return true;
  }, [refreshMe, isDiscordActivity, activityToken]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!isDiscordActivity) {
        setLoading(true);
        const cached = readCachedMe();
        if (cached) {
          setMe(cached);
          setLoading(false);
        }
      }
      const up = await apiIsUp();
      if (cancelled) return;
      setApiUp(up);
      if (isDiscordActivity) return;
      if (!up) {
        setMe((current) => current ?? readCachedMe());
        setLoading(false);
        return;
      }
      try {
        await refreshMe();
      } catch {
        if (!cancelled) setMe((current) => current ?? readCachedMe());
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isDiscordActivity, refreshMe]);

  useEffect(() => {
    if (apiUp || loading) return;
    const id = window.setInterval(() => {
      void checkConnection({ quiet: true });
    }, 8000);
    return () => window.clearInterval(id);
  }, [apiUp, loading, checkConnection]);

  useEffect(() => {
    if (sdkState.status === "ready") {
      setLoading(true);
      void refreshMe(sdkState.accessToken).finally(() => setLoading(false));
    }
    if (sdkState.status === "error") {
      setError(sdkState.message);
      setLoading(false);
    }
  }, [sdkState, refreshMe]);

  const pollLive = useCallback(() => {
    void refreshMe().then(() => {
      // Only pages with liveRev subscribers refetch when the profile actually changes.
      if (profileChanged.current) setLiveRev((value) => value + 1);
    });
  }, [refreshMe]);

  // One cheap /auth/me check per minute instead of fanning out every 4 seconds.
  useVisiblePoll(pollLive, 60_000, Boolean(apiUp && me && !loading && !isDiscordActivity));

  return {
    isDiscordActivity,
    activityLayout: layout,
    discordSdk: sdkState.status === "ready" ? sdkState.sdk : undefined,
    discordUserId,
    me: me ? applyCollectionPrefs(me) : null,
    loading: loading || sdkState.status === "loading",
    error,
    apiUp,
    refreshMe,
    checkConnection,
    fetchApi,
    probeApi,
    liveRev,
  };
}
