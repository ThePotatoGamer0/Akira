import fs from "node:fs";
import { Router } from "express";
import { parseAliases } from "@akira/core/game/aliases.js";
import { seriesPosterUrl } from "@akira/core/game/catalog.js";
import { editionOrder } from "@akira/core/game/editions.js";
import { variantArtPath } from "@akira/core/utils/paths.js";
import { prisma } from "../db/client.js";
import { authMiddleware } from "../middleware/auth.js";
import { adminOnly } from "../middleware/adminOnly.js";
import { runGenerateDetached } from "../utils/run-generate.js";
import { adminCardsRouter } from "./admin-cards.js";
import { adminPlayersRouter } from "./admin-players.js";
import { adminPoolsRouter } from "./admin-pools.js";
import { recentAdminActions, logAdminAction } from "../admin-audit.js";
import { botStatus, databaseInfo, serverVersion } from "../admin-system.js";

export const adminRouter = Router();

adminRouter.use(authMiddleware, adminOnly);
adminRouter.use("/players", adminPlayersRouter);
adminRouter.use("/cards", adminCardsRouter);
adminRouter.use("/pools", adminPoolsRouter);

adminRouter.get("/system", async (_req, res) => {
  const [bot] = await Promise.all([botStatus()]);
  res.json({
    version: serverVersion(),
    database: databaseInfo(),
    bot,
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

adminRouter.get("/audit", (req, res) => {
  const raw = Number(req.query["limit"]);
  const limit = Number.isInteger(raw) && raw > 0 ? Math.min(raw, 100) : 50;
  res.json({ actions: recentAdminActions(limit) });
});

adminRouter.get("/characters", async (_req, res) => {
  const [characters, allSeries] = await Promise.all([
    prisma.character.findMany({
      include: { series: true, variants: true },
      orderBy: [{ series: { slug: "asc" } }, { slug: "asc" }],
    }),
    prisma.series.findMany({
      include: { characters: { include: { variants: true } } },
      orderBy: [{ name: "asc" }],
    }),
  ]);
  res.json({
    series: allSeries.map((series) => ({
      id: series.id,
      name: series.name,
      slug: series.slug,
      characterCount: series.characters.length,
      coverUrl: seriesPosterUrl(series.slug, series.characters),
    })),
    characters: characters.map((c) => {
      const edition = editionOrder(c.variants)[0];
      const hasArt = edition ? fs.existsSync(variantArtPath(c.series.slug, c.slug, edition.image)) : false;
      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        role: c.role,
        aliases: parseAliases(c.aliases),
        variantCount: c.variants.length,
        series: { id: c.series.id, name: c.series.name, slug: c.series.slug },
        portraitUrl:
          edition && hasArt
            ? `/api/static/portraits/${encodeURIComponent(c.series.slug)}/${encodeURIComponent(c.slug)}/${encodeURIComponent(edition.image)}`
            : null,
      };
    }),
  });
});

adminRouter.post("/characters", async (req, res) => {
  const seriesSlug =
    typeof req.body?.seriesSlug === "string" ? req.body.seriesSlug.trim().toLowerCase() : "";
  const seriesName =
    typeof req.body?.seriesName === "string" ? req.body.seriesName.trim() : "";
  const characterName =
    typeof req.body?.characterName === "string" ? req.body.characterName.trim() : "";
  const characterSlug =
    typeof req.body?.characterSlug === "string"
      ? req.body.characterSlug.trim().toLowerCase()
      : "";

  if (!seriesSlug || !characterName || !characterSlug) {
    res.status(400).json({ error: "Akira needs seriesSlug, characterName, and characterSlug." });
    return;
  }

  const sName = seriesName || seriesSlug.replace(/-/g, " ");
  const series = await prisma.series.upsert({
    where: { slug: seriesSlug },
    create: { name: sName, slug: seriesSlug },
    update: seriesName ? { name: seriesName } : {},
  });

  const ch = await prisma.character.create({
    data: {
      name: characterName,
      slug: characterSlug,
      seriesId: series.id,
    },
    include: { series: true },
  });
  logAdminAction("character.add", `${series.slug}/${ch.slug}`, ch.name);
  res.status(201).json({
    id: ch.id,
    name: ch.name,
    slug: ch.slug,
    series: { id: ch.series.id, name: ch.series.name, slug: ch.series.slug },
  });
});

adminRouter.delete("/characters/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await prisma.character.findUnique({
      where: { id },
      select: { id: true, name: true, slug: true, series: { select: { slug: true } } },
    });
    await prisma.character.delete({ where: { id } });
    if (existing) logAdminAction("character.remove", `${existing.series.slug}/${existing.slug}`, existing.name);
  } catch {
    res.status(404).json({ error: "Character not found." });
    return;
  }
  res.json({ ok: true });
});

adminRouter.post("/init", (_req, res) => {
  logAdminAction("assets.regenerate", "all", "queued");
  runGenerateDetached();
  res.status(202).json({
    status: "started",
    message: "Akira queued a full asset regeneration - this can take a while.",
  });
});
