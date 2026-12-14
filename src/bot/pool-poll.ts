import {
  ChannelType,
  EmbedBuilder,
  type Client,
  type Message,
  type MessageReaction,
  type PartialMessageReaction,
  type Poll,
} from "discord.js";
import { prisma } from "@akira/core/db/client.js";
import { BUFF_KINDS, buffName, pollSlots, poolGoal, type BuffKind } from "@akira/core/game/buffs.js";
import { resolveDropChannelId, resolvePoolChannelId } from "@akira/core/game/drops.js";
import type { PoolRollResult } from "@akira/core/game/live-buffs.js";
import { pollOptions, pollWinners, pollWinnersByKind } from "@akira/core/game/pool-poll.js";
import { discordEmojiName, icon, iconSpec, type IconKey } from "@akira/core/utils/icons.js";

const POLL_CHANNEL_TYPES = new Set<ChannelType>([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
  ChannelType.AnnouncementThread,
]);

const POLL_ICONS: readonly IconKey[] = ["slot-1", "slot-2", "slot-3", "slot-4"];
const warnedChannels = new Set<string>();

export type StoredPoll = { channelId: string; messageId: string };

function pollEmoji(index: number): string | null {
  const key = POLL_ICONS[index];
  return key ? icon(key) : null;
}

function pollEmojiMatches(name: string | null | undefined, index: number): boolean {
  const key = POLL_ICONS[index];
  if (!key) return false;
  return name === discordEmojiName(key) || name === iconSpec(key).fallback;
}

function pollReaction(reactions: Message["reactions"]["cache"], index: number): MessageReaction | undefined {
  return reactions.find((reaction) => pollEmojiMatches(reaction.emoji.name, index));
}

type PoolRow = {
  guildId: string;
  totalBits: number;
  pollMessage: string | null;
  pollDay: string | null;
  pollOptions: string | null;
  pollGoal: number | null;
};

function storedPoll(raw: string | null | undefined): StoredPoll | null {
  if (!raw) return null;
  const [channelId, messageId] = raw.split("/");
  return channelId && messageId ? { channelId, messageId } : null;
}

function decodeOptions(raw: string | null | undefined): BuffKind[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((kind): kind is BuffKind =>
      typeof kind === "string" && (BUFF_KINDS as readonly string[]).includes(kind),
    );
  } catch {
    return [];
  }
}

function pollEmbed(goal: number, options: readonly BuffKind[]): EmbedBuilder {
  const intro =
    pollSlots(goal) >= 2
      ? "The top two buffs will be guaranteed when at least two options have votes. If only one option is voted for, the extra 25,000 bits carry into tomorrow's pot."
      : "The buff with the most votes is guaranteed in tonight's roll. If nobody votes, tonight spends 10,000 bits instead.";
  const lines = options
    .map((kind, index) => `${pollEmoji(index) ?? ""} **${buffName(kind)}**`)
    .join("\n");
  return new EmbedBuilder()
    .setTitle(`Server pool vote — ${goal.toLocaleString("en-US")} goal`)
    .setColor(0x9b6bff)
    .setDescription(
      `${intro}\n\nReact with one number. Reacting to another number moves your vote.\n\n${lines}`,
    )
    .setFooter({ text: "Closes at midnight UTC" });
}

function closedEmbed(goal: number, winners: readonly BuffKind[]): EmbedBuilder {
  const result =
    winners.length > 0
      ? `Tonight: ${winners.map(buffName).join(", ")}.`
      : "The poll did not choose a buff, so tonight falls back to the lower goal.";
  return new EmbedBuilder()
    .setTitle("Server pool vote — closed")
    .setColor(0x9b6bff)
    .setDescription(`${result}\n\nThe pot was at the ${goal.toLocaleString("en-US")} goal.`);
}

async function channelFor(client: Client, stored: StoredPoll) {
  const channel = await client.channels.fetch(stored.channelId).catch(() => null);
  if (!channel || !POLL_CHANNEL_TYPES.has(channel.type) || !("messages" in channel)) return null;
  return channel;
}

