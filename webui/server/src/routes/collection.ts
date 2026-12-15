import { Router } from "express";
import type { Prisma } from "@akira/core/generated/prisma/client.js";
import { burnOwnedCards, quoteOwnedBurn } from "@akira/core/game/economy.js";
import { displayFrameId, frameIdsOnDisk, frameLabel, personalDefaultFrame, serverDefaultFrame, setCardFrame, setOwnedFrames, setPersonalDefaultFrame, storedFrameChoice } from "@akira/core/game/frames.js";
import { GameError } from "@akira/core/game/errors.js";
import { collectionPrefilter, rankCollection, type SearchableCard } from "@akira/core/game/collection-search.js";
import { displaySeriesName, seriesTitleStyle } from "@akira/core/game/series-meta.js";
import { applyTag, clearTag, createTag, deleteTag, listTags } from "@akira/core/game/tags.js";
import { prisma } from "../db/client.js";
import { userIsAdmin } from "../host.js";
import { authMiddleware } from "../middleware/auth.js";
import { akiraAddressName } from "../utils/akira-address-name.js";

/** What the bot calls a card whose entry was deleted from input/. */
const DELETED_EDITION = "Deleted edition";

const CARD_INCLUDE = {
  variant: {
    include: {
      character: { include: { series: true } },
    },
  },
} as const;

type LoadedCard = Prisma.CardGetPayload<{ include: typeof CARD_INCLUDE }>;

function presentCollectionCard(
  card: LoadedCard,
  serverFrame: number,
  personalFrame: number | null,
  tagEmoji: Map<string, string>,
  titleStyle: ReturnType<typeof seriesTitleStyle>,
) {
  const { variant } = card;
  const ch = variant?.character;
  const artKey = variant?.id ?? card.assetKey ?? "";
  const frameId = displayFrameId(card.frameId, serverFrame, personalFrame);
  const base = assetBase(artKey, frameId, card.printNumber, card.dye);
  return {
    id: card.id,
    printNumber: card.printNumber,
    quality: card.quality,
    frameChoice: storedFrameChoice(card.frameId),
    frameId,
    tag: card.tag,
    tagEmoji: card.tag ? tagEmoji.get(card.tag) ?? "◾" : "◾",
    alias: card.alias,
    dye: card.dye,
    obtainedAt: card.obtainedAt,
    variant: { id: artKey, name: variant?.name ?? DELETED_EDITION },
    character: { id: ch?.id ?? "", name: ch?.name ?? card.assetKey ?? DELETED_EDITION, slug: ch?.slug ?? "" },
    series: ch
      ? {
          id: ch.series.id,
          name: displaySeriesName(ch.series.slug, ch.series.name, titleStyle),
          slug: ch.series.slug,
        }
      : { id: "", name: DELETED_EDITION, slug: "" },
    assets: {
      normal: `${base}/normal.png`,
      shiny: `${base}/shiny.apng`,
      burn: `${base}/burn.apng`,
    },
  };
}

export const collectionRouter = Router();

collectionRouter.use(authMiddleware);

function ownerOrAdmin(viewerId: string, viewerIsAdmin: boolean, userId: string): boolean {
  return viewerId === userId || viewerIsAdmin;
}

function gameMessage(err: unknown): string {
  const message = err instanceof GameError ? err.message : "Akira tripped over something. Mind trying again in a moment?";
  return message.replaceAll("**", "");
}

function dyeKey(dye: string | null): string {
  return dye && /^[a-zA-Z0-9_-]+$/.test(dye) ? dye : "none";
}

function assetBase(variantId: string, frameId: number, printNumber: number, dye: string | null): string {
  return `/api/static/cards/${variantId}/${frameId}/p${printNumber}/${dyeKey(dye)}`;
}

function guildForBuffs(): string | null {
  const id = process.env["DISCORD_GUILD_ID"] ?? process.env["AKIRA_GUILD_ID"] ?? "";
  return id || null;
}

function cardIdList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.some((id) => typeof id !== "string")) return null;
  return value;
}

