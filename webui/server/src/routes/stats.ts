import { Router } from "express";
import type { CardQuality } from "@akira/core/generated/prisma/client.js";
import { GameError } from "@akira/core/game/errors.js";
import { seriesTitleStyle } from "@akira/core/game/series-meta.js";
import { bitsStats, cardCountStats, completionStats, setSeriesTracked } from "@akira/core/game/stats.js";
import { authMiddleware } from "../middleware/auth.js";
import { createTtlCache } from "../utils/ttl-cache.js";

/** Dashboard numbers are cached briefly so an open page does not rescan the card table. */
const statsCache = createTtlCache<unknown>(120_000);

const QUALITIES = new Set<CardQuality>(["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"]);

export const statsRouter = Router();

statsRouter.use(authMiddleware);

function gameMessage(err: unknown): string {
  return err instanceof GameError ? err.message : "Akira tripped over something. Mind trying again in a moment?";
}

function queryParam(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

/** Card counts. Add a sibling route here when a new stat card needs data. */
statsRouter.get("/cards", async (req, res) => {
  const raw = queryParam(req.query["quality"]);
  if (raw && !QUALITIES.has(raw as CardQuality)) {
    res.status(400).json({ error: "Akira doesn't know that quality." });
    return;
  }
  const key = `cards:${raw || "all"}`;
  let rows = statsCache.get(key);
  if (!rows) {
    rows = raw ? await cardCountStats(raw as CardQuality) : await cardCountStats();
    statsCache.set(key, rows);
  }
  res.json({ quality: raw || "all", rows });
});

statsRouter.get("/bits", async (_req, res) => {
  let rows = statsCache.get("bits");
  if (!rows) {
    rows = await bitsStats();
    statsCache.set("bits", rows);
  }
  res.json({ rows });
});

statsRouter.get("/completion", async (req, res) => {
  const requested = queryParam(req.query["userId"]);
  const userId = requested || req.user!.id;
  const style = seriesTitleStyle(req.user!.seriesTitle);
  const key = `completion:${userId}:${style}`;
  try {
    let data = statsCache.get(key);
    if (!data) {
      data = await completionStats(userId, style);
      statsCache.set(key, data);
    }
    res.json(data);
  } catch (err) {
    const status = err instanceof GameError && err.code === "missing" ? 404 : 400;
    res.status(status).json({ error: gameMessage(err) });
  }
});

statsRouter.post("/tracked", async (req, res) => {
  const viewer = req.user!;
  const body = req.body as { seriesId?: unknown; tracked?: unknown };
  if (typeof body.seriesId !== "string" || typeof body.tracked !== "boolean") {
    res.status(400).json({ error: "Akira needs a series and whether to track it." });
    return;
  }
  try {
    await setSeriesTracked(viewer.id, body.seriesId, body.tracked);
    const style = seriesTitleStyle(viewer.seriesTitle);
    statsCache.deletePrefix(`completion:${viewer.id}:`);
    const data = await completionStats(viewer.id, style);
    statsCache.set(`completion:${viewer.id}:${style}`, data);
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});
