import { apiDebugInfo, apiUrl } from "./api.js";
import { readCapturedErrors, type CapturedError } from "./debugCapture.js";

export const DEBUG_CONTACT = {
  discord: "@thepotatogamer",
  email: "james@potatogamer.uk",
};

export const DEBUG_WARNING =
  "This file contains account-specific information and API responses. Only share it with Akira's maintainer.";

export type DebugIdentity = { id: string; displayName: string; isAdmin: boolean };

export type ProbeApi = (path: string, init?: RequestInit) => Promise<Response>;

export type DebugInput = {
  me: DebugIdentity | null;
  apiUp: boolean;
  loading: boolean;
  isDiscordActivity: boolean;
  probeApi: ProbeApi;
};

type ProbeTarget = { label: string; path: string };

type ProbeResult = {
  label: string;
  path: string;
  url: string;
  durationMs: number;
  status: number | null;
  statusText: string | null;
  ok: boolean;
  redirected: boolean;
  type: string | null;
  headers: Record<string, string>;
  bodyBytes: number | null;
  body: string | null;
  truncated: boolean;
  timedOut: boolean;
  error: { name: string; message: string; stack: string | null } | null;
  json?: unknown;
};

const BODY_LIMIT = 12_000;
const PROBE_TIMEOUT_MS = 6_000;
const PROBE_CONCURRENCY = 3;
const SENSITIVE_KEY = /(password|passwd|token|secret|session|cookie|authorization|api[-_]?key)/i;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function media(query: string): boolean | null {
  if (typeof window === "undefined" || !window.matchMedia) return null;
  return safe(() => window.matchMedia(query).matches, null);
}

function absoluteUrl(path: string): string {
  const url = apiUrl(path);
  if (typeof window === "undefined") return url;
  return safe(() => new URL(url, window.location.href).toString(), url);
}

function versionAfter(userAgent: string, token: string): string | null {
  const match = userAgent.match(new RegExp(`${token}([0-9.]+)`, "i"));
  return match?.[1] ?? null;
}

