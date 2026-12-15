import { adminDiscordIds, isAdminUser as coreIsAdminUser } from "@akira/core/game/admin.js";

/** Discord accounts that are always treated as admins (configured or the original host). */
export function isHostDiscordId(discordId: string): boolean {
  return adminDiscordIds().has(discordId);
}

export function userIsAdmin(user: { discordId: string; isAdmin: boolean }): boolean {
  return coreIsAdminUser(user);
}
