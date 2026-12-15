import { prisma } from "@akira/core/db/client.js";
import { sanitizeDiscordAvatarHash } from "@akira/core/utils/discord-avatar.js";

const SYNC_TTL_MS = 10 * 60 * 1000;
const synced = new Map<string, { norm: string; hash: string | undefined; at: number }>();

/** Keep DB discordUsername and avatar in sync for the WebUI, skipping unchanged repeats. */
export async function syncDiscordUsernameForWebUi(
  discordId: string,
  username: string,
  avatar?: string | null,
): Promise<void> {
  const norm = username.trim().toLowerCase();
  const hash = avatar === undefined ? undefined : (sanitizeDiscordAvatarHash(avatar) ?? "");
  if (!norm && hash === undefined) return;

  const now = Date.now();
  const cached = synced.get(discordId);
  if (cached && cached.norm === norm && cached.hash === hash && now - cached.at < SYNC_TTL_MS) return;
  if (synced.size > 5_000) synced.clear();

  await prisma.user.upsert({
    where: { discordId },
    create: {
      discordId,
      discordUsername: norm || null,
      ...(hash !== undefined ? { discordAvatar: hash } : {}),
    },
    update: {
      ...(norm ? { discordUsername: norm } : {}),
      ...(hash !== undefined ? { discordAvatar: hash } : {}),
    },
  });
  synced.set(discordId, { norm, hash, at: now });
}
