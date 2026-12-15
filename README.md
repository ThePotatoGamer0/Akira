# Akira

The Discord bot and the WebUI API run together in one container. The docs site and the WebUI client run on Vercel.

[![Akira Status](https://badge.uptimerobot.com/psp/1ef6de73c77b068f1854841c0105e80c.svg?style=logo&theme=dark)](https://stats.uptimerobot.com/Zlw32vDcCg?utm_source=status_badge&utm_medium=referral)

For the hosted Oracle + Turso setup and the one-time data move, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Database choices

Akira needs exactly one database setting:

```env
# Local SQLite, for a self-hosted Akira
DATABASE_URL=file:/data/akira.db

# or a hosted libSQL database such as Turso
DATABASE_URL=https://your-database-your-org.turso.io
DATABASE_AUTH_TOKEN=eyJ...
```

There is no default. If `DATABASE_URL` is missing, Akira exits with an error. If it points at a local file and `DATABASE_AUTH_TOKEN` is also set, Akira refuses to start rather than guessing which is intended.

WebUI login sessions live in the same database, so a backup or restore covers both the game and the logins. Keep `SESSION_SECRET` stable or everyone will be signed out.

## Signing in

The WebUI supports a passkey, a site password, or a Discord DM code. The DM is the root/recovery method: it proves Discord ownership. Passwords and passkeys are Akira credentials, not proof of Discord ownership. DM verification signs you in directly; a password is optional.

Sessions slide for 30 idle days and have a 180-day absolute cap. The old forced “set a password” step is gone.

Passkeys are optional. To enable them, set `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGINS` to the client's registrable domain and exact origin(s). Passkeys are bound to the client origin; changing domains later invalidates them. Leave both empty to disable passkey buttons.

## Run it with Docker

1. Copy `.env.example` to `.env`.
2. Fill in the Discord values, `AKIRA_INTERNAL_SECRET`, `SESSION_SECRET`, `WEBUI_ORIGINS` and `DATABASE_URL`.
3. Create the host folders used by the compose file, or point `AKIRA_DATA_DIR` and `AKIRA_ASSETS_DIR` somewhere else.
4. Start it:

```bash
docker compose up -d
```

The container publishes port **3333**. Put HTTPS in front of it with Caddy, Traefik, or a Cloudflare tunnel. The browser will not keep a login cookie for a Vercel site unless the API is HTTPS.

The first start applies migrations, seeds the catalog and registers slash commands. `docker compose logs -f` shows the progress. The container is healthy once `http://127.0.0.1:3333/health` answers.

`AKIRA_DATA_DIR` holds small runtime state such as the icon sync cache. `AKIRA_ASSETS_DIR` holds generated card pictures; it can be emptied and rebuilt. Character art is inside the image.

Each push to `main` builds `ghcr.io/thepotatogamer0/akira-bot:latest` for amd64 and arm64 in GitHub Actions. After a new push, pull the image and recreate the container.

## Environment

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | Required. `file:/data/akira.db`, or a remote `https://` / `libsql://` URL. Use `https://` for Turso; it measured faster. |
| `DATABASE_AUTH_TOKEN` | Required only for a remote database. |
| `TURSO_DASHBOARD_URL` | Optional. Overrides the Turso dashboard link shown on the Admin Overview when using a hosted database. |
| `DISCORD_TOKEN` | The bot token. |
| `DISCORD_CLIENT_ID` | The application id. |
| `DISCORD_CLIENT_SECRET` | The application secret. The activity uses it to match a Discord username to a player. |
| `DISCORD_GUILD_ID` | The server that already has a drop channel from `DISCORD_DROP_CHANNEL_ID`. Slash commands register in every server she joins. Leave the guild id empty to register slash commands globally instead. |
| `DISCORD_DROP_CHANNEL_ID` | The drop channel for `DISCORD_GUILD_ID`. Other servers stay quiet until an admin runs `aset` in the channel they want. |
| `AKIRA_INTERNAL_SECRET` | A long random string. Required in production. The API uses it to ask the bot to send sign-in codes. |
| `SESSION_SECRET` | A different long random string for login cookies. Required in production - Akira refuses to start without it. Keep it stable across restarts. |
| `AKIRA_ADMIN_DISCORD_IDS` | Optional comma-separated Discord ids that always have admin access and count as the host for collaborative commands (drop/pool/set). Unset uses the main dev host id. |
| `TRUST_PROXY` | Optional Express trust proxy setting. Defaults to `1`; set to `false` if port 3333 is exposed directly. |
| `TRUST_CLOUDFLARE` | Optional; defaults to `1`. Set to `0` when not behind Cloudflare so `CF-Connecting-IP` is ignored for rate limits. |
| `WEBUI_ORIGINS` | The client's public address, for example `https://akira.vercel.app`. A star covers one site and its subdomains, for example `https://*.potatogamer.uk`. Separate several addresses with commas. |
| `WEBAUTHN_RP_ID` | The client's registrable domain, for example `akira.example.com`. Passkeys are origin-bound; changing domains later invalidates them. Leave empty to disable passkeys. |
| `WEBAUTHN_ORIGINS` | Exact client origin(s) for passkeys, comma-separated, for example `https://akira.example.com,http://localhost:5173`. Wildcards are not supported here. |
| `WEBUI_FRAME_ANCESTORS` | Optional CSP override. Defaults to Discord's activity hosts. |
| `COOKIE_SECURE` | Set to `1` when the API is behind HTTPS and the client is cross-site. |
| `GIPHY_API_KEY` | A Giphy API key. The channel GIF picker uses it. Leave it empty and GIF search stays off. |
| `AKIRA_FARM_URL` | Optional. Only if `afarm` prints the wrong address. The wifi URL your PC should use, for example `http://192.168.0.10:3333`. |
| `AKIRA_DATA_DIR` | Compose only. Host folder mounted at `/data`. |
| `AKIRA_ASSETS_DIR` | Compose only. Host folder mounted at `/app/assets/cards`. |
| `AKIRA_IMAGE` | Compose only. Defaults to the published `latest` image. |

## Backups

For a local SQLite database, stop the container and copy `akira.db`. That one file now contains the game and the login sessions.

For Turso, use Turso's export or point-in-time restore. A logical dump can be restored into a local file:

```bash
turso db shell your-database .dump > akira.sql
sqlite3 akira.db < akira.sql
```

Backups are an operator decision. Akira does not choose between a local copy and a hosted copy at startup; the configured `DATABASE_URL` is always the only source of truth.

## The card farm

Host prefix `arefresh` redraws the cached pictures. `afarm` pauses her and DMs you the host's wifi URL and a short code. On your PC, in the Akira folder, run the `npm run farm` line from that DM. The pictures come back over wifi and she returns. `afarm cancel` stops waiting.

The farm draws with one thread per logical CPU core, so a twelve-core PC draws twelve cards at once, and a quarter of those cores draw shiny strips so a card's frames build in parallel. Threads never idle on the network: portraits and frames download, and finished pictures upload, while the other threads keep drawing. Set `AKIRA_FARM_WORKERS` to a smaller number to leave the PC usable while it draws, for example `AKIRA_FARM_WORKERS=8 npm run farm -- http://192.168.0.10:3333 CODE`. The GPU stays idle on purpose: a GIF needs a 256-colour palette, and turning frames into video to fit that on the card and back costs more than drawing them here.

## Vercel

Create two projects from this repository.

**Client.** Root directory `webui/client`. Framework Vite. Set these before the first build:

- `VITE_API_URL` is the API's public address, with no slash at the end. Example: `https://akira-api.example.com`
- `VITE_DISCORD_CLIENT_ID` is the same application id as the bot, for the Discord Activity. In the developer portal, under Activities → URL Mappings, add a prefix `/api` whose target is the API host with no `https://`. Discord's activity proxy blocks every other address, so the activity sends API calls to `/api` and Discord forwards them.

**Docs.** Root directory `docs`. Framework Astro. No API variables.

`WEBUI_ORIGINS` on the API host must include the client's address. `https://*.potatogamer.uk` allows `https://potatogamer.uk` and any subdomain of it. After you change it, recreate the stack. Signing in from that site sends the browser to the API, and the cookie is allowed because that origin was listed.