function queryParam(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

function queryCount(value: unknown, fallback: number, max: number, min = 0): number {
  const raw = queryParam(value);
  if (!/^\d+$/.test(raw)) return fallback;
  return Math.min(max, Math.max(min, Number(raw)));
}

const COLLECTION_ORDERS = ["auto", "character", "series", "quality", "tag", "recent"] as const;
type CollectionOrder = (typeof COLLECTION_ORDERS)[number];

/** Mint first, then down through damaged. SQLite would otherwise sort the enum names alphabetically. */
const QUALITY_RANK: Record<string, number> = {
  LEGENDARY: 0,
  EPIC: 1,
  RARE: 2,
  UNCOMMON: 3,
  COMMON: 4,
};

function collectionOrder(value: string): CollectionOrder {
  return (COLLECTION_ORDERS as readonly string[]).includes(value) ? (value as CollectionOrder) : "auto";
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

type SortRow = {
  id: string;
  tag: string | null;
  quality: string;
  printNumber: number;
  character: string;
  series: string;
  obtainedAt: Date;
};

const RANKED_SELECT = {
  id: true,
  tag: true,
  alias: true,
  quality: true,
  dye: true,
  printNumber: true,
  obtainedAt: true,
  assetKey: true,
  variant: {
    select: {
      name: true,
      character: {
        select: { name: true, slug: true, aliases: true, series: { select: { name: true, slug: true } } },
      },
    },
  },
} as const;

/** The card as the search sees it, with every field a player might type. */
type RankedCard = Prisma.CardGetPayload<{ select: typeof RANKED_SELECT }>;

function toSearchableCard(card: RankedCard): SearchableCard {
  if (card.variant) return { ...card, variant: card.variant };
  return {
    ...card,
    variant: {
      name: DELETED_EDITION,
      character: {
        name: card.assetKey ?? DELETED_EDITION,
        slug: "",
        aliases: null,
        series: { name: DELETED_EDITION, slug: "" },
      },
    },
  };
}

function toSortRow(card: RankedCard, titleStyle: ReturnType<typeof seriesTitleStyle>): SortRow {
  const character = card.variant?.character;
  return {
    id: card.id,
    tag: card.tag,
    quality: card.quality,
    printNumber: card.printNumber,
    character: character?.name ?? card.assetKey ?? DELETED_EDITION,
    series: character ? displaySeriesName(character.series.slug, character.series.name, titleStyle) : DELETED_EDITION,
    obtainedAt: card.obtainedAt,
  };
}

function compareCards(order: CollectionOrder, a: SortRow, b: SortRow): number {
  if (order === "series") {
    const series = compareText(a.series, b.series);
    if (series !== 0) return series;
  } else if (order === "quality") {
    const quality = (QUALITY_RANK[a.quality] ?? 9) - (QUALITY_RANK[b.quality] ?? 9);
    if (quality !== 0) return quality;
  } else if (order === "tag") {
    const aUntagged = !a.tag;
    const bUntagged = !b.tag;
    if (aUntagged !== bUntagged) return aUntagged ? 1 : -1;
    if (a.tag && b.tag) {
      const tag = compareText(a.tag, b.tag);
      if (tag !== 0) return tag;
    }
  } else if (order === "recent") {
    const recent = b.obtainedAt.getTime() - a.obtainedAt.getTime();
    if (recent !== 0) return recent;
  }
  const name = compareText(a.character, b.character);
  if (name !== 0) return name;
  if (a.printNumber !== b.printNumber) return a.printNumber - b.printNumber;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

collectionRouter.get("/:userId/studio", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (!ownerOrAdmin(viewer.id, userIsAdmin(viewer), userId)) {
    res.status(403).json({ error: "Akira can only show that collection to its owner (or an admin)." });
    return;
  }
  const owner = await prisma.user.findUnique({ where: { id: userId }, select: { discordId: true } });
  if (!owner) {
    res.status(404).json({ error: "Akira couldn't find that player." });
    return;
  }
  const [serverFrame, personalFrame, tags] = await Promise.all([
    serverDefaultFrame(process.env["DISCORD_GUILD_ID"] ?? null),
    personalDefaultFrame(owner.discordId),
    listTags(owner.discordId),
  ]);
  res.json({
    serverFrame,
    personalFrame,
    frames: frameIdsOnDisk().map((id) => ({ id, name: frameLabel(id) })),
    tags: tags.tags,
  });
});

collectionRouter.post("/:userId/tags", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only lets you manage your own tags." });
    return;
  }
  const body = req.body as { name?: unknown; emoji?: unknown };
  if (typeof body.name !== "string" || typeof body.emoji !== "string") {
    res.status(400).json({ error: "Akira needs a tag name and an emoji." });
    return;
  }
  try {
    const tag = await createTag(viewer.discordId, viewer.discordUsername ?? viewer.discordId, body.name, body.emoji);
    res.json({ name: tag.name, emoji: tag.emoji });
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.delete("/:userId/tags/:name", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only lets you manage your own tags." });
    return;
  }
  try {
    const tag = await deleteTag(viewer.discordId, viewer.discordUsername ?? viewer.discordId, req.params["name"] ?? "");
    res.json({ name: tag.name, emoji: tag.emoji });
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.post("/:userId/burn-quote", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only burns cards you own." });
    return;
  }
  const cardIds = cardIdList((req.body as { cardIds?: unknown }).cardIds);
  if (!cardIds) {
    res.status(400).json({ error: "Akira needs a card code for that." });
    return;
  }
  try {
    const quote = await quoteOwnedBurn(viewer.discordId, viewer.discordUsername ?? viewer.discordId, cardIds, guildForBuffs());
    res.json(quote);
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.post("/:userId/burn", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only burns cards you own." });
    return;
  }
  const cardIds = cardIdList((req.body as { cardIds?: unknown }).cardIds);
  if (!cardIds) {
    res.status(400).json({ error: "Akira needs a card code for that." });
    return;
  }
  try {
    const result = await burnOwnedCards(viewer.discordId, viewer.discordUsername ?? viewer.discordId, cardIds, guildForBuffs());
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.post("/:userId/default-frame", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only changes your own frame." });
    return;
  }
  const body = req.body as { frameId?: unknown };
  if (body.frameId !== null && (typeof body.frameId !== "number" || !Number.isInteger(body.frameId) || body.frameId < 0)) {
    res.status(400).json({ error: "Akira needs a frame id for that." });
    return;
  }
  try {
    await setPersonalDefaultFrame(viewer.discordId, viewer.discordUsername ?? viewer.discordId, body.frameId);
    const personalFrame = await personalDefaultFrame(viewer.discordId);
    res.json({ personalFrame });
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.post("/:userId/frame-cards", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only changes cards you own." });
    return;
  }
  const body = req.body as { frameId?: unknown; cardIds?: unknown };
  const cardIds = cardIdList(body.cardIds);
  if (!cardIds || (body.frameId !== null && (typeof body.frameId !== "number" || !Number.isInteger(body.frameId) || body.frameId < 0))) {
    res.status(400).json({ error: "Akira needs a frame and a card code for that." });
    return;
  }
  try {
    const ids = await setOwnedFrames(viewer.discordId, cardIds, body.frameId);
    const [serverFrame, personalFrame] = await Promise.all([
      serverDefaultFrame(process.env["DISCORD_GUILD_ID"] ?? null),
      personalDefaultFrame(viewer.discordId),
    ]);
    res.json({
      frameChoice: storedFrameChoice(body.frameId),
      frameId: displayFrameId(body.frameId, serverFrame, personalFrame),
      cardIds: ids,
    });
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.post("/:userId/tag-cards", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only changes cards you own." });
    return;
  }
  const body = req.body as { tag?: unknown; cardIds?: unknown };
  const cardIds = cardIdList(body.cardIds);
  if (!cardIds || (body.tag !== null && typeof body.tag !== "string")) {
    res.status(400).json({ error: "Akira needs a tag name and a card code for that." });
    return;
  }
  try {
    const username = viewer.discordUsername ?? viewer.discordId;
    if (body.tag === null) await clearTag(viewer.discordId, username, cardIds);
    else await applyTag(viewer.discordId, username, body.tag, cardIds);
    const tags = await prisma.tag.findMany({ where: { userId: viewer.id } });
    const emoji = body.tag === null ? "◾" : tags.find((tag) => tag.name === body.tag)?.emoji ?? "◾";
    res.json({ tag: body.tag, tagEmoji: emoji, cardIds: cardIds.map((id) => id.trim().toLowerCase()) });
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.patch("/:userId/cards/:cardId", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const cardId = (req.params["cardId"] ?? "").toLowerCase();
  const viewer = req.user!;
  if (viewer.id !== userId) {
    res.status(403).json({ error: "Akira only changes cards you own." });
    return;
  }
  const body = req.body as { frameId?: unknown; tag?: unknown };
  const hasFrame = Object.hasOwn(body, "frameId");
  const hasTag = Object.hasOwn(body, "tag");
  if (hasFrame && body.frameId !== null && (typeof body.frameId !== "number" || !Number.isInteger(body.frameId) || body.frameId < 0)) {
    res.status(400).json({ error: "Akira needs a frame id for that." });
    return;
  }
  if (hasTag && body.tag !== null && typeof body.tag !== "string") {
    res.status(400).json({ error: "Akira needs a tag name for that." });
    return;
  }
  try {
    const username = viewer.discordUsername ?? viewer.discordId;
    if (hasFrame) {
      const nextFrame = body.frameId;
      if (nextFrame !== null && typeof nextFrame !== "number") {
        res.status(400).json({ error: "Akira needs a frame id for that." });
        return;
      }
      await setCardFrame(viewer.discordId, cardId, nextFrame);
    }
    if (hasTag) {
      const nextTag = body.tag;
      if (nextTag === null) await clearTag(viewer.discordId, username, [cardId]);
      else if (typeof nextTag === "string") await applyTag(viewer.discordId, username, nextTag, [cardId]);
      else {
        res.status(400).json({ error: "Akira needs a tag name for that." });
        return;
      }
    }
    const card = await prisma.card.findUnique({
      where: { id: cardId },
      include: { variant: true },
    });
    if (!card || card.ownerId !== viewer.id) {
      res.status(404).json({ error: "Akira couldn't find that card." });
      return;
    }
    const [serverFrame, personalFrame] = await Promise.all([
      serverDefaultFrame(process.env["DISCORD_GUILD_ID"] ?? null),
      personalDefaultFrame(viewer.discordId),
    ]);
    const frameId = displayFrameId(card.frameId, serverFrame, personalFrame);
    const tags = await prisma.tag.findMany({ where: { userId: viewer.id } });
    const emoji = card.tag ? tags.find((tag) => tag.name === card.tag)?.emoji ?? "◾" : "◾";
    const base = assetBase(card.variantId ?? card.assetKey ?? "", frameId, card.printNumber, card.dye);
    res.json({
      frameChoice: storedFrameChoice(card.frameId),
      frameId,
      tag: card.tag,
      tagEmoji: emoji,
      assets: {
        normal: `${base}/normal.png`,
        shiny: `${base}/shiny.apng`,
        burn: `${base}/burn.apng`,
      },
    });
  } catch (err) {
    res.status(400).json({ error: gameMessage(err) });
  }
});

collectionRouter.get("/players", async (_req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, preferredName: true, discordUsername: true },
  });
  const players = users
    .map((user) => ({ id: user.id, name: akiraAddressName(user) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  res.json({ players });
});

export type MentionPlayer = { id: string; name: string };

/** Who the composer can turn into a `<@id>`: the site name, which is the Discord username when none is set. */
collectionRouter.get("/mentions", async (_req, res) => {
  const users = await prisma.user.findMany({
    select: { discordId: true, preferredName: true, discordUsername: true },
  });
  const players = users
    .filter((user) => /^\d{17,20}$/.test(user.discordId))
    .map((user) => ({ id: user.discordId, name: akiraAddressName(user) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  res.json({ players });
});

collectionRouter.get("/:userId/cards/:cardId", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const cardId = (req.params["cardId"] ?? "").toLowerCase();
  const owner = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, discordId: true },
  });
  if (!owner) {
    res.status(404).json({ error: "Akira couldn't find that player." });
    return;
  }
  const card = await prisma.card.findUnique({
    where: { id: cardId },
    include: CARD_INCLUDE,
  });
  if (!card || card.ownerId !== userId) {
    res.status(404).json({ error: "Akira couldn't find that card." });
    return;
  }
  const titleStyle = seriesTitleStyle(req.user!.seriesTitle);
  const [serverFrame, personalFrame, tags] = await Promise.all([
    serverDefaultFrame(process.env["DISCORD_GUILD_ID"] ?? null),
    personalDefaultFrame(owner.discordId),
    prisma.tag.findMany({ where: { userId } }),
  ]);
  const tagEmoji = new Map(tags.map((tag) => [tag.name, tag.emoji]));
  res.json(presentCollectionCard(card, serverFrame, personalFrame, tagEmoji, titleStyle));
});

collectionRouter.get("/:userId", async (req, res) => {
  const userId = req.params["userId"] ?? "";
  const owner = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, discordId: true },
  });
  if (!owner) {
    res.status(404).json({ error: "Akira couldn't find that player." });
    return;
  }

  const limit = queryCount(req.query["limit"], 16, 32, 1);
  const offset = queryCount(req.query["offset"], 0, 100_000);
  const q = queryParam(req.query["q"]).trim().slice(0, 80);
  const order = collectionOrder(queryParam(req.query["order"]));
  const prefilter = collectionPrefilter(q);
  // "want=1" keeps the cards the viewer is watching, which is the single-binder
  // wishlist finder. "wantUser" names any player, which compare mode uses so each
  // board reads the player on the other side. "owner" stays as the old fallback.
  const want = queryParam(req.query["want"]);
  const wantUser = queryParam(req.query["wantUser"]).trim();
  const ownerWanted = want === "owner";
  if (want && want !== "1" && !ownerWanted) {
    res.status(400).json({ error: "want must be 1 or owner." });
    return;
  }
  const wantBy = wantUser || (ownerWanted ? owner.id : want === "1" ? req.user!.id : null);
  const wantedCharacters = wantBy
    ? new Set((await prisma.wishlist.findMany({ where: { userId: wantBy }, select: { characterId: true } })).map((row) => row.characterId))
    : null;
  const wantWhere: Prisma.CardWhereInput = wantBy
    ? { variant: { characterId: { in: [...(wantedCharacters ?? [])] } } }
    : {};
  const where: Prisma.CardWhereInput = { ownerId: userId, ...wantWhere, ...prefilter };
  const titleStyle = seriesTitleStyle(req.user!.seriesTitle);

  const [owned, total, ranked, serverFrame, personalFrame, tags] = await Promise.all([
    prisma.card.count({ where: { ownerId: userId } }),
    prisma.card.count({ where }),
    prisma.card.findMany({ where, select: RANKED_SELECT }),
    serverDefaultFrame(process.env["DISCORD_GUILD_ID"] ?? null),
    personalDefaultFrame(owner.discordId),
    prisma.tag.findMany({ where: { userId } }),
  ]);
  // SQL narrows what it can see. The rest of the collection is offered to the
  // ranker too, so an alias or a misspelling still finds the card.
  const rankedIds = new Set(ranked.map((card) => card.id));
  const extra = q && ranked.length < owned
    ? await prisma.card.findMany({
        where: { ownerId: userId, id: { notIn: [...rankedIds] }, ...wantWhere },
        select: RANKED_SELECT,
      })
    : [];
  const byId = new Map([...ranked, ...extra].map((card) => [card.id, card]));
  // Auto hands a search to the ranker and leaves no search in the chosen order.
  // Any other order only narrows to the matches, so the order the player picked still holds.
  const matches = q
    ? rankCollection(q, ranked.map(toSearchableCard), extra.map(toSearchableCard))
    : ranked.map((card) => card.id);
  const rows = matches.flatMap((id) => {
    const card = byId.get(id);
    return card ? [toSortRow(card, titleStyle)] : [];
  });
  const pageIds = (order === "auto" ? rows : rows.sort((a, b) => compareCards(order, a, b)))
    .slice(offset, offset + limit)
    .map((card) => card.id);
  const found = pageIds.length === 0
    ? []
    : await prisma.card.findMany({ where: { id: { in: pageIds } }, include: CARD_INCLUDE });
  const cardsById = new Map(found.map((card) => [card.id, card]));
  const cards = pageIds.flatMap((id) => {
    const card = cardsById.get(id);
    return card ? [card] : [];
  });
  const tagEmoji = new Map(tags.map((tag) => [tag.name, tag.emoji]));

  res.json({
    total: q ? rows.length : total,
    owned,
    limit,
    offset,
    cards: cards.map((card) => {
      const presented = presentCollectionCard(card, serverFrame, personalFrame, tagEmoji, titleStyle);
      const wished = wantedCharacters !== null && wantedCharacters.has(presented.character.id);
      return { ...presented, wished };
    }),
  });
});