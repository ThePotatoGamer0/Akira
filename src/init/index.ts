import "dotenv/config";
import { createInitLock, removeInitLock } from "@akira/core/utils/init-lock.js";
import { registerSlashCommands } from "./register-commands.js";
import { runGenerator } from "./generator/index.js";
import { runMigrations } from "./migrate.js";
import { seedCatalog } from "./seeder/index.js";

async function main(): Promise<void> {
  createInitLock();
  try {
    await runMigrations();
    await runGenerator();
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