export function browserLabel(userAgent: string): string {
  if (/\bDiscord\b/i.test(userAgent)) return "Discord";
  if (/Edg[/A]/i.test(userAgent)) {
    return `Edge ${versionAfter(userAgent, "Edg/") ?? versionAfter(userAgent, "EdgA/") ?? ""}`.trim();
  }
  if (/OPR\//i.test(userAgent)) return `Opera ${versionAfter(userAgent, "OPR/") ?? ""}`.trim();
  if (/CriOS\//i.test(userAgent)) return `Chrome iOS ${versionAfter(userAgent, "CriOS/") ?? ""}`.trim();
  if (/FxiOS\//i.test(userAgent)) return `Firefox iOS ${versionAfter(userAgent, "FxiOS/") ?? ""}`.trim();
  if (/Chrome\//i.test(userAgent)) return `Chrome ${versionAfter(userAgent, "Chrome/") ?? ""}`.trim();
  if (/Firefox\//i.test(userAgent)) return `Firefox ${versionAfter(userAgent, "Firefox/") ?? ""}`.trim();
  if (/Version\//i.test(userAgent) && /Safari\//i.test(userAgent)) {
    return `Safari ${versionAfter(userAgent, "Version/") ?? ""}`.trim();
  }
  return "Unknown browser";
}

export function osLabel(userAgent: string, platform: string, maxTouchPoints: number): string {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS / iPadOS";
  if (/Android/i.test(userAgent)) {
    const version = userAgent.match(/Android\s([0-9.]+)/i)?.[1];
    return version ? `Android ${version}` : "Android";
  }
  if (/Windows NT/i.test(userAgent)) return "Windows";
  if (/CrOS/i.test(userAgent)) return "ChromeOS";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return maxTouchPoints > 1 ? "iPadOS" : "macOS";
  if (/Linux/i.test(userAgent)) return "Linux";
  return platform || "Unknown platform";
}

export function deviceLabel(userAgent: string, maxTouchPoints: number): string {
  if (/iPhone|iPod/i.test(userAgent)) return "phone";
  if (/iPad/i.test(userAgent) || (maxTouchPoints > 1 && /Macintosh|Mac OS X/i.test(userAgent))) return "tablet";
  if (/Android/i.test(userAgent)) return /Mobile/i.test(userAgent) ? "phone" : "tablet";
  return media("(pointer: coarse)") ? "touch device" : "desktop";
}

type NavigatorWithExtras = Navigator & {
  deviceMemory?: number;
  userAgentData?: {
    brands?: Array<{ brand: string; version: string }>;
    mobile?: boolean;
    platform?: string;
    getHighEntropyValues?: (hints: string[]) => Promise<Record<string, unknown>>;
  };
  connection?: {
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
    saveData?: boolean;
  };
  standalone?: boolean;
};

async function browserInfo(): Promise<Record<string, unknown>> {
  const nav = navigator as NavigatorWithExtras;
  const userAgentData = nav.userAgentData;
  let highEntropy: Record<string, unknown> | null = null;
  if (userAgentData?.getHighEntropyValues) {
    highEntropy = await userAgentData
      .getHighEntropyValues(["architecture", "bitness", "model", "platformVersion", "uaFullVersion", "fullVersionList"])
      .catch(() => null);
  }
  const navigation = safe(
    () => performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined,
    undefined,
  );
  const memory = safe(
    () =>
      (performance as Performance & {
        memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
      }).memory,
    undefined,
  );
  const screenInfo = safe(
    () => ({
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
      colorDepth: screen.colorDepth,
      pixelDepth: screen.pixelDepth,
      orientation: screen.orientation
        ? { type: screen.orientation.type, angle: screen.orientation.angle }
        : null,
    }),
    null,
  );
  return {
    userAgent: nav.userAgent,
    appName: nav.appName,
    appVersion: nav.appVersion,
    vendor: nav.vendor,
    product: nav.product,
    platform: nav.platform,
    language: nav.language,
    languages: [...(nav.languages ?? [])],
    online: nav.onLine,
    cookieEnabled: nav.cookieEnabled,
    webdriver: nav.webdriver,
    doNotTrack: nav.doNotTrack,
    timezone: safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone, null),
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    locale: safe(() => Intl.DateTimeFormat().resolvedOptions().locale, null),
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    userAgentData: userAgentData
      ? {
          brands: userAgentData.brands ?? null,
          mobile: userAgentData.mobile ?? null,
          platform: userAgentData.platform ?? null,
          highEntropy,
        }
      : null,
    connection: nav.connection
      ? {
          effectiveType: nav.connection.effectiveType ?? null,
          downlink: nav.connection.downlink ?? null,
          rtt: nav.connection.rtt ?? null,
          saveData: nav.connection.saveData ?? null,
        }
      : null,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      visualViewport: window.visualViewport
        ? {
            width: window.visualViewport.width,
            height: window.visualViewport.height,
            scale: window.visualViewport.scale,
          }
        : null,
    },
    screen: screenInfo,
    media: {
      dark: media("(prefers-color-scheme: dark)"),
      light: media("(prefers-color-scheme: light)"),
      reducedMotion: media("(prefers-reduced-motion: reduce)"),
      pointerCoarse: media("(pointer: coarse)"),
      pointerFine: media("(pointer: fine)"),
      hover: media("(hover: hover)"),
      standalone: media("(display-mode: standalone)"),
      fullscreen: media("(display-mode: fullscreen)"),
      minimalUi: media("(display-mode: minimal-ui)"),
    },
    labels: {
      browser: browserLabel(nav.userAgent),
      os: osLabel(nav.userAgent, nav.platform, nav.maxTouchPoints ?? 0),
      device: deviceLabel(nav.userAgent, nav.maxTouchPoints ?? 0),
    },
    standalone: Boolean(nav.standalone),
    secureContext: window.isSecureContext,
    visibilityState: document.visibilityState,
    readyState: document.readyState,
    hasFocus: document.hasFocus(),
    referrer: document.referrer || null,
    title: document.title,
    url: window.location.href,
    path: window.location.pathname,
    timeOrigin: performance.timeOrigin,
    navigation: navigation
      ? {
          type: navigation.type,
          startTime: navigation.startTime,
          domContentLoaded: navigation.domContentLoadedEventEnd,
          loadEventEnd: navigation.loadEventEnd,
          transferSize: navigation.transferSize,
          encodedBodySize: navigation.encodedBodySize,
          decodedBodySize: navigation.decodedBodySize,
        }
      : null,
    memory: memory ?? null,
  };
}

function featureInfo(): Record<string, boolean | null> {
  const nav = navigator as NavigatorWithExtras;
  return {
    fetch: typeof fetch === "function",
    abortController: typeof AbortController === "function",
    serviceWorker: "serviceWorker" in navigator,
    caches: "caches" in window,
    localStorage: safe(() => Boolean(window.localStorage), false),
    sessionStorage: safe(() => Boolean(window.sessionStorage), false),
    indexedDb: "indexedDB" in window,
    clipboard: Boolean(nav.clipboard),
    share: typeof nav.share === "function",
    matchMedia: typeof window.matchMedia === "function",
    resizeObserver: "ResizeObserver" in window,
    intersectionObserver: "IntersectionObserver" in window,
    webSocket: "WebSocket" in window,
    webAssembly: "WebAssembly" in window,
    structuredClone: typeof structuredClone === "function",
    notification: "Notification" in window,
    vibration: "vibrate" in nav,
  };
}

function storageSummary(storage: Storage | undefined): {
  available: boolean;
  keys: Array<{ key: string; valueLength: number }>;
} {
  if (!storage) return { available: false, keys: [] };
  try {
    const keys: Array<{ key: string; valueLength: number }> = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key) continue;
      keys.push({ key, valueLength: storage.getItem(key)?.length ?? 0 });
    }
    return { available: true, keys };
  } catch {
    return { available: false, keys: [] };
  }
}

async function storageInfo(): Promise<Record<string, unknown>> {
  const nav = navigator as NavigatorWithExtras;
  const estimate = await safeAsync(() => nav.storage?.estimate?.(), null);
  const persisted = await safeAsync(() => nav.storage?.persisted?.(), null);
  return {
    localStorage: safe(() => storageSummary(window.localStorage), { available: false, keys: [] }),
    sessionStorage: safe(() => storageSummary(window.sessionStorage), { available: false, keys: [] }),
    estimate: estimate
      ? { usage: estimate.usage ?? null, quota: estimate.quota ?? null }
      : null,
    persisted,
  };
}

async function safeAsync<T>(fn: () => Promise<T> | T, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

async function pwaInfo(): Promise<Record<string, unknown>> {
  const nav = navigator as NavigatorWithExtras;
  const registrations = await safeAsync(async () => {
    if (!("serviceWorker" in navigator)) return [];
    const rows = await navigator.serviceWorker.getRegistrations();
    return rows.map((row) => ({
      scope: row.scope,
      scriptURL: row.active?.scriptURL ?? row.installing?.scriptURL ?? row.waiting?.scriptURL ?? null,
      active: row.active?.state ?? null,
      installing: row.installing?.state ?? null,
      waiting: row.waiting?.state ?? null,
    }));
  }, []);
  const cacheNames = await safeAsync(async () => ("caches" in window ? await caches.keys() : []), []);
  return {
    serviceWorkerSupported: "serviceWorker" in navigator,
    controller: "serviceWorker" in navigator ? navigator.serviceWorker.controller?.scriptURL ?? null : null,
    registrations,
    cacheNames,
    standalone: Boolean(nav.standalone) || media("(display-mode: standalone)") === true,
  };
}

export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redact(item, seen);
  }
  return output;
}

