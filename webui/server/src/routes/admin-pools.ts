import { Router } from "express";
import { BUFF_KINDS, poolChoices, poolGoal, poolTier, type BuffKind } from "@akira/core/game/buffs.js";
import { fetchWithTimeout } from "@akira/core/utils/fetch-timeout.js";
import { loadFrame } from "@akira/core/utils/frames.js";
import { prisma } from "../db/client.js";
import { logAdminAction } from "../admin-audit.js";

export const adminPoolsRouter = Router();

type GuildInfo = { name: string | null; iconUrl: string | null };
const guildInfoCache = new Map<string, { at: number; value: GuildInfo }>();
const GUILD_INFO_TTL_MS = 10 * 60 * 1000;
const GUILD_INFO_FAILURE_TTL_MS = 60 * 1000;

async function guildInfo(guildId: string): Promise<GuildInfo> {
  const cached = guildInfoCache.get(guildId);
  if (cached && Date.now() - cached.at < (cached.value.name ? GUILD_INFO_TTL_MS : GUILD_INFO_FAILURE_TTL_MS)) {
    return cached.value;
  }
  const token = process.env["DISCORD_TOKEN"]?.trim() ?? "";
  if (!token || process.env["NODE_ENV"] === "test") {
    const value = { name: null, iconUrl: null };
    guildInfoCache.set(guildId, { at: Date.now(), value });
    return value;
  }
  try {
    const res = await fetchWithTimeout(
      `https://discord.com/api/v10/guilds/${encodeURIComponent(guildId)}`,
      { headers: { Authorization: `Bot ${token}` } },
      5_000,
    );
    if (!res.ok) throw new Error(`Discord returned ${res.status}`);
    const body = (await res.json()) as { name?: unknown; icon?: unknown };
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : null;
    const iconUrl =
      typeof body.icon === "string" && /^[a-zA-Z0-9_]+$/.test(body.icon)
        ? `https://cdn.discordapp.com/icons/${guildId}/${body.icon}.png?size=128`
        : null;
    const value = { name, iconUrl };
    guildInfoCache.set(guildId, { at: Date.now(), value });
    return value;
  } catch {
    const value = { name: null, iconUrl: null };
    guildInfoCache.set(guildId, { at: Date.now(), value });
    return value;
  }
}

const SNOWFLAKE = /^\d{5,22}$/;
const BUFF_SET = new Set<string>(BUFF_KINDS);

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function snowflakeOrNull(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  const raw = text(value);
  if (!SNOWFLAKE.test(raw)) return { ok: false };
  return { ok: true, value: raw };
}

function whole(value: unknown, min = 0, max = 2_000_000_000): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function dateOrNull(value: unknown): { ok: true; value: Date | null } | { ok: false } {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { ok: false };
  return { ok: true, value: date };
}

function buffList(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, value: null };
  const raw = Array.isArray(value)
    ? value.map((item) => text(item)).filter(Boolean).join(",")
    : typeof value === "string"
      ? value.split(",").map((item) => item.trim()).filter(Boolean).join(",")
      : null;
  if (raw === null) return { ok: false };
  if (raw === "") return { ok: true, value: null };
  const kinds = raw.split(",");
  if (kinds.some((kind) => !BUFF_SET.has(kind))) return { ok: false };
  return { ok: true, value: [...new Set(kinds)].join(",") };
}

function pollOptionsOrNull(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (Array.isArray(value)) {
    const kinds = value.map((item) => text(item)).filter(Boolean);
    if (kinds.some((kind) => !BUFF_SET.has(kind))) return { ok: false };
    return { ok: true, value: kinds.length ? JSON.stringify(kinds) : null };
  }
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return { ok: true, value: null };
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return { ok: false };
      const kinds = parsed.filter((item): item is string => typeof item === "string" && BUFF_SET.has(item));
      return { ok: true, value: kinds.length ? JSON.stringify(kinds) : null };
    } catch {
      return { ok: false };
    }
  }
  return { ok: false };
}

