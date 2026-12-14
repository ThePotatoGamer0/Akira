export type NoticeActionKind =
  | "navigate"
  | "external"
  | "snooze"
  | "dismiss"
  | "complete"
  | "passkey-register"
  | "password-change";

export type NoticeActionVariant = "primary" | "secondary" | "danger" | "ghost";

export type NoticeActionWhen = {
  hasPassword?: boolean;
  hasPasskey?: boolean;
  supportsPasskey?: boolean;
};

export type NoticeAction = {
  id: string;
  text?: string;
  icon?: string;
  kind: NoticeActionKind;
  target?: string;
  variant?: NoticeActionVariant;
  ariaLabel?: string;
  when?: NoticeActionWhen;
};

export type NoticeActionRow = NoticeAction[];

export type NoticeAudienceContext = {
  authMethod?: string;
  hasPassword: boolean;
  hasPasskey: boolean;
  supportsPasskey: boolean;
  createdAt: Date;
};

export type NoticeView = {
  id: string;
  version: number;
  kind: string;
  title: string | null;
  body: string;
  imageUrl: string | null;
  imageAlt: string | null;
  dismissible: boolean;
  actionRows: NoticeActionRow[];
};

export const NOTICE_ICONS = [
  "KeyRound",
  "Fingerprint",
  "MessageCircle",
  "Lock",
  "ArrowRight",
  "Sparkles",
  "ShieldCheck",
  "ExternalLink",
  "Bell",
  "LogIn",
  "UserRound",
  "ChevronRight",
  "X",
  "Check",
  "Newspaper",
] as const;

const ICONS = new Set<string>(NOTICE_ICONS);
const KINDS = new Set<NoticeActionKind>([
  "navigate",
  "external",
  "snooze",
  "dismiss",
  "complete",
  "passkey-register",
  "password-change",
]);
const VARIANTS = new Set<NoticeActionVariant>(["primary", "secondary", "danger", "ghost"]);

/** Accounts older than this were already around when the passkey launch notice was written. */
export const EXISTING_USER_CUTOFF = new Date("2026-12-14T00:00:00Z");

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function safeTarget(kind: NoticeActionKind, raw: unknown): string | undefined {
  const target = text(raw);
  if (!target) return undefined;
  if (kind === "navigate") {
    if (!target.startsWith("/") || target.startsWith("//")) return undefined;
    return target;
  }
  if (kind === "external") {
    try {
      return new URL(target).protocol === "https:" ? target : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function whenMatches(when: unknown, context: NoticeAudienceContext): boolean {
  if (!when || typeof when !== "object") return true;
  const rule = when as NoticeActionWhen;
  if (typeof rule.hasPassword === "boolean" && rule.hasPassword !== context.hasPassword) return false;
  if (typeof rule.hasPasskey === "boolean" && rule.hasPasskey !== context.hasPasskey) return false;
  if (typeof rule.supportsPasskey === "boolean" && rule.supportsPasskey !== context.supportsPasskey) return false;
  return true;
}

/** Parse the JSON column and keep only actions the client knows how to run. */
export function actionRowsFor(raw: unknown, context: NoticeAudienceContext): NoticeActionRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: NoticeActionRow[] = [];
  for (const rawRow of raw.slice(0, 4)) {
    if (!Array.isArray(rawRow)) continue;
    const row: NoticeActionRow = [];
    for (const entry of rawRow.slice(0, 3)) {
      if (!entry || typeof entry !== "object") continue;
      const action = entry as Record<string, unknown>;
      const id = text(action["id"]);
      const kind = action["kind"];
      if (!id || typeof kind !== "string" || !KINDS.has(kind as NoticeActionKind)) continue;
      if (!whenMatches(action["when"], context)) continue;
      const actionText = text(action["text"]);
      const icon = text(action["icon"]);
      const allowedIcon = icon && ICONS.has(icon) ? icon : undefined;
      if (!actionText && !allowedIcon) continue;
      const ariaLabel = text(action["ariaLabel"]);
      if (!actionText && !ariaLabel) continue;
      const variant = action["variant"];
      const kindValue = kind as NoticeActionKind;
      const target = safeTarget(kindValue, action["target"]);
      if ((kindValue === "navigate" || kindValue === "external") && !target) continue;
      row.push({
        id,
        kind: kindValue,
        ...(actionText ? { text: actionText } : {}),
        ...(allowedIcon ? { icon: allowedIcon } : {}),
        ...(variant && typeof variant === "string" && VARIANTS.has(variant as NoticeActionVariant)
          ? { variant: variant as NoticeActionVariant }
          : {}),
        ...(target ? { target } : {}),
        ...(ariaLabel ? { ariaLabel } : {}),
      });
    }
    if (row.length > 0) rows.push(row);
  }
  return rows;
}

export function parseActionRows(raw: string | null | undefined): unknown {
  if (!raw) return [];
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
}

export function safeImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    return new URL(raw).protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

export function audienceMatches(audience: string, context: NoticeAudienceContext): boolean {
  switch (audience) {
    case "all":
      return true;
    case "password-no-passkey":
      return context.authMethod === "password" && !context.hasPasskey && context.supportsPasskey;
    case "dm-login":
      return context.authMethod === "discord_dm";
    case "existing-users":
      return context.createdAt < EXISTING_USER_CUTOFF;
    case "existing-users-no-passkey":
      // The launch copy talks about passkeys, so only show it where they can be used.
      return context.createdAt < EXISTING_USER_CUTOFF && !context.hasPasskey && context.supportsPasskey;
    case "new-feature":
      return context.createdAt < EXISTING_USER_CUTOFF;
    default:
      return false;
  }
}

export type NoticeRecord = {
  id: string;
  version: number;
  kind: string;
  title: string | null;
  body: string;
  imageUrl: string | null;
  imageAlt: string | null;
  dismissible: boolean;
  actionRows: string;
};

export function noticeView(notice: NoticeRecord, context: NoticeAudienceContext): NoticeView {
  return {
    id: notice.id,
    version: notice.version,
    kind: notice.kind,
    title: notice.title,
    body: notice.body,
    imageUrl: safeImageUrl(notice.imageUrl),
    imageAlt: notice.imageAlt,
    dismissible: notice.dismissible,
    actionRows: actionRowsFor(parseActionRows(notice.actionRows), context),
  };
}
