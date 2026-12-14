import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { Router, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { prisma } from "../db/client.js";
import { authMiddleware, normalizeUsername } from "../middleware/auth.js";
import {
  exchangeActivityCode,
  profileForActivityToken,
  userForDiscordAccount,
} from "../utils/discord-activity.js";
import { createVerificationCode, consumeVerificationCode } from "../utils/verificationCodes.js";
import { sendVerificationDm } from "../utils/notify-bot.js";
import { checkRateLimit } from "../utils/rateLimit.js";
import { webauthnConfig } from "../utils/webauthn.js";
import { deviceLabel } from "../utils/device-label.js";
import { userIsAdmin, HOST_DISCORD_ID } from "../host.js";
import { seriesTitleStyle } from "@akira/core/game/series-meta.js";
import { discordAvatarUrl } from "@akira/core/utils/discord-avatar.js";
import { akiraAddressName, sanitizePreferredName } from "../utils/akira-address-name.js";

const COLLECTION_ORDERS = new Set(["auto", "character", "series", "quality", "tag", "recent"]);
const SERIES_TITLES = new Set(["romaji", "english"]);
const CHALLENGE_MS = 5 * 60 * 1000;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

type AuthenticationResponse = Parameters<typeof verifyAuthenticationResponse>[0]["response"];
type RegistrationResponse = Parameters<typeof verifyRegistrationResponse>[0]["response"];

export const authRouter = Router();

function serializeMe(u: {
  id: string;
  discordId: string;
  discordUsername: string | null;
  preferredName: string | null;
  collectionOrder: string;
  continuousScroll: boolean;
  seriesTitle: string;
  bits: number;
  prestigeLevel: number;
  milestoneCount: number;
  milestoneProgress: number;
  passiveBitsBonus: number;
  isAdmin: boolean;
  passwordHash: string | null;
  discordAvatar: string | null;
}) {
  return {
    id: u.id,
    discordId: u.discordId,
    discordUsername: u.discordUsername,
    preferredName: u.preferredName ? sanitizePreferredName(u.preferredName) : null,
    collectionOrder: COLLECTION_ORDERS.has(u.collectionOrder) ? u.collectionOrder : "auto",
    continuousScroll: u.continuousScroll === true,
    seriesTitle: seriesTitleStyle(u.seriesTitle),
    displayName: akiraAddressName(u),
    bits: u.bits,
    prestigeLevel: u.prestigeLevel,
    milestoneCount: u.milestoneCount,
    milestoneProgress: u.milestoneProgress,
    passiveBitsBonus: u.passiveBitsBonus,
    isAdmin: userIsAdmin(u),
    hasPassword: Boolean(u.passwordHash),
    avatarUrl: discordAvatarUrl(u.discordId, u.discordAvatar),
  };
}

function activityForbidden(res: Response): void {
  res.status(400).json({
    error: "That step is for the browser WebUI - you're already signed in with Discord here.",
  });
}

function normalizeAddress(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.replace(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i, "$1");
}

/** Prefer a real IPv4 client address, but keep the IPv6 one when that is all the proxy saw. */
function clientIp(req: Request): string {
  const forwarded = req.get("x-forwarded-for")?.split(",")[0];
  const candidates = [req.get("cf-connecting-ip"), forwarded, req.ip]
    .map(normalizeAddress)
    .filter(Boolean);
  const ipv4 = candidates.find((ip) => isIP(ip) === 4);
  if (ipv4) return ipv4;
  if (candidates[0]) return candidates[0];
  return normalizeAddress(req.socket.remoteAddress) || "unknown";
}

function rateLimited(res: Response): void {
  res.status(429).json({
    error: "Akira needs a minute. Try again shortly.",
    code: "rate_limited",
  });
}

function passkeyConfig(res: Response) {
  const config = webauthnConfig();
  if (!config) {
    res.status(503).json({
      error: "Passkeys aren't set up on this server yet.",
      code: "passkey_unavailable",
    });
    return null;
  }
  return config;
}

function requireTier2(req: Request, res: Response): boolean {
  if (!req.session.userId || (req.session.assurance ?? 0) < 2) {
    res.status(403).json({
      error: "Verify with Discord first.",
      code: "assurance_required",
    });
    return false;
  }
  return true;
}

function rememberChallenge(req: Request, challenge: string, type: "login" | "register"): void {
  req.session.webauthnChallenge = { challenge, type, expiresAt: Date.now() + CHALLENGE_MS };
}

function takeChallenge(req: Request, type: "login" | "register"): string | null {
  const stored = req.session.webauthnChallenge;
  delete req.session.webauthnChallenge;
  if (!stored || stored.type !== type || Date.now() > stored.expiresAt) return null;
  return stored.challenge;
}

function regenerate(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

async function establishSession(
  req: Request,
  user: { id: string },
  method: "password" | "passkey" | "discord_dm",
): Promise<void> {
  await regenerate(req);
  const now = Date.now();
  req.session.userId = user.id;
  req.session.authMethod = method;
  req.session.assurance = method === "password" ? 1 : 2;
  req.session.assuredAt = now;
  req.session.createdAt = now;
  req.session.sessionStartedAt = now;
  req.session.lastSeenAt = now;
  const userAgent = req.headers["user-agent"];
  if (typeof userAgent === "string") req.session.userAgent = userAgent.slice(0, 512);
  const ip = clientIp(req);
  if (ip !== "unknown") req.session.ip = ip;
}


function publicSessionId(sid: string): string {
  return createHash("sha256").update(sid).digest("hex").slice(0, 16);
}

function sessionData(sess: string): Record<string, unknown> {
  try {
    const data = JSON.parse(sess) as unknown;
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function dateFrom(value: unknown): Date | null {
  return typeof value === "number" && Number.isFinite(value) ? new Date(value) : null;
}

function transportsOf(value: string | null): string[] | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : undefined;
  } catch {
    return undefined;
  }
}

function passkeyView(row: {
  id: string;
  name: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  backedUp: boolean;
  transports: string | null;
}) {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    backedUp: row.backedUp,
    transports: transportsOf(row.transports) ?? [],
  };
}

authRouter.get("/lookup", async (req, res) => {
  if (!checkRateLimit(`lookup:${clientIp(req)}`, 20, MINUTE)) {
    rateLimited(res);
    return;
  }
  const username = typeof req.query.username === "string" ? req.query.username : "";
  const norm = normalizeUsername(username);
  if (!norm) {
    res.status(400).json({ error: "Akira needs a Discord username." });
    return;
  }
  const user = await prisma.user.findFirst({
    where: { discordUsername: norm },
    select: {
      id: true,
      discordId: true,
      discordUsername: true,
      preferredName: true,
      passwordHash: true,
      _count: { select: { passkeys: true } },
    },
  });
  if (!user) {
    res.json({ found: false });
    return;
  }
  res.json({
    found: true,
    username: user.discordUsername,
    displayName: akiraAddressName(user),
    hasPassword: Boolean(user.passwordHash),
    hasPasskey: user._count.passkeys > 0,
  });
});

authRouter.post("/init", async (req, res) => {
  if (req.header("x-discord-user-id")) {
    activityForbidden(res);
    return;
  }
  const username = typeof req.body?.username === "string" ? req.body.username : "";
  const norm = normalizeUsername(username);
  if (!norm) {
    res.status(400).json({ error: "Akira needs a Discord username to look you up." });
    return;
  }
  if (
    !checkRateLimit(`init:user:${norm}`, 5, HOUR) ||
    !checkRateLimit(`init:ip:${clientIp(req)}`, 10, HOUR)
  ) {
    rateLimited(res);
    return;
  }
  const user = await prisma.user.findFirst({ where: { discordUsername: norm } });
  if (!user) {
    res.status(404).json({
      error:
        "Akira couldn't find a player with that Discord username yet. Make sure you've chatted with the bot and that your web username is linked to your account.",
      code: "no_account",
    });
    return;
  }
  const issued = createVerificationCode(user.id, "login");
  try {
    await sendVerificationDm(user.discordId, issued.code, issued.expiresAt);
  } catch (e) {
    console.error(e);
    res.status(502).json({
      error: "Akira couldn't reach the bot to send your DM. Try again soon.",
      code: "dm_failed",
    });
    return;
  }
  res.json({ status: "pending", message: "Akira slid into your DMs with a code - check Discord." });
});

authRouter.post("/verify", async (req, res) => {
  if (req.header("x-discord-user-id")) {
    activityForbidden(res);
    return;
  }
  if (!checkRateLimit(`verify:${clientIp(req)}`, 10, MINUTE)) {
    rateLimited(res);
    return;
  }
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  if (!code) {
    res.status(400).json({ error: "Akira needs that one-time code." });
    return;
  }
  const userId = consumeVerificationCode(code, "login");
  if (!userId) {
    res.status(400).json({
      error: "That code is wrong or expired. Start again from the login screen.",
      code: "invalid_code",
    });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    res.status(400).json({ error: "Something got mixed up - try the flow again.", code: "invalid_code" });
    return;
  }
  await establishSession(req, user, "discord_dm");
  res.json({ ok: true });
});

authRouter.post("/login", async (req, res) => {
  if (req.header("x-discord-user-id")) {
    activityForbidden(res);
    return;
  }
  if (!checkRateLimit(`login:${clientIp(req)}`, 10, MINUTE)) {
    rateLimited(res);
    return;
  }
  const username = typeof req.body?.username === "string" ? req.body.username : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const norm = normalizeUsername(username);
  if (!norm || !password) {
    res.status(400).json({ error: "Akira needs both your Discord username and site password." });
    return;
  }
  const user = await prisma.user.findFirst({ where: { discordUsername: norm } });
  if (!user) {
    res.status(404).json({ error: "No player found for that username.", code: "no_account" });
    return;
  }
  if (!user.passwordHash) {
    res.status(409).json({
      error: "This account doesn't use a password. Use a Discord DM instead.",
      code: "password_not_set",
    });
    return;
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    res.status(401).json({ error: "That password doesn't match.", code: "invalid_password" });
    return;
  }
  await establishSession(req, user, "password");
  res.json({ ok: true });
});

authRouter.post("/password", async (req, res) => {
  if (req.header("x-discord-user-id")) {
    activityForbidden(res);
    return;
  }
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const oldPassword = typeof req.body?.oldPassword === "string" ? req.body.oldPassword : "";

  if (!req.session.userId) {
    res.status(401).json({ error: "Sign in first, then Akira can save a password.", code: "not_signed_in" });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({
      error: "Pick a password with at least 8 characters - Akira worries about short ones.",
    });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
  if (!user) {
    res.status(401).json({ error: "Sign in first, then Akira can save a password.", code: "not_signed_in" });
    return;
  }
  const oldOk = user.passwordHash ? await bcrypt.compare(oldPassword, user.passwordHash) : false;
  if (!oldOk && (req.session.assurance ?? 0) < 2) {
    if (!user.passwordHash) {
      res.status(403).json({
        error: "Verify with Discord first before setting your first password.",
        code: "assurance_required",
      });
      return;
    }
    res.status(oldPassword ? 401 : 403).json({
      error: oldPassword ? "Current password doesn't match." : "Enter your current password, or verify with Discord.",
      code: oldPassword ? "invalid_password" : "assurance_required",
    });
    return;
  }
  const hash = await bcrypt.hash(password, 10);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } });
  res.json({ ok: true });
});