function presentPool(row: {
  guildId: string;
  totalBits: number;
  carriedBits: number;
  lastReset: Date | null;
  activeBuff: string | null;
  buffTier: number;
  buffExpiry: Date | null;
  pollMessage: string | null;
  pollDay: string | null;
  pollOptions: string | null;
  pollGoal: number | null;
} | null, guildId: string) {
  if (!row) return null;
  let pollOptions: BuffKind[] = [];
  if (row.pollOptions) {
    try {
      const parsed = JSON.parse(row.pollOptions) as unknown;
      if (Array.isArray(parsed)) {
        pollOptions = parsed.filter((item): item is BuffKind => typeof item === "string" && BUFF_SET.has(item));
      }
    } catch {
      pollOptions = [];
    }
  }
  return {
    guildId,
    totalBits: row.totalBits,
    carriedBits: row.carriedBits,
    lastReset: row.lastReset?.toISOString() ?? null,
    activeBuff: row.activeBuff,
    activeBuffKinds: row.activeBuff ? row.activeBuff.split(",").filter(Boolean) : [],
    buffTier: row.buffTier,
    buffExpiry: row.buffExpiry?.toISOString() ?? null,
    pollMessage: row.pollMessage,
    pollDay: row.pollDay,
    pollOptions,
    pollGoal: row.pollGoal,
    tier: poolTier(row.totalBits),
    goal: poolGoal(row.totalBits),
    choices: poolChoices(poolTier(row.totalBits)),
  };
}

async function loadPools() {
  const [pools, configs] = await Promise.all([
    prisma.serverPool.findMany({ orderBy: { guildId: "asc" } }),
    prisma.guildConfig.findMany({ orderBy: { guildId: "asc" } }),
  ]);
  const poolByGuild = new Map(pools.map((row) => [row.guildId, row]));
  const configByGuild = new Map(configs.map((row) => [row.guildId, row]));
  const guildIds = [...new Set([...pools.map((row) => row.guildId), ...configs.map((row) => row.guildId)])].sort();
  const guildInfos = await Promise.all(guildIds.map((guildId) => guildInfo(guildId)));
  return guildIds.map((guildId, index) => {
    const config = configByGuild.get(guildId);
    const pool = poolByGuild.get(guildId) ?? null;
    return {
      guildId,
      guild: guildInfos[index] ?? { name: null, iconUrl: null },
      config: {
        dropChannelId: config?.dropChannelId ?? null,
        poolChannelId: config?.poolChannelId ?? null,
        updatesChannelId: config?.updatesChannelId ?? null,
        karutaPrefix: config?.karutaPrefix ?? false,
        defaultFrameId: config?.defaultFrameId ?? 0,
      },
      pool: presentPool(pool, guildId),
    };
  });
}

adminPoolsRouter.get("/", async (_req, res) => {
  res.json({ pools: await loadPools(), buffKinds: [...BUFF_KINDS] });
});

