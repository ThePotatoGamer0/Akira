import {
  cacheableGet,
  cachedJsonResponse,
  forgetAccountOnUnauthorized,
  isProfileRead,
  nappingMutationResponse,
  rememberAccount,
  rememberGet,
  readCachedGet,
  shouldUseCache,
} from "./offlineCache.js";

// Optional access keeps this module importable by plain Node tests; Vite always
// supplies import.meta.env in the real client build.
const configuredApiBase = (
  (import.meta as unknown as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? ""
).replace(/\/$/, "");

/** Must match the Activities → URL Mappings prefix whose target is the API host. */
export const API_PROXY_PREFIX = "/api";

/** True on discordsays.com, where other hosts are blocked and `/api` is the mapped proxy. */
export function onDiscordActivityProxy(): boolean {
  return typeof window !== "undefined" && window.location.hostname.endsWith("discordsays.com");
}

function liveApiBase(): string {
  return onDiscordActivityProxy() ? API_PROXY_PREFIX : configuredApiBase;
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//.test(path)) {
    if (onDiscordActivityProxy() && configuredApiBase) {
      try {
        const url = new URL(path);
        if (url.host === new URL(configuredApiBase).host) {
          return `${API_PROXY_PREFIX}${url.pathname}${url.search}`;
        }
      } catch {
        return path;
      }
    }
    return path;
  }
  return `${liveApiBase()}${path.startsWith("/") ? path : `/${path}`}`;
}

/** WebSocket URL for an API path. Uses the API host when VITE_API_URL is set. */
export function apiSocketUrl(path: string): string {
  const httpUrl = apiUrl(path);
  if (/^https?:\/\//.test(httpUrl)) return httpUrl.replace(/^http/, "ws");
  const url = new URL(httpUrl, window.location.href);
  url.protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

function cacheGet(path: string, init?: RequestInit): Response | null {
  if (!cacheableGet(path, init)) return null;
  const body = readCachedGet(path);
  return body ? cachedJsonResponse(body) : null;
}

export async function apiFetch(
  path: string,
  init?: RequestInit,
  activityToken?: string,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (activityToken) headers.set("Authorization", `Bearer ${activityToken}`);
  try {
    const res = await fetch(apiUrl(path), {
      ...init,
      headers,
      credentials: activityToken ? "omit" : "include",
    });
    // The server answered and said there is no session: this device is signed
    // out, so the last player's cached profile and pages go with it. A Discord
    // Activity token is the host's own session and is not this device's login.
    if (res.status === 401 && !activityToken) forgetAccountOnUnauthorized();
    // A response served from the cache carries a past profile, never a new one.
    if (res.ok && !res.headers.has("X-Akira-Cache") && isProfileRead(path)) {
      rememberAccount(await res.clone().text());
    }
    if (res.ok && cacheableGet(path, init)) {
      const text = await res.clone().text();
      rememberGet(path, text);
    }
    if (shouldUseCache(res)) {
      const cached = cacheGet(path, init);
      if (cached) return cached;
      if (!cacheableGet(path, init)) return nappingMutationResponse();
    }
    return res;
  } catch {
    const cached = cacheGet(path, init);
    if (cached) return cached;
    if (!cacheableGet(path, init)) return nappingMutationResponse();
    return nappingMutationResponse();
  }
}

/**
 * A raw request for the About page. It deliberately skips the offline cache and
 * the napping fallback, so a debug probe reports what the API really answered.
 */
export async function apiProbe(
  path: string,
  init?: RequestInit,
  activityToken?: string,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (activityToken) headers.set("Authorization", `Bearer ${activityToken}`);
  return fetch(apiUrl(path), {
    ...init,
    headers,
    cache: "no-store",
    credentials: activityToken ? "omit" : "include",
  });
}

/** What the About page shows, and what the debug export records, about the API URL. */
export function apiDebugInfo(): {
  configuredBase: string;
  proxyMode: boolean;
  liveBase: string;
  healthUrl: string;
  healthAbsolute: string;
} {
  const healthUrl = apiUrl("/health");
  let healthAbsolute = healthUrl;
  if (typeof window !== "undefined") {
    try {
      healthAbsolute = new URL(healthUrl, window.location.href).toString();
    } catch {
      /* Keep the relative path. */
    }
  }
  return {
    configuredBase: configuredApiBase,
    proxyMode: onDiscordActivityProxy(),
    liveBase: liveApiBase(),
    healthUrl,
    healthAbsolute,
  };
}

export type ApiHealth = {
  ok: boolean;
  version: string | null;
  buildTime: string | null;
  time: string | null;
};

/** Read the API health/version document. Returns null when the API cannot be reached. */
export async function apiHealth(timeoutMs = 5000): Promise<ApiHealth | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl("/health"), {
      signal: ctrl.signal,
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, version: null, buildTime: null, time: null };
    const body = (await res.json().catch(() => null)) as {
      ok?: unknown;
      version?: unknown;
      buildTime?: unknown;
      time?: unknown;
    } | null;
    return {
      ok: body?.ok === true,
      version: typeof body?.version === "string" ? body.version : null,
      buildTime: typeof body?.buildTime === "string" ? body.buildTime : null,
      time: typeof body?.time === "string" ? body.time : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** True when GET /health returns `{ ok: true }`. A dropped connection counts as down. */
export async function apiIsUp(timeoutMs = 5000): Promise<boolean> {
  const health = await apiHealth(timeoutMs);
  return health?.ok === true;
}