async function sendPoll(client: Client, pool: PoolRow, today: string): Promise<boolean> {
  const goal = poolGoal(pool.totalBits);
  if (goal < 25_000) return false;
  const options = pollOptions();
  if (options.length === 0) return false;
  // A deleted or moved poll channel must not silently stop the vote forever.
  const candidates = [
    await resolvePoolChannelId(pool.guildId),
    await resolveDropChannelId(pool.guildId),
  ].filter((id): id is string => Boolean(id));
  let channel: Awaited<ReturnType<typeof client.channels.fetch>> | null = null;
  let channelId: string | null = null;
  for (const id of candidates) {
    const found = await client.channels.fetch(id).catch(() => null);
    if (found && POLL_CHANNEL_TYPES.has(found.type) && "send" in found) {
      channel = found;
      channelId = id;
      break;
    }
    if (!warnedChannels.has(id)) {
      warnedChannels.add(id);
      console.warn(`Pool poll channel ${id} is unavailable; trying the next channel.`);
    }
  }
  if (!channel || !channelId) return false;
  const message = await channel.send({ embeds: [pollEmbed(goal, options)] });
  await prisma.serverPool.update({
    where: { guildId: pool.guildId },
    data: {
      pollMessage: `${message.channelId}/${message.id}`,
      pollDay: today,
      pollOptions: JSON.stringify(options),
      pollGoal: goal,
    },
  });
  for (let index = 0; index < options.length; index += 1) {
    const emoji = pollEmoji(index);
    if (emoji) await message.react(emoji).catch(() => undefined);
  }
  return true;
}

async function editPoll(
  client: Client,
  stored: StoredPoll,
  goal: number,
  options: readonly BuffKind[],
  addMissingReactions = false,
): Promise<boolean> {
  const channel = await channelFor(client, stored);
  if (!channel) return false;
  const message = await channel.messages.fetch(stored.messageId).catch(() => null);
  if (!message) return false;
  await message.edit({ embeds: [pollEmbed(goal, options)] });
  if (addMissingReactions) {
    for (let index = 0; index < options.length; index += 1) {
      const emoji = pollEmoji(index);
      if (!emoji || pollReaction(message.reactions.cache, index)) continue;
      await message.react(emoji).catch(() => undefined);
    }
  }
  return true;
}

/** Opens a poll for a server whose pot just crossed the goal, or upgrades the one already open. */
export async function maybeOpenPoolPoll(client: Client, guildId: string, now = new Date()): Promise<boolean> {
  const pool = await prisma.serverPool.findUnique({ where: { guildId } });
  if (!pool) return false;
  const today = now.toISOString().slice(0, 10);
  const stored = storedPoll(pool.pollMessage);
  if (pool.pollDay !== today && stored) await closePoolPoll(client, guildId, stored, null);
  const goal = poolGoal(pool.totalBits);
  if (goal < 25_000) return false;

  if (pool.pollDay === today && stored) {
    const storedGoal = pool.pollGoal ?? 25_000;
    const storedOptions = decodeOptions(pool.pollOptions);
    const desiredOptions = pollOptions();
    // Older deployments opened polls with only the buffs that were not already
    // active. Keep those option numbers so existing reactions and votes stay
    // attached, then append the missing choices and their reactions.
    const missingOptions = desiredOptions.filter((kind) => !storedOptions.includes(kind));
    const optionsChanged =
      storedOptions.length > 0 &&
      storedOptions.every((kind) => desiredOptions.includes(kind)) &&
      missingOptions.length > 0;
    if (goal <= storedGoal && !optionsChanged) return false;
    const options = optionsChanged ? [...storedOptions, ...missingOptions] : storedOptions;
    // A native poll from an older deployment cannot be edited. Replace it with
    // the numbered embed so the wording is actually visible.
    if (options.length > 0 && (await editPoll(client, stored, goal, options, optionsChanged).catch(() => false))) {
      await prisma.serverPool.update({
        where: { guildId },
        data: { pollGoal: goal, pollOptions: JSON.stringify(options) },
      });
      return true;
    }
    await closePoolPoll(client, guildId, stored, null);
  }

  return sendPoll(client, { ...pool, pollMessage: null }, today);
}

/**
 * Read the poll before the midnight roll. The stored message is returned too,
 * so the caller can close it after the roll has already cleared the database.
 */