authRouter.delete("/password", async (req, res) => {
  if (req.header("x-discord-user-id")) {
    activityForbidden(res);
    return;
  }
  if (!req.session.userId) {
    res.status(401).json({ error: "Sign in first.", code: "not_signed_in" });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
  if (!user) {
    res.status(401).json({ error: "Sign in first.", code: "not_signed_in" });
    return;
  }
  if (!user.passwordHash) {
    res.json({ ok: true });
    return;
  }
  const oldPassword = typeof req.body?.oldPassword === "string" ? req.body.oldPassword : "";
  const oldOk = oldPassword ? await bcrypt.compare(oldPassword, user.passwordHash) : false;
  if (!oldOk && (req.session.assurance ?? 0) < 2) {
    res.status(oldPassword ? 401 : 403).json({
      error: oldPassword ? "Current password doesn't match." : "Enter your current password, or verify with Discord.",
      code: oldPassword ? "invalid_password" : "assurance_required",
    });
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: null } });
  res.json({ ok: true, hasPassword: false });
});

authRouter.post("/passkey/login/options", async (req, res) => {
  if (!checkRateLimit(`passkey-options:${clientIp(req)}`, 20, MINUTE)) {
    rateLimited(res);
    return;
  }
  const config = passkeyConfig(res);
  if (!config) return;
  const options = await generateAuthenticationOptions({
    rpID: config.rpID,
    allowCredentials: [],
    userVerification: "required",
  });
  rememberChallenge(req, options.challenge, "login");
  if (!req.session.userId) req.session.cookie.maxAge = CHALLENGE_MS;
  res.json(options);
});

