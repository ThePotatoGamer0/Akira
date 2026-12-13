import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { ROOT } from "@akira/core/utils/paths.js";

const MIGRATIONS_DIR = path.join(ROOT, "prisma", "migrations");

type AppliedMigration = { name: string; checksum: string };

function databaseConfig(): { url: string; authToken?: string } {
  const url = process.env["DATABASE_URL"];
  if (!url) {
    throw new Error(
      "DATABASE_URL is required. Set it to file:./prisma/akira.db for local SQLite, or to an https:// or libsql:// URL for a remote database.",
    );
  }
  const authToken = process.env["DATABASE_AUTH_TOKEN"];
  if (/^(libsql|https|wss):/i.test(url) && !authToken) {
    throw new Error("DATABASE_AUTH_TOKEN is required when DATABASE_URL uses a remote URL.");
  }
  return { url, ...(authToken ? { authToken } : {}) };
}

async function readApplied(client: ReturnType<typeof createClient>): Promise<Map<string, string>> {
  const result = await client.execute(
    'SELECT "migration_name", "checksum" FROM "_prisma_migrations" WHERE "rolled_back_at" IS NULL',
  );
  return new Map(result.rows.map((row) => [String(row.migration_name), String(row.checksum)]));
}

function fileChecksum(name: string): { path: string; checksum: string } {
  const sqlPath = path.join(MIGRATIONS_DIR, name, "migration.sql");
  if (!fs.existsSync(sqlPath)) throw new Error(`Unknown migration: ${name}`);
  const sql = fs.readFileSync(sqlPath, "utf8");
  return { path: sqlPath, checksum: createHash("sha256").update(sql).digest("hex") };
}

/**
 * Says "this mismatch is understood" for one already-applied migration.
 *
 * The runner stays strict by default. This is the deliberate escape hatch for a migration file
 * that was edited after it had already been applied: the operator has to name the migration and
 * accept that the schema effects were checked by hand.
 */
export async function repairChecksum(name: string): Promise<void> {
  const { checksum } = fileChecksum(name);
  const client = createClient(databaseConfig());
  try {
    const row = await client.execute({
      sql: 'SELECT "checksum" FROM "_prisma_migrations" WHERE "migration_name" = ? AND "rolled_back_at" IS NULL',
      args: [name],
    });
    if (row.rows.length === 0) {
      throw new Error(`Migration ${name} has not been applied to this database.`);
    }
    const previous = String(row.rows[0]?.checksum ?? "");
    if (previous === checksum) {
      console.log(`${name} already matches the current file.`);
      return;
    }
    await client.execute({
      sql: 'UPDATE "_prisma_migrations" SET "checksum" = ? WHERE "migration_name" = ?',
      args: [checksum, name],
    });
    console.log(`Repaired ${name}: ${previous} -> ${checksum}`);
  } finally {
    client.close();
  }
}

/**
 * Applies the SQL files in prisma/migrations to whatever DATABASE_URL points at.
 *
 * Prisma's CLI cannot talk to a remote libsql endpoint, so this small runner owns both the local
 * file and the hosted database. It keeps the same _prisma_migrations format Prisma writes, which
 * means a database migrated here can still be inspected with the Prisma CLI locally.
 */
export async function runMigrations(): Promise<number> {
  const client = createClient(databaseConfig());
  try {
    await client.executeMultiple(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id"                    TEXT PRIMARY KEY NOT NULL,
        "checksum"              TEXT NOT NULL,
        "finished_at"           DATETIME,
        "migration_name"        TEXT NOT NULL,
        "logs"                  TEXT,
        "rolled_back_at"        DATETIME,
        "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
        "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
      );
    `);

    const applied = await readApplied(client);
    const names = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((name) => fs.statSync(path.join(MIGRATIONS_DIR, name)).isDirectory())
      .sort();

    let count = 0;
    for (const name of names) {
      const sqlPath = path.join(MIGRATIONS_DIR, name, "migration.sql");
      if (!fs.existsSync(sqlPath)) continue;
      const sql = fs.readFileSync(sqlPath, "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = applied.get(name);
      if (previous !== undefined) {
        if (previous !== checksum) {
          throw new Error(`Migration ${name} has changed since it was applied. Refusing to continue.`);
        }
        continue;
      }
      console.log(`Applying migration ${name}`);
      await client.executeMultiple(sql);
      await client.execute({
        sql: 'INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (?, ?, ?, ?, 1)',
        args: [randomUUID(), checksum, Date.now(), name],
      });
      count += 1;
    }
    return count;
  } finally {
    client.close();
  }
}

const isCliEntry = Boolean(
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url,
);
if (isCliEntry) {
  try {
    if (process.argv[2] === "--repair") {
      const name = process.argv[3];
      if (!name) throw new Error("Usage: db:repair-checksum -- <migration-name>");
      await repairChecksum(name);
    } else {
      const count = await runMigrations();
      console.log(count === 0 ? "Database is already up to date." : `Applied ${count} migration(s).`);
    }
  } catch (err) {
    console.error("Migration failed:", err);
    process.exit(1);
  }
}
