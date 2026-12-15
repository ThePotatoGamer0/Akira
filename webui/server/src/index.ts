import "dotenv/config";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import session from "express-session";
import { authRouter } from "./routes/auth.js";
import { collectionRouter } from "./routes/collection.js";
import { economyRouter } from "./routes/economy.js";
import { statsRouter } from "./routes/stats.js";
import { adminRouter } from "./routes/admin.js";
import { remindersRouter } from "./routes/reminders.js";
import { channelRouter } from "./routes/channel.js";
import { attachChannelLive } from "./live/channel-socket.js";
import { serveCatalogPortrait, serveMissingCardAsset, serveSeriesCover } from "./routes/card-assets.js";
import { farmInternalRouter, farmRouter } from "./routes/farm.js";
import { lookupRouter } from "./routes/lookup.js";
import { noticesRouter } from "./routes/notices.js";
import { seedNotices } from "./notices.js";
import { allowsCrossSite, originAllowed, parseOriginList } from "./utils/origins.js";
import { REPO_ROOT } from "./utils/repo-root.js";
import { backfillSessionMetadata, createSessionStore } from "./session-store.js";
import { prisma } from "./db/client.js";
import { webauthnConfig } from "./utils/webauthn.js";
import { loadServerConfig, type ServerConfig } from "./config.js";

const defaultOrigins = [
  "https://discord.com",
  "https://discordsays.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

const version = (() => {
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version?: unknown;
    };
    return typeof manifest.version === "string" ? manifest.version : "unknown";
  } catch {
    return "unknown";
  }
})();
const buildTime = process.env["AKIRA_BUILD_TIME"]?.trim() || process.env["BUILD_TIME"]?.trim() || null;

export function createApp(config: ServerConfig = loadServerConfig()) {
  if (config.isProduction) webauthnConfig();

  const app = express();
  const extra = parseOriginList(process.env["WEBUI_ORIGINS"] ?? "");
  const crossSite = allowsCrossSite(extra);

  app.set("trust proxy", config.trustProxy);

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) {
          cb(null, true);
          return;
        }
        try {
          if (originAllowed(origin, extra, defaultOrigins)) {
            cb(null, true);
            return;
          }
        } catch {
          /* ignore */
        }
        cb(null, false);
      },
      credentials: true,
    }),
  );

  app.use((_req, res, next) => {
    const fa =
      process.env["WEBUI_FRAME_ANCESTORS"] ||
      "'self' https://discord.com https://discordsays.com";
    res.setHeader("Content-Security-Policy", `frame-ancestors ${fa}`);
    next();
  });

  app.use("/channel/messages", express.json({ limit: "35mb" }));
  app.use(express.json());

  const sessionMiddleware = session({
    name: "akira.sid",
    secret: config.sessionSecret,
    store: createSessionStore(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: crossSite ? "none" : "lax",
      secure: crossSite || process.env["COOKIE_SECURE"] === "1",
      partitioned: crossSite,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    },
  });
  app.use(sessionMiddleware);

  const cardsStatic = path.join(REPO_ROOT, "assets", "cards");
  app.use(
    "/api/static/cards",
    express.static(cardsStatic, {
      fallthrough: true,
      setHeaders(res, filePath) {
        if (filePath.endsWith(".apng")) res.setHeader("Content-Type", "image/png");
      },
    }),
  );
  app.get("/api/static/cards/:variantId/:frameId/:printKey/:dyeKey/:fileName", (req, res, next) => {
    void serveMissingCardAsset(req, res).catch(next);
  });
  app.get("/api/static/portraits/:seriesSlug/:characterSlug/:fileName", (req, res) => {
    serveCatalogPortrait(req, res);
  });
  app.get("/api/static/covers/:seriesSlug", (req, res) => {
    serveSeriesCover(req, res);
  });

  app.use("/auth", authRouter);
  app.use("/collection", collectionRouter);
  app.use("/economy", economyRouter);
  app.use("/stats", statsRouter);
  app.use("/lookup", lookupRouter);
  app.use("/notices", noticesRouter);
  app.use("/admin", adminRouter);
  app.use("/reminders", remindersRouter);
  app.use("/channel", channelRouter);
  app.use("/farm", farmRouter);
  app.use("/internal/farm", (req, res, next) => {
    const secret = process.env["AKIRA_INTERNAL_SECRET"] ?? "";
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
      res.status(401).end("unauthorized");
      return;
    }
    next();
  }, farmInternalRouter);

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRawUnsafe("SELECT 1");
      res.json({ ok: true, version, buildTime, time: new Date().toISOString() });
    } catch (err) {
      console.error("Health check failed.", err);
      res.status(503).json({ ok: false, version, buildTime, time: new Date().toISOString() });
    }
  });

  // Return JSON (not Express HTML) so the browser client can always parse errors
  app.use(errorHandler);

  return { app, sessionMiddleware, config };
}

/** Never return raw internal errors or stack details to clients. */
export function errorHandler(
  err: unknown,
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction,
): void {
  console.error(err);
  if (res.headersSent) return;
  const raw = err as { status?: unknown; statusCode?: unknown } | null;
  const status =
    typeof raw?.status === "number" ? raw.status : typeof raw?.statusCode === "number" ? raw.statusCode : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: "Bad request.", code: "bad_request" });
    return;
  }
  res.status(500).json({ error: "Internal server error", code: "internal_error" });
}

export function configureServerTimeouts(server: http.Server): void {
  server.headersTimeout = 20_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 65_000;
}

export async function startServer(config: ServerConfig = loadServerConfig()) {
  const { app, sessionMiddleware } = createApp(config);
  await backfillSessionMetadata().catch((err) => console.error("Session metadata backfill failed.", err));
  const server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`Akira WebUI API on http://0.0.0.0:${config.port}`);
    void seedNotices().catch((err) => console.error("Notice seed failed.", err));
  });
  configureServerTimeouts(server);
  attachChannelLive(server, sessionMiddleware);
  return server;
}

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isMain) {
  startServer().catch((err) => {
    console.error("Akira WebUI API failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