authRouter.post("/passkey/login/verify", async (req, res) => {
  if (!checkRateLimit(`passkey-verify:${clientIp(req)}`, 20, MINUTE)) {
    rateLimited(res);
    return;
  }
  const config = passkeyConfig(res);
  if (!config) return;
  const response = req.body?.response as AuthenticationResponse | undefined;
  if (!response || typeof response.id !== "string") {
    res.status(400).json({ error: "Passkey sign-in didn't work. Use your username below.", code: "passkey_failed" });
    return;
  }
  const expectedChallenge = takeChallenge(req, "login");
  if (!expectedChallenge) {
    res.status(400).json({ error: "Passkey sign-in didn't work. Use your username below.", code: "passkey_failed" });
    return;
  }
  try {
    const row = await prisma.webAuthnCredential.findUnique({
      where: { credentialId: response.id },
      include: { user: true },
    });
    if (!row) throw new Error("unknown passkey");
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: config.origins,
      expectedRPID: config.rpID,
      credential: {
        id: row.credentialId,
        publicKey: new Uint8Array(row.publicKey),
        counter: row.counter,
        ...(transportsOf(row.transports) ? { transports: transportsOf(row.transports) } : {}),
      },
      requireUserVerification: true,
    });
    if (!verification.verified) throw new Error("passkey not verified");
    await prisma.webAuthnCredential.update({
      where: { id: row.id },
      data: { counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() },
    });
    await establishSession(req, row.user, "passkey");
    res.json({ ok: true });
  } catch (e) {
    console.error("Passkey login failed.", e);
    res.status(401).json({
      error: "Passkey sign-in didn't work. Use your username below.",
      code: "passkey_failed",
    });
  }
});

