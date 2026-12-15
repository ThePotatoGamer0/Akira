/**
 * Bootstrap admins are configured with AKIRA_ADMIN_DISCORD_IDS (comma-separated).
 * When the variable is unset, the original host account remains an admin so an
 * existing deployment does not lose access after upgrading.
 */
const DEFAULT_ADMIN_DISCORD_IDS = ["639906782658953256"] as const;

export function adminDiscordIds(env: NodeJS.ProcessEnv = process.env): ReadonlySet<string> {
  const raw = env["AKIRA_ADMIN_DISCORD_IDS"]?.trim() ?? "";
  const source = raw === "" ? DEFAULT_ADMIN_DISCORD_IDS.join(",") : raw;
  return new Set(
    source
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export function isAdminUser(
  user: { discordId: string; isAdmin: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return user.isAdmin || adminDiscordIds(env).has(user.discordId);
}
