export type VersionMismatchKind = "api-older" | "api-newer";

type ParsedVersion = { core: [number, number, number]; suffix: string };

export const FORCE_RELOAD_AFTER_API_AGE_MS = 2 * 60 * 60 * 1000;
export const FORCE_RELOAD_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function parseVersion(raw: string): ParsedVersion | null {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(raw.trim());
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    suffix: match[4] ?? "",
  };
}

/** Compare two Akira versions. Returns negative when a < b, 0 equal, positive when a > b. */
export function compareVersions(a: string, b: string): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    const diff = left.core[index]! - right.core[index]!;
    if (diff !== 0) return diff;
  }
  if (left.suffix === right.suffix) return 0;
  if (!left.suffix) return -1;
  if (!right.suffix) return 1;
  return left.suffix.localeCompare(right.suffix);
}

export function classifyVersionMismatch(
  clientVersion: string,
  apiVersion: string,
): VersionMismatchKind | null {
  if (!clientVersion || !apiVersion || clientVersion === apiVersion) return null;
  const compared = compareVersions(clientVersion, apiVersion);
  if (compared === null || compared === 0) return null;
  return compared < 0 ? "api-newer" : "api-older";
}

export function shouldForceReload(input: {
  clientVersion: string;
  apiVersion: string;
  apiBuildTime: string | null;
  now: number;
  lastReloadAt: number | null;
  reloadCooldownMs?: number;
  apiGraceMs?: number;
}): boolean {
  if (classifyVersionMismatch(input.clientVersion, input.apiVersion) !== "api-newer") return false;
  if (!input.apiBuildTime) return false;
  const builtAt = Date.parse(input.apiBuildTime);
  if (!Number.isFinite(builtAt)) return false;
  const apiGraceMs = input.apiGraceMs ?? FORCE_RELOAD_AFTER_API_AGE_MS;
  if (input.now - builtAt < apiGraceMs) return false;
  const cooldown = input.reloadCooldownMs ?? FORCE_RELOAD_COOLDOWN_MS;
  if (input.lastReloadAt !== null && Number.isFinite(input.lastReloadAt) && input.now - input.lastReloadAt < cooldown) {
    return false;
  }
  return true;
}
