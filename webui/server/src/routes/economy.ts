import { Router } from "express";
import { GameError } from "@akira/core/game/errors.js";
import { claimDaily, readTimers } from "@akira/core/game/economy.js";
import { claimMilestone, economySnapshot, giveToPool, prestigeCycle, buyShopBuff } from "@akira/core/game/live-buffs.js";
import { authMiddleware } from "../middleware/auth.js";

export const economyRouter = Router();

function configuredGuildId(): string {
  return process.env["DISCORD_GUILD_ID"] ?? process.env["AKIRA_GUILD_ID"] ?? "";
}

function fail(res: { status: (code: number) => { json: (body: unknown) => void } }, err: unknown) {
  if (err instanceof GameError) {
    res.status(400).json({ error: err.message });
    return;
  }
  throw err;
}

economyRouter.get("/bits", authMiddleware, async (req, res) => {
  res.json({ bits: req.user!.bits });
});

/**
 * Cooldowns for the clock in the header. Read live; nothing is logged.
 *
 * `serverNow` is stamped after the read, so the whole payload is one moment: a
 * stamp taken before the database call makes every deadline look a few
 * milliseconds further away than it is, and a finished timer then arrives as
 * "ends in 3ms" instead of "ready". `ready` says it outright, so the clock never
 * has to infer a lane from a timestamp that is a hair on the wrong side of now.
 */
economyRouter.get("/cooldowns", authMiddleware, async (req, res) => {
  const timers = await readTimers(req.user!.discordId);
  const at = Date.now();
  res.json({
    serverNow: at,
    drop: at + timers.dropMs,
    grab: at + timers.grabMs,
    daily: at + timers.dailyMs,
    ready: {
      drop: timers.dropMs <= 0,
      grab: timers.grabMs <= 0,
      daily: timers.dailyMs <= 0,
    },
  });
});

economyRouter.post("/daily", authMiddleware, async (req, res) => {
  try {
    const name = req.user!.discordUsername ?? req.user!.discordId;
    const claimed = await claimDaily(req.user!.discordId, name);
    res.json({ ok: true, ...claimed });
  } catch (err) {
    fail(res, err);
  }
});

economyRouter.get("/status", authMiddleware, async (req, res) => {
  const guildId = configuredGuildId();
  try {
    const view = await economySnapshot(req.user!.id, guildId || null);
    res.json(view);
  } catch (err) {
    fail(res, err);
  }
});

economyRouter.get("/shop", authMiddleware, async (req, res) => {
  const guildId = configuredGuildId();
  const view = await economySnapshot(req.user!.id, guildId || null);
  res.json({ items: view.shopItems, bits: view.bits, featuredName: view.featuredName });
});

economyRouter.post("/shop/buy", authMiddleware, async (req, res) => {
  const itemId = typeof req.body?.itemId === "string" ? req.body.itemId : "";
  try {
    const name = req.user!.discordUsername ?? req.user!.discordId;
    const bought = await buyShopBuff(req.user!.discordId, name, itemId);
    res.json({ ok: true, itemId, name: bought.name, bits: bought.bits, seriesName: bought.seriesName });
  } catch (err) {
    fail(res, err);
  }
});

economyRouter.get("/pool", authMiddleware, async (req, res) => {
  const guildId = configuredGuildId();
  if (!guildId) {
    res.status(503).json({ error: "Server pool isn't configured yet (missing DISCORD_GUILD_ID)." });
    return;
  }
  const view = await economySnapshot(req.user!.id, guildId);
  res.json(view.pool);
});

economyRouter.post("/pool/contribute", authMiddleware, async (req, res) => {
  const guildId = configuredGuildId();
  if (!guildId) {
    res.status(503).json({ error: "Server pool isn't configured yet." });
    return;
  }
  const bits = Number(req.body?.bits);
  try {
    const name = req.user!.discordUsername ?? req.user!.discordId;
    const given = await giveToPool(req.user!.discordId, name, guildId, bits);
    res.json({ ok: true, poolTotal: given.poolTotal, progress: given.progress, balance: given.balance });
  } catch (err) {
    fail(res, err);
  }
});

economyRouter.post("/milestone/claim", authMiddleware, async (req, res) => {
  try {
    const name = req.user!.discordUsername ?? req.user!.discordId;
    const claimed = await claimMilestone(req.user!.discordId, name);
    res.json({ ok: true, ...claimed });
  } catch (err) {
    fail(res, err);
  }
});

economyRouter.post("/prestige", authMiddleware, async (req, res) => {
  try {
    const name = req.user!.discordUsername ?? req.user!.discordId;
    const result = await prestigeCycle(req.user!.discordId, name);
    res.json({ ok: true, ...result });
  } catch (err) {
    fail(res, err);
  }
});
