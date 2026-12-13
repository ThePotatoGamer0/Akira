import type { Client } from "discord.js";
import { buffName, startOfUtcDay } from "@akira/core/game/buffs.js";
import { rollDuePools, type PoolPollVotes, type PoolRollResult } from "@akira/core/game/live-buffs.js";
import { resolveDropChannelId } from "@akira/core/game/drops.js";
import { hostIsInGuild } from "./host-gate.js";
import { closePoolPoll, maybeOpenPoolPoll, readPoolPoll, type StoredPoll } from "./pool-poll.js";

function rollLine(result: PoolRollResult): string {
  if (!result.spent) {
    return `Midnight pool: ${result.pot.toLocaleString("en-US")} bits is still under 500, so the pot stays and no buff was applied.`;
  }
  const names = result.buffs.map(buffName);
  // A night under 10,000 still empties the pot on its tier; goals only rewrite the spend line.
  if (result.goal === 0) {
    return `Midnight pool: tier ${result.tier} spent ${result.pot.toLocaleString("en-US")} bits on ${names.join(" and ")}.`;
  }
  const carried = result.carried > 0 ? ` ${result.carried.toLocaleString("en-US")} bits carry into today.` : "";
  return `Midnight pool: ${result.goal.toLocaleString("en-US")} of ${result.pot.toLocaleString("en-US")} bits went on ${names.join(" and ")}.${carried}`;
}

async function guildsWithHost(client: Client): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const guild of client.guilds.cache.values()) {
    if (await hostIsInGuild(guild)) ids.add(guild.id);
  }
  return ids;
}

async function announceRolls(client: Client): Promise<void> {
  const hosts = await guildsWithHost(client);
  const storedPolls = new Map<string, StoredPoll>();
  // Votes are read before the roll clears the poll row, so the message can be
  // closed with its result afterwards.
  const pollFor = async (guildId: string): Promise<PoolPollVotes | null> => {
    if (!hosts.has(guildId)) return null;
    const read = await readPoolPoll(client, guildId).catch(() => null);
    if (!read) return null;
    storedPolls.set(guildId, read.stored);
    return { winners: read.winners };
  };
  const results = await rollDuePools(new Date(), Math.random, hosts, pollFor);
  for (const result of results) {
    await closePoolPoll(client, result.guildId, storedPolls.get(result.guildId) ?? null, result);
    const channelId = await resolveDropChannelId(result.guildId);
    if (!channelId) continue;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !("send" in channel) || typeof channel.send !== "function") continue;
    await channel.send(rollLine(result));
  }
}

/** Opens the poll when a gift pushes the pot over 25,000, or upgrades it at 50,000. */
export async function pollAfterGift(client: Client, guildId: string): Promise<void> {
  await maybeOpenPoolPoll(client, guildId).catch((err) => console.error("Pool poll did not open.", err));
}

/** The WebUI can fill the pot too, so the bot checks the pot on a timer as well. */
async function syncPolls(client: Client): Promise<void> {
  const hosts = await guildsWithHost(client);
  for (const guild of client.guilds.cache.values()) {
    if (!hosts.has(guild.id)) continue;
    await maybeOpenPoolPoll(client, guild.id).catch((err) => console.error("Pool poll did not sync.", err));
  }
}

export function startPoolSchedule(client: Client): void {
  const run = () => {
    void announceRolls(client).catch((err) => console.error("Midnight pool roll failed.", err));
  };
  run();
  void syncPolls(client).catch((err) => console.error("Pool poll did not sync.", err));
  setInterval(() => {
    void syncPolls(client).catch((err) => console.error("Pool poll did not sync.", err));
  }, 60_000);
  const arm = () => {
    const next = startOfUtcDay(new Date()).getTime() + 24 * 60 * 60 * 1000 + 2_000;
    setTimeout(() => {
      run();
      arm();
    }, Math.max(1_000, next - Date.now()));
  };
  arm();
}