export function truncateText(text: string, limit = BODY_LIMIT): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false };
  return { text: `${text.slice(0, limit)}\n…[truncated]`, truncated: true };
}

function responseHeaders(headers: Headers): Record<string, string> {
  const output: Record<string, string> = {};
  headers.forEach((value, key) => {
    output[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : value;
  });
  return output;
}

function errorDetail(err: unknown): { name: string; message: string; stack: string | null } {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
      stack: err.stack ? truncateText(err.stack, 4_000).text : null,
    };
  }
  return { name: "Error", message: String(err), stack: null };
}

async function probeTarget(input: DebugInput, target: ProbeTarget, timeoutMs = PROBE_TIMEOUT_MS): Promise<ProbeResult> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await input.probeApi(target.path, { signal: controller.signal });
    const text = await res.text();
    let json: unknown;
    let bodyText = text;
    try {
      json = JSON.parse(text) as unknown;
      bodyText = JSON.stringify(redact(json), null, 2);
    } catch {
      /* Not JSON; keep the raw text. */
    }
    const truncated = truncateText(bodyText);
    return {
      label: target.label,
      path: target.path,
      url: absoluteUrl(target.path),
      durationMs: Math.round(performance.now() - started),
      status: res.status,
      statusText: res.statusText,
      ok: res.ok,
      redirected: res.redirected,
      type: res.type,
      headers: responseHeaders(res.headers),
      bodyBytes: new TextEncoder().encode(text).length,
      body: truncated.text,
      truncated: truncated.truncated,
      timedOut: false,
      error: null,
      json,
    };
  } catch (err) {
    const detail = errorDetail(err);
    return {
      label: target.label,
      path: target.path,
      url: absoluteUrl(target.path),
      durationMs: Math.round(performance.now() - started),
      status: null,
      statusText: null,
      ok: false,
      redirected: false,
      type: null,
      headers: {},
      bodyBytes: null,
      body: null,
      truncated: false,
      timedOut: detail.name === "AbortError",
      error: detail,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const output = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      output[index] = await fn(items[index]!, index);
    }
  });
  await Promise.all(workers);
  return output;
}

