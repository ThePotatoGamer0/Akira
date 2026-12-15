# Deploying Akira

This is the hosted path we use for the public Akira: one Oracle Always Free VM in Frankfurt and a Turso database in Frankfurt. The same image still runs on a Pi with a local SQLite file.

## 1. Oracle VM

- Choose **Germany Central (Frankfurt)** as the home region. Always Free compute can only live in the home region, and it cannot be changed later.
- Create an Ampere A1 instance with **2 OCPU / 12 GB**, Ubuntu 24.04, and a boot volume around 50 GB.
- If A1 is out of capacity, try the other availability domains and retry later. Frankfurt has three.
- Open only the ports you need in the Oracle security list. With a Cloudflare tunnel, you do not need to open 3333 or 3847 at all.

Install Docker:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"
```

## 2. Turso

Create one group in **EU Central (Frankfurt)**, then create the database from the WAL-prepared SQLite file. Use the libSQL engine, not the newer Turso Database engine; Prisma's adapter is libSQL.

```bash
turso group list
turso group create default --location fra   # only if no group exists
turso db create akira --from-file ./akira-upload.db --group default --wait
turso db show akira --url
turso db tokens create akira
```

Put the URL and token in the deployment `.env`:

```env
DATABASE_URL=https://akira-....turso.io
DATABASE_AUTH_TOKEN=...
```

Passkeys need the client's real origin and registrable domain:

```env
WEBAUTHN_RP_ID=your-client-domain.example
WEBAUTHN_ORIGINS=https://your-client-domain.example,http://localhost:5173
```

`WEBAUTHN_ORIGINS` must be exact origins (no wildcards). Passkeys do not migrate if
the client domain changes, so pick the final domain before players enroll.

Keep `.env` only on the host. Do not commit it.

Before upgrading or starting, make sure the host `.env` has `SESSION_SECRET` and `AKIRA_INTERNAL_SECRET` set to long random strings. In production Akira refuses to start without them.

## 3. Start the stack

Copy `docker-compose.yml` and `.env.example` to the host, create `.env` from the example, and set `AKIRA_DATA_DIR` and `AKIRA_ASSETS_DIR` to persistent host folders.

```bash
docker compose up -d
docker compose logs -f
```

The first start applies migrations, seeds the catalog and registers slash commands. The container is healthy when:

```bash
curl http://127.0.0.1:3333/health
```

Put HTTPS in front of port 3333 with Caddy, Traefik, or a Cloudflare tunnel. Keep the existing public API hostname if possible, so the Vercel client and Discord Activity URL mapping do not change.

## 4. Cutover from the Pi

Do this while the Pi bot is stopped, so there is only one Discord gateway.

```bash
# Back up both production files first. Keep the originals.
sqlite3 akira.db ".backup akira-original.db"
sqlite3 sessions.db ".backup sessions-original.db"

# Work on a copy.
cp akira.db akira-upload.db

# The production database applied this migration before the committed file
# gained its final UPDATE statement. The schema is correct; accept the hash.
DATABASE_URL="file:$PWD/akira-upload.db" \
  npm run db:repair-checksum -- 20261015120000_buffs_and_roles

# Apply the 1.6.0 tables (sessions and AppMeta).
DATABASE_URL="file:$PWD/akira-upload.db" npm run db:migrate

# Move the old login rows into the new sessions table.
sqlite3 sessions.db ".backup sessions-copy.db"
sqlite3 akira-upload.db <<'SQL'
ATTACH 'sessions-copy.db' AS old;
INSERT INTO sessions (sid, sess, expired)
SELECT sid, sess, expired FROM old.sessions;
DETACH old;
SQL

# Turso's upload expects WAL, 4096-byte pages, auto-vacuum off, UTF-8.
sqlite3 akira-upload.db "PRAGMA journal_mode=WAL; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA integrity_check;"
```

Upload that `akira-upload.db` to Turso, then start the Oracle stack with the Turso `.env`. Smoke test login, collection, a drop, a grab, reminders, and the drop log. Switch DNS or the tunnel to Oracle, then keep the Pi stopped for a rollback window.

## 5. Pi fallback

If the hosted instance has to be retired or Turso has a problem:

1. Restore a chosen Turso dump into a local SQLite file.
2. Set `DATABASE_URL=file:/data/akira.db`.
3. Start the Pi stack.
4. Keep the Oracle bot stopped so there is only one Discord gateway.

Akira never chooses between a local file and Turso by itself. The configured `DATABASE_URL` is the only source of truth. If both a local file and a Turso URL are present in different places, stop and decide by hand which copy is correct.