authRouter.post("/passkey/register/options", authMiddleware, async (req, res) => {
  if (!checkRateLimit(`passkey-options:${clientIp(req)}`, 20, MINUTE)) {
    rateLimited(res);
    return;
  }
  if (!requireTier2(req, res)) return;
  const config = passkeyConfig(res);
  if (!config) return;
  const user = req.user!;
  const existing = await prisma.webAuthnCredential.findMany({ where: { userId: user.id } });
  const options = await generateRegistrationOptions({
    rpName: "Akira",
    rpID: config.rpID,
    userID: new TextEncoder().encode(user.id),
    userName: user.discordUsername ?? user.id,
    userDisplayName: akiraAddressName(user),
    attestationType: "none",
    excludeCredentials: existing.map((row) => ({
      id: row.credentialId,
      ...(transportsOf(row.transports) ? { transports: transportsOf(row.transports) } : {}),
    })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  rememberChallenge(req, options.challenge, "register");
  res.json(options);
});

authRouter.post("/passkey/register/verify", authMiddleware, async (req, res) => {
  if (!requireTier2(req, res)) return;
  const config = passkeyConfig(res);
  if (!config) return;
  const response = req.body?.response as RegistrationResponse | undefined;
  if (!response) {
    res.status(400).json({ error: "That passkey could not be saved.", code: "passkey_failed" });
    return;
  }
  const expectedChallenge = takeChallenge(req, "register");
  if (!expectedChallenge) {
    res.status(400).json({ error: "That passkey could not be saved.", code: "passkey_failed" });
    return;
  }
  try {
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: config.origins,
      expectedRPID: config.rpID,
      requireUserVerification: true,
    });
    if (!verification.verified || !verification.registrationInfo) {
      throw new Error("passkey not verified");
    }
    const info = verification.registrationInfo;
    const credential = info.credential;
    const rawName = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 64) : "";
    const saved = await prisma.webAuthnCredential.create({
      data: {
        userId: req.user!.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ? JSON.stringify(credential.transports) : null,
        aaguid: info.aaguid || null,
        backedUp: info.credentialBackedUp,
        name: rawName || null,
      },
    });
    res.json({ ok: true, passkey: passkeyView(saved) });
  } catch (e) {
    console.error("Passkey registration failed.", e);
    const code = (e as { code?: string }).code;
    res.status(code === "P2002" ? 409 : 400).json({
      error: code === "P2002" ? "That passkey is already registered." : "That passkey could not be saved.",
      code: "passkey_failed",
    });
  }
});