adminPoolsRouter.patch("/:guildId", async (req, res) => {
  const guildId = req.params["guildId"] ?? "";
  if (!SNOWFLAKE.test(guildId)) {
    res.status(400).json({ error: "That guild id doesn't look right." });
    return;
  }
  const body = req.body ?? {};
  const configData: {
    dropChannelId?: string | null;
    poolChannelId?: string | null;
    updatesChannelId?: string | null;
    defaultFrameId?: number;
    karutaPrefix?: boolean;
  } = {};
  for (const key of ["dropChannelId", "poolChannelId", "updatesChannelId"] as const) {
    if (!(key in body)) continue;
    const parsed = snowflakeOrNull(body[key]);
    if (!parsed.ok) {
      res.status(400).json({ error: `${key} needs a Discord channel id, or be empty.` });
      return;
    }
    configData[key] = parsed.value;
  }
  if ("defaultFrameId" in body) {
    const frameId = whole(body.defaultFrameId, 0, 999);
    if (frameId === null || !loadFrame(frameId)) {
      res.status(400).json({ error: "That server frame doesn't exist." });
      return;
    }
    configData.defaultFrameId = frameId;
  }
  if ("karutaPrefix" in body) {
    if (typeof body.karutaPrefix !== "boolean") {
      res.status(400).json({ error: "karutaPrefix needs to be true or false." });
      return;
    }
    configData.karutaPrefix = body.karutaPrefix;
  }

  const poolData: {
    totalBits?: number;
    carriedBits?: number;
    activeBuff?: string | null;
    buffTier?: number;
    buffExpiry?: Date | null;
    lastReset?: Date | null;
    pollMessage?: string | null;
    pollDay?: string | null;
    pollOptions?: string | null;
    pollGoal?: number | null;
  } = {};
  if ("totalBits" in body) {
    const value = whole(body.totalBits);
    if (value === null) {
      res.status(400).json({ error: "totalBits needs to be a whole number, zero or more." });
      return;
    }
    poolData.totalBits = value;
  }
  if ("carriedBits" in body) {
    const value = whole(body.carriedBits);
    if (value === null) {
      res.status(400).json({ error: "carriedBits needs to be a whole number, zero or more." });
      return;
    }
    poolData.carriedBits = value;
  }
  if ("activeBuff" in body || "activeBuffKinds" in body) {
    const parsed = buffList("activeBuff" in body ? body.activeBuff : body.activeBuffKinds);
    if (!parsed.ok) {
      res.status(400).json({ error: "That active buff list contains an unknown buff." });
      return;
    }
    poolData.activeBuff = parsed.value;
  }
  if ("buffTier" in body) {
    const value = whole(body.buffTier, 0, 4);
    if (value === null) {
      res.status(400).json({ error: "buffTier needs to be between 0 and 4." });
      return;
    }
    poolData.buffTier = value;
  }
  if ("buffExpiry" in body) {
    const parsed = dateOrNull(body.buffExpiry);
    if (!parsed.ok) {
      res.status(400).json({ error: "buffExpiry needs a date or be empty." });
      return;
    }
    poolData.buffExpiry = parsed.value;
  }
  if ("lastReset" in body) {
    const parsed = dateOrNull(body.lastReset);
    if (!parsed.ok) {
      res.status(400).json({ error: "lastReset needs a date or be empty." });
      return;
    }
    poolData.lastReset = parsed.value;
  }
  if ("pollMessage" in body) {
    const raw = text(body.pollMessage);
    if (raw && !/^\d{5,22}\/\d{5,22}$/.test(raw)) {
      res.status(400).json({ error: "pollMessage needs channelId/messageId or be empty." });
      return;
    }
    poolData.pollMessage = raw || null;
  }
  if ("pollDay" in body) {
    const raw = text(body.pollDay);
    if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      res.status(400).json({ error: "pollDay needs YYYY-MM-DD or be empty." });
      return;
    }
    poolData.pollDay = raw || null;
  }
  if ("pollOptions" in body) {
    const parsed = pollOptionsOrNull(body.pollOptions);
    if (!parsed.ok) {
      res.status(400).json({ error: "pollOptions contains an unknown buff." });
      return;
    }
    poolData.pollOptions = parsed.value;
  }
  if ("pollGoal" in body) {
    if (body.pollGoal === null || body.pollGoal === "") {
      poolData.pollGoal = null;
    } else {
      const value = whole(body.pollGoal, 0, 1_000_000);
      if (value === null) {
        res.status(400).json({ error: "pollGoal needs to be a whole number or be empty." });
        return;
      }
      poolData.pollGoal = value;
    }
  }
  if (body.clearPoll === true) {
    poolData.pollMessage = null;
    poolData.pollDay = null;
    poolData.pollOptions = null;
    poolData.pollGoal = null;
  }
  if (body.clearBuff === true) {
    poolData.activeBuff = null;
    poolData.buffExpiry = null;
    poolData.buffTier = 0;
  }
  if (body.resetPool === true) {
    poolData.totalBits = 0;
    poolData.carriedBits = 0;
    poolData.lastReset = null;
  }

  const touchesConfig = Object.keys(configData).length > 0;
  const touchesPool = Object.keys(poolData).length > 0;
  if (!touchesConfig && !touchesPool) {
    res.status(400).json({ error: "Akira needs something to update." });
    return;
  }
  if (touchesConfig) {
    await prisma.guildConfig.upsert({
      where: { guildId },
      create: { guildId, ...configData },
      update: configData,
    });
  }
  if (touchesPool) {
    await prisma.serverPool.upsert({
      where: { guildId },
      create: { guildId, ...poolData },
      update: poolData,
    });
  }
  logAdminAction(
    "pool.update",
    guildId,
    Object.keys(body).filter((key) => key in body).join(", "),
  );
  const pools = await loadPools();
  res.json({ pool: pools.find((row) => row.guildId === guildId) ?? null });
});
