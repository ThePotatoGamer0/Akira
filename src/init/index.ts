import "dotenv/config";
import { prisma } from "@akira/core/db/client.js";
import { createInitLock, removeInitLock } from "@akira/core/utils/init-lock.js";
import { registerSlashCommands } from "./register-commands.js";
import { runGenerator } from "./generator/index.js";
import { runMigrations } from "./migrate.js";
import { seedCatalog } from "./seeder/index.js";

/**
 * The first Prisma query after the standalone migration client closes can lose its
 * HTTP connection to a remote database. Retry it instead of failing the whole boot.
 */
async function waitForDatabase(): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await prisma.appMeta.count();
      return;
    } catch (err) {
      lastError = err;
      console.warn(`Database is not answering yet (attempt ${attempt}/10).`);
      await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 250 * attempt)));
    }
  }
  throw lastError;
}

async function main(): Promise<void> {
  createInitLock();
  try {
    await runMigrations();
    await runGenerator();
    await waitForDatabase();
    await seedCatalog();
    await registerSlashCommands();
    removeInitLock();
    console.log("Init finished successfully.");
  } catch (err) {
    removeInitLock();
    console.error("Init failed:", err);
    process.exit(1);
  }
}

await main();