authRouter.get("/passkeys", authMiddleware, async (req, res) => {
  const rows = await prisma.webAuthnCredential.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: "asc" },
  });
  res.json({ passkeys: rows.map(passkeyView) });
});

authRouter.delete("/passkeys/:id", authMiddleware, async (req, res) => {
  if (!requireTier2(req, res)) return;
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const deleted = await prisma.webAuthnCredential.deleteMany({ where: { id, userId: req.user!.id } });
  if (deleted.count === 0) {
    res.status(404).json({ error: "Akira couldn't find that passkey.", code: "not_found" });
    return;
  }
  res.json({ ok: true });
});

authRouter.post("/step-up/init", authMiddleware, async (req, res) => {
  if (!req.session.userId) {
    res.status(401).json({ error: "Sign in first.", code: "not_signed_in" });
    return;
  }
  if (
    !checkRateLimit(`stepup:user:${req.user!.id}`, 5, HOUR) ||
    !checkRateLimit(`stepup:ip:${clientIp(req)}`, 10, HOUR)
  ) {
    rateLimited(res);
    return;
  }
  const issued = createVerificationCode(req.user!.id, "step-up");
  try {
    await sendVerificationDm(req.user!.discordId, issued.code, issued.expiresAt);
  } catch (e) {
    console.error(e);
    res.status(502).json({
      error: "Akira couldn't reach the bot to send your DM. Try again soon.",
      code: "dm_failed",
    });
    return;
  }
  res.json({ ok: true, message: "Akira sent a code to your DMs." });
});

authRouter.post("/step-up/verify", authMiddleware, async (req, res) => {
  if (!req.session.userId) {
    res.status(401).json({ error: "Sign in first.", code: "not_signed_in" });
    return;
  }
  if (!checkRateLimit(`stepup-verify:${clientIp(req)}`, 10, MINUTE)) {
    rateLimited(res);
    return;
  }
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const userId = code ? consumeVerificationCode(code, "step-up") : null;
  if (!userId || userId !== req.user!.id) {
    res.status(400).json({ error: "That code is wrong or expired.", code: "invalid_code" });
    return;
  }
  req.session.assurance = 2;
  req.session.assuredAt = Date.now();
  res.json({ ok: true });
});

authRouter.get("/sessions", authMiddleware, async (req, res) => {
  const now = BigInt(Date.now());
  const rows = await prisma.webSession.findMany({
    where: {
      expired: { gte: now },
      OR: [{ userId: req.user!.id }, { userId: null }],
    },
    orderBy: { expired: "desc" },
  });
  const currentId = publicSessionId(req.sessionID);
  const sessions = rows
    .map((row) => {
      const data = sessionData(row.sess);
      const userId = row.userId ?? (typeof data.userId === "string" ? data.userId : null);
      return { row, data, userId };
    })
    .filter((entry) => entry.userId === req.user!.id)
    .map(({ row, data }) => {
      const id = publicSessionId(row.sid);
      const started = row.sessionStartedAt ?? dateFrom(data.sessionStartedAt) ?? dateFrom(data.createdAt);
      const lastSeen = row.lastSeenAt ?? dateFrom(data.lastSeenAt);
      return {
        id,
        current: id === currentId,
        device: deviceLabel(row.userAgent ?? (typeof data.userAgent === "string" ? data.userAgent : null)),
        ip: row.ip ?? (typeof data.ip === "string" ? data.ip : null),
        startedAt: started?.toISOString() ?? null,
        lastSeenAt: lastSeen?.toISOString() ?? null,
        expiresAt: new Date(Number(row.expired)).toISOString(),
      };
    });
  res.json({ sessions });
});

authRouter.delete("/sessions/:id", authMiddleware, async (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const rows = await prisma.webSession.findMany({
    where: { OR: [{ userId: req.user!.id }, { userId: null }] },
    select: { sid: true, sess: true, userId: true },
  });
  const target = rows.find((row) => {
    if (publicSessionId(row.sid) !== id) return false;
    if (row.userId === req.user!.id) return true;
    const data = sessionData(row.sess);
    return !row.userId && data.userId === req.user!.id;
  });
  if (!target) {
    res.status(404).json({ error: "Akira couldn't find that session.", code: "not_found" });
    return;
  }
  await prisma.webSession.delete({ where: { sid: target.sid } });
  res.json({ ok: true });
});

