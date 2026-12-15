import { DiscordAPIError, type Guild } from "discord.js";
import { adminDiscordIds } from "@akira/core/game/admin.js";

/** The main dev account is the built-in host; AKIRA_ADMIN_DISCORD_IDS can replace it for self-hosters. */
export const HOST_DISCORD_ID = "639906782658953256";

function hostIds(): ReadonlySet<string> {
  return adminDiscordIds();
}

export function isHostDiscordId(discordId: string): boolean {
  return hostIds().has(discordId);
}

const COLLABORATIVE: Record<string, string> = {
  drop: "drop",
  pool: "use the server pool",
  set: "set a drop channel",
};

const presence = new Map<string, { at: number; present: boolean }>();
const PRESENCE_MS = 30_000;

export function collaborativeAction(commandName: string): string | null {
  return COLLABORATIVE[commandName] ?? null;
}

export function privateServerMessage(action: string): string {
  return `You cannot ${action} in a private server`;
}

function unknownMember(err: unknown): boolean {
  if (err instanceof DiscordAPIError && (err.code === 10007 || err.status === 404)) return true;
  return typeof err === "object" && err !== null && "code" in err && err.code === 10007;
}

/** True when a host account is in the member list. A missing guild is a private server. Transient lookup errors stay open. */
export async function hostIsInGuild(guild: Guild | null): Promise<boolean> {
  if (!guild) return false;
  const ids = [...hostIds()];
  if (ids.length === 0) return false;
  if (ids.some((id) => guild.members.cache.has(id))) {
    presence.set(guild.id, { at: Date.now(), present: true });
    return true;
  }
  const cached = presence.get(guild.id);
  if (cached && Date.now() - cached.at < PRESENCE_MS) return cached.present;
  for (const hostId of ids) {
    try {
      await guild.members.fetch(hostId);
      presence.set(guild.id, { at: Date.now(), present: true });
      return true;
    } catch (err) {
      if (unknownMember(err)) continue;
      console.error("Couldn't check the member list.", err);
      return true;
    }
  }
  presence.set(guild.id, { at: Date.now(), present: false });
  return false;
}
