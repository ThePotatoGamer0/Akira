import { Router, type Request } from "express";
import { prisma } from "../db/client.js";
import { authMiddleware } from "../middleware/auth.js";
import {
  audienceMatches,
  noticeView,
  type NoticeAudienceContext,
} from "../utils/notices.js";

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIONS = new Set(["seen", "snooze", "dismiss", "complete"]);

export const noticesRouter = Router();

noticesRouter.use(authMiddleware);

async function contextFor(req: Request): Promise<NoticeAudienceContext> {
  const passkeys = await prisma.webAuthnCredential.count({ where: { userId: req.user!.id } });
  return {
    authMethod: req.session.authMethod,
    hasPassword: Boolean(req.user!.passwordHash),
    hasPasskey: passkeys > 0,
    supportsPasskey: req.query["supportsPasskey"] === "1",
    createdAt: req.user!.createdAt,
  };
}

noticesRouter.get("/", async (req, res) => {
  const now = new Date();
  const context = await contextFor(req);
  const notices = await prisma.notice.findMany({
    where: {
      enabled: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    take: 20,
  });
  if (notices.length === 0) {
    res.json({ notices: [] });
    return;
  }
  const states = await prisma.noticeState.findMany({
    where: { userId: req.user!.id, noticeId: { in: notices.map((notice) => notice.id) } },
  });
  const stateFor = new Map(states.map((state) => [`${state.noticeId}:${state.version}`, state]));
  const eligible = notices
    .filter((notice) => audienceMatches(notice.audience, context))
    .filter((notice) => {
      const state = stateFor.get(`${notice.id}:${notice.version}`);
      if (!state) return true;
      if (state.dismissedAt || state.completedAt) return false;
      return !state.snoozeUntil || state.snoozeUntil.getTime() <= now.getTime();
    })
    .slice(0, 5)
    .map((notice) => noticeView(notice, context));
  res.json({ notices: eligible });
});

noticesRouter.get("/history", async (req, res) => {
  const now = new Date();
  const context = await contextFor(req);
  const notices = await prisma.notice.findMany({
    where: { OR: [{ publishedAt: null }, { publishedAt: { lte: now } }] },
    orderBy: [{ publishedAt: "desc" }, { priority: "desc" }, { createdAt: "desc" }],
  });
  res.json({
    notices: notices.map((notice) => ({
      ...noticeView(notice, context),
      publishedAt: (notice.publishedAt ?? notice.createdAt).toISOString(),
    })),
  });
});

noticesRouter.post("/:id/state", async (req, res) => {
  const id = typeof req.params["id"] === "string" ? req.params["id"] : "";
  const version = Number(req.body?.version);
  const action = typeof req.body?.action === "string" ? req.body.action : "";
  if (!id || !Number.isInteger(version) || !ACTIONS.has(action)) {
    res.status(400).json({ error: "Akira needs a notice and a valid action." });
    return;
  }
  const notice = await prisma.notice.findUnique({ where: { id }, select: { id: true, version: true } });
  if (!notice) {
    res.status(404).json({ error: "Akira couldn't find that notice." });
    return;
  }
  if (notice.version !== version) {
    res.status(409).json({ error: "That notice has changed. Reload and try again." });
    return;
  }
  const userId = req.user!.id;
  const key = { userId_noticeId_version: { userId, noticeId: id, version } };
  const now = new Date();
  if (action === "seen") {
    const existing = await prisma.noticeState.findUnique({ where: key });
    await prisma.noticeState.upsert({
      where: key,
      create: {
        userId,
        noticeId: id,
        version,
        firstSeenAt: now,
        lastSeenAt: now,
        displayCount: 1,
      },
      update: {
        firstSeenAt: existing?.firstSeenAt ?? now,
        lastSeenAt: now,
        displayCount: { increment: 1 },
      },
    });
  } else if (action === "snooze") {
    await prisma.noticeState.upsert({
      where: key,
      create: {
        userId,
        noticeId: id,
        version,
        lastSeenAt: now,
        snoozeUntil: new Date(now.getTime() + SNOOZE_MS),
      },
      update: {
        lastSeenAt: now,
        snoozeUntil: new Date(now.getTime() + SNOOZE_MS),
      },
    });
  } else if (action === "dismiss") {
    await prisma.noticeState.upsert({
      where: key,
      create: { userId, noticeId: id, version, lastSeenAt: now, dismissedAt: now },
      update: { lastSeenAt: now, dismissedAt: now },
    });
  } else {
    await prisma.noticeState.upsert({
      where: key,
      create: { userId, noticeId: id, version, lastSeenAt: now, completedAt: now },
      update: { lastSeenAt: now, completedAt: now },
    });
  }
  res.json({ ok: true });
});