authRouter.post("/activity", async (req, res) => {
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  if (!code) {
    res.status(400).json({ error: "Discord did not send a sign-in code." });
    return;
  }
  if (!process.env["DISCORD_CLIENT_ID"] || !process.env["DISCORD_CLIENT_SECRET"]) {
    res.status(500).json({
      error: "Akira needs the Discord application secret before the activity can sign you in.",
    });
    return;
  }
  try {
    const accessToken = await exchangeActivityCode(code);
    if (!accessToken) {
      res.status(401).json({ error: "Discord didn't accept that sign-in. Open the activity again." });
      return;
    }
    const profile = await profileForActivityToken(accessToken);
    if (!profile) {
      res.status(401).json({ error: "Discord didn't accept that sign-in. Open the activity again." });
      return;
    }
    const user = await userForDiscordAccount(profile);
    if (!user) {
      res.status(404).json({
        error: `Akira couldn't find a player named ${profile.username}. Use the bot once, then open this again.`,
      });
      return;
    }
    res.json({ accessToken });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Akira couldn't finish signing you in with Discord." });
  }
});

authRouter.get("/me", authMiddleware, async (req, res) => {
  const u = req.user!;
  res.json(serializeMe(u));
});

/**
 * Forget the browser, keep the player.
 *
 * Only the session goes: the next visit to the WebUI asks for a Discord code
 * again. The account, cards, and bits are untouched.
 */
authRouter.post("/logout", authMiddleware, (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      res.status(500).json({ error: "Akira couldn't close that session." });
      return;
    }
    res.clearCookie("akira.sid", { path: "/" });
    res.json({ ok: true });
  });
});

/**
 * Delete the account the request is signed in as.
 *
 * Needs the Discord handle typed out, so a stray click cannot do it. Taking the
 * user row with it cascades the things that only existed for that player —
 * their cards go back to the pool, their offers and tags go with them. The one
 * record that cannot go is the host, or there would be no admin left.
 */
authRouter.delete("/me", authMiddleware, async (req, res) => {
  const typed = typeof req.body?.username === "string" ? normalizeUsername(req.body.username) : "";
  const u = req.user!;
  const handle = normalizeUsername(u.discordUsername ?? "");
  if (!handle || typed !== handle) {
    res.status(400).json({ error: "Type your Discord handle to confirm." });
    return;
  }
  if (u.discordId === HOST_DISCORD_ID) {
    res.status(400).json({ error: "Akira won't delete the host account from the WebUI." });
    return;
  }
  try {
    await prisma.user.delete({ where: { id: u.id } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Akira couldn't delete the account. Try again, or ask in Discord." });
    return;
  }
  req.session.destroy(() => {
    res.clearCookie("akira.sid", { path: "/" });
    res.json({ ok: true });
  });
});

authRouter.patch("/me", authMiddleware, async (req, res) => {
  const body = req.body ?? {};
  const data: {
    preferredName?: string | null;
    collectionOrder?: string;
    continuousScroll?: boolean;
    seriesTitle?: string;
  } = {};
  if ("preferredName" in body) {
    if (typeof body.preferredName !== "string") {
      res.status(400).json({ error: "Send preferredName as a string (empty string clears it)." });
      return;
    }
    const raw = body.preferredName.trim();
    data.preferredName = raw.length === 0 ? null : sanitizePreferredName(raw);
  }
  if ("collectionOrder" in body) {
    if (typeof body.collectionOrder !== "string" || !COLLECTION_ORDERS.has(body.collectionOrder)) {
      res.status(400).json({ error: "Akira doesn't know that collection order." });
      return;
    }
    data.collectionOrder = body.collectionOrder;
  }
  if ("continuousScroll" in body) {
    if (typeof body.continuousScroll !== "boolean") {
      res.status(400).json({ error: "Continuous scrolling needs to be on or off." });
      return;
    }
    data.continuousScroll = body.continuousScroll;
  }
  if ("seriesTitle" in body) {
    if (typeof body.seriesTitle !== "string" || !SERIES_TITLES.has(body.seriesTitle)) {
      res.status(400).json({ error: "Akira can show English or Romaji titles." });
      return;
    }
    data.seriesTitle = body.seriesTitle;
  }
  if (Object.keys(data).length === 0) {
    res.status(400).json({ error: "Akira needs something to save." });
    return;
  }
  const updated = await prisma.user.update({
    where: { id: req.user!.id },
    data,
  });
  res.json(serializeMe(updated));
});