function probeTargets(input: DebugInput): ProbeTarget[] {
  const targets: ProbeTarget[] = [
    { label: "Auth profile", path: "/auth/me" },
    { label: "Collection players", path: "/collection/players" },
    { label: "Collection mentions", path: "/collection/mentions" },
    { label: "Economy bits", path: "/economy/bits" },
    { label: "Economy cooldowns", path: "/economy/cooldowns" },
    { label: "Economy status", path: "/economy/status" },
    { label: "Economy shop", path: "/economy/shop" },
    { label: "Economy pool", path: "/economy/pool" },
    { label: "Reminders", path: "/reminders" },
    { label: "Stats cards", path: "/stats/cards" },
    { label: "Stats bits", path: "/stats/bits" },
    { label: "Stats completion", path: "/stats/completion" },
    { label: "Catalog", path: "/lookup/catalog" },
    { label: "Farm hello", path: "/farm/hello" },
  ];
  if (input.me) {
    const id = encodeURIComponent(input.me.id);
    targets.push(
      { label: "Collection studio", path: `/collection/${id}/studio` },
      { label: "Collection slice", path: `/collection/${id}?limit=1&offset=0&order=auto` },
    );
  }
  if (!input.isDiscordActivity) {
    targets.push(
      { label: "Channel", path: "/channel" },
      { label: "Channel composer", path: "/channel/composer" },
      { label: "Channel gifs", path: "/channel/gifs" },
    );
  }
  if (input.me?.isAdmin) {
    targets.push(
      { label: "Admin characters", path: "/admin/characters" },
      { label: "Admin card variants", path: "/admin/cards/variants" },
      { label: "Admin cards", path: "/admin/cards" },
      { label: "Admin players", path: "/admin/players" },
    );
  }
  return targets;
}

