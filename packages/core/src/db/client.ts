import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../generated/prisma/client.js";

const url = process.env["DATABASE_URL"];
if (!url) {
  throw new Error(
    "DATABASE_URL is required. Set it to file:./prisma/akira.db for local SQLite, or to an https:// or libsql:// URL for a remote database.",
  );
}

const isFile = url.startsWith("file:");
const isRemote = /^(libsql|https?|wss?):/i.test(url);
if (!isFile && !isRemote) {
  throw new Error(
    `Unsupported DATABASE_URL scheme in "${url}". Use file: for local SQLite, or https:// / libsql:// for a remote database.`,
  );
}

const authToken = process.env["DATABASE_AUTH_TOKEN"];
const needsToken = /^(libsql|https|wss):/i.test(url);
if (needsToken && !authToken) {
  throw new Error("DATABASE_AUTH_TOKEN is required when DATABASE_URL uses a remote URL.");
}
if (isFile && authToken) {
  throw new Error("DATABASE_AUTH_TOKEN is set but DATABASE_URL is a local file. Remove the token or point DATABASE_URL at the remote URL.");
}

const adapter = new PrismaLibSql({
  url,
  ...(authToken ? { authToken } : {}),
});

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env["NODE_ENV"] === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env["NODE_ENV"] !== "production") {
  globalForPrisma.prisma = prisma;
}