export async function readPoolPoll(
  client: Client,
  guildId: string,
): Promise<{ winners: BuffKind[]; stored: StoredPoll } | null> {
  const pool = await prisma.serverPool.findUnique({ where: { guildId } });
  const stored = storedPoll(pool?.pollMessage);
  if (!stored || !pool) return null;
  const channel = await channelFor(client, stored);
  if (!channel) return null;
  const message = (await channel.messages.fetch(stored.messageId).catch(() => null)) as Message | null;
  if (!message) return null;

  const options = decodeOptions(pool.pollOptions);
  if (options.length > 0) {
    // Fetch the voters, not just the counts: if removing an old reaction fails
    // because Akira lacks Manage Messages, a player still only gets one vote.
    const voters = await Promise.all(
      options.map(async (_kind, index) => {
        const reaction = pollReaction(message.reactions.cache, index);
        if (!reaction) return [];
        const users = await reaction.users.fetch({ limit: 100 }).catch(() => null);
        return users ? [...users.values()] : [];
      }),
    );
    const seen = new Set<string>();
    const counts = voters.map((users) => {
      let count = 0;
      for (const user of users) {
        if (user.bot || seen.has(user.id)) continue;
        seen.add(user.id);
        count += 1;
      }
      return count;
    });
    return { winners: pollWinnersByKind(options, counts, pollSlots(poolGoal(pool.totalBits))), stored };
  }

  // Legacy native poll from before the numbered embed.
  const poll: Poll | null = message.poll ?? null;
  if (!poll) return null;
  return {
    winners: pollWinners(
      poll.answers.map((answer) => answer.text ?? ""),
      poll.answers.map((answer) => ({ id: answer.id, text: answer.text ?? "", voteCount: answer.voteCount ?? 0 })),
      pollSlots(poolGoal(pool.totalBits)),
    ),
    stored,
  };
}

/** Clear the stored poll once its result has been used. */
export async function forgetPoolPoll(guildId: string): Promise<void> {
  await prisma.serverPool
    .update({ where: { guildId }, data: { pollMessage: null, pollOptions: null, pollGoal: null } })
    .catch(() => undefined);
}

/** Close the message and show what the roll chose, then clear it from the pool. */
export async function closePoolPoll(
  client: Client,
  guildId: string,
  stored: StoredPoll | null,
  result: PoolRollResult | null,
): Promise<void> {
  if (stored) {
    const channel = await channelFor(client, stored).catch(() => null);
    const message = await channel?.messages.fetch(stored.messageId).catch(() => null);
    if (message) {
      if (message.poll) {
        await message.poll.end().catch(() => undefined);
      } else {
        const goal = result?.goal ?? 25_000;
        await message.edit({ embeds: [closedEmbed(goal, result?.buffs ?? [])] }).catch(() => undefined);
        await Promise.all(
          [...message.reactions.cache.values()].map((reaction) => reaction.users.remove(client.user?.id ?? "").catch(() => undefined)),
        );
      }
    }
  }
  await forgetPoolPoll(guildId);
}

/** One vote per player: a new number reaction replaces the previous one. */
export async function handlePoolPollReaction(
  reaction: MessageReaction | PartialMessageReaction,
  userId: string,
): Promise<boolean> {
  let index = -1;
  for (let slot = 0; slot < POLL_ICONS.length; slot += 1) {
    if (pollEmojiMatches(reaction.emoji.name, slot)) {
      index = slot;
      break;
    }
  }
  if (index < 0) return false;
  // Drop grabs also use slot icons; only poll embeds need the database.
  if (!reaction.message.embeds.some((embed) => embed.title?.startsWith("Server pool vote"))) return false;
  const pool = await prisma.serverPool.findFirst({
    where: { pollMessage: { endsWith: `/${reaction.message.id}` } },
  });
  if (!pool || pool.pollDay !== new Date().toISOString().slice(0, 10)) return false;
  const options = decodeOptions(pool.pollOptions);
  if (index >= options.length) return false;
  for (let other = 0; other < options.length; other += 1) {
    if (other === index) continue;
    const previous = pollReaction(reaction.message.reactions.cache, other);
    if (!previous) continue;
    const voters = await previous.users.fetch().catch(() => null);
    if (voters?.has(userId)) await previous.users.remove(userId).catch(() => undefined);
  }
  return true;
}