export async function collectStaticInfo(input: DebugInput): Promise<Record<string, unknown>> {
  const [browser, storage, pwa] = await Promise.all([browserInfo(), storageInfo(), pwaInfo()]);
  return {
    app: {
      clientVersion: __AKIRA_CLIENT_VERSION__,
      buildTime: __AKIRA_BUILD_TIME__,
      api: apiDebugInfo(),
      contact: DEBUG_CONTACT,
    },
    auth: {
      signedIn: Boolean(input.me),
      loading: input.loading,
      apiUp: input.apiUp,
      isDiscordActivity: input.isDiscordActivity,
      player: input.me ? { id: input.me.id, displayName: input.me.displayName, isAdmin: input.me.isAdmin } : null,
    },
    browser,
    features: featureInfo(),
    storage,
    pwa,
    errors: readCapturedErrors() satisfies CapturedError[],
  };
}

export async function collectDebugInfo(
  input: DebugInput,
  onProgress?: (message: string) => void,
): Promise<Record<string, unknown>> {
  onProgress?.("Collecting device information…");
  const staticInfo = await collectStaticInfo(input);

  onProgress?.("Checking /health…");
  const health = await probeTarget(input, { label: "Health", path: "/health" }, 5_000);
  const probes: ProbeResult[] = [health];
  const skipped: string[] = [];

  if (health.ok && (health.json as { ok?: unknown } | undefined)?.ok !== false) {
    const targets = probeTargets(input);
    const results = await mapLimit(targets, PROBE_CONCURRENCY, async (target) => {
      onProgress?.(`Checking ${target.label}…`);
      return probeTarget(input, target);
    });
    probes.push(...results);

    if (input.me) {
      const id = encodeURIComponent(input.me.id);
      const slice = probes.find((probe) => probe.path.startsWith(`/collection/${id}?`))?.json as
        | { cards?: Array<{ id?: unknown }> }
        | undefined;
      const cardId = slice?.cards?.[0]?.id;
      if (typeof cardId === "string") {
        onProgress?.("Checking a collection card…");
        probes.push(
          await probeTarget(input, {
            label: "Collection card",
            path: `/collection/${id}/cards/${encodeURIComponent(cardId)}`,
          }),
        );
      }
    }

    const catalog = probes.find((probe) => probe.path === "/lookup/catalog")?.json as
      | { series?: Array<{ slug?: unknown }> }
      | undefined;
    const seriesSlug = catalog?.series?.[0]?.slug;
    if (typeof seriesSlug === "string") {
      onProgress?.("Checking a catalog series…");
      const series = await probeTarget(input, {
        label: "Catalog series",
        path: `/lookup/series/${encodeURIComponent(seriesSlug)}`,
      });
      probes.push(series);
      const characterSlug = (series.json as { characters?: Array<{ slug?: unknown }> } | undefined)?.characters?.[0]?.slug;
      if (typeof characterSlug === "string") {
        onProgress?.("Checking a catalog character…");
        probes.push(
          await probeTarget(input, {
            label: "Catalog character",
            path: `/lookup/series/${encodeURIComponent(seriesSlug)}/characters/${encodeURIComponent(characterSlug)}`,
          }),
        );
      }
    }
  } else {
    skipped.push("The API health check failed, so the remaining endpoint probes were skipped.");
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    warning: DEBUG_WARNING,
    contact: DEBUG_CONTACT,
    ...staticInfo,
    probes: probes.map(({ json: _json, ...rest }) => rest),
    probesSkipped: skipped,
  };
}

export function debugFileName(version = __AKIRA_CLIENT_VERSION__, at = new Date()): string {
  const stamp = at.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "").replace("T", "-");
  return `akira-debug-${version}-${stamp}.json`;
}

export function downloadJson(text: string, filename: string): void {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* Fall through to the textarea path. */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "true");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}
