import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createClient } from "@libsql/client";
import { repairChecksum, runMigrations } from "./migrate.js";

test("migrations build a fresh database and can be run again", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akira-migrate-"));
  const file = path.join(dir, "test.db");
  process.env["DATABASE_URL"] = `file:${file}`;

  try {
    const first = await runMigrations();
    assert.ok(first > 0);

    const client = createClient({ url: `file:${file}` });
    const applied = await client.execute('SELECT count(*) AS count FROM "_prisma_migrations"');
    const userTable = await client.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'User'");
    await client.close();
    assert.equal(Number(applied.rows[0]?.count), first);
    assert.equal(userTable.rows.length, 1);

    const second = await runMigrations();
    assert.equal(second, 0);

    const changed = createClient({ url: `file:${file}` });
    await changed.execute({
      sql: 'UPDATE "_prisma_migrations" SET "checksum" = ? WHERE "migration_name" = ?',
      args: ["outdated", "20260329053303_init"],
    });
    await changed.close();
    await assert.rejects(() => runMigrations(), /has changed since it was applied/);
    await repairChecksum("20260329053303_init");
    assert.equal(await runMigrations(), 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
