import { ChannelType, EmbedBuilder, type Client } from "discord.js";
import { prisma } from "@akira/core/db/client.js";
import { resolveUpdatesChannelId } from "@akira/core/game/drops.js";

const MARKER_PREFIX = "Akira changelog";
const SWEEP_MS = 60 * 1000;

function marker(id: string, version: number): string {
  return `${MARKER_PREFIX} · ${id} · v${version}`;
}

function changelogEmbed(notice: {
  id: string;
  version: number;
  title: string | null;
  body: string;
  publishedAt: Date | null;
  createdAt: Date;
}): EmbedBuilder {
  const body = notice.body.length > 4096 ? `${notice.body.slice(0, 4095)}…` : notice.body;
  return new EmbedBuilder()
    .setTitle((notice.title ?? "Akira changelog").slice(0, 256))
    .setDescription(body)
    .setColor(0x9b6bff)
    .setFooter({ text: marker(notice.id, notice.version) })
    .setTimestamp(notice.publishedAt ?? notice.createdAt);
}

async function sentMarkers(client: Client, channelId: string) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (
    !channel ||
    (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) ||
    !("messages" in channel)
  ) {
    return null;
  }
  const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
  if (!messages) return null;
  const markers = new Set<string>();
  for (const message of messages.values()) {
    if (client.user && message.author.id !== client.user.id) continue;
    for (const embed of message.embeds) {
      const text = embed.footer?.text;
      if (text?.startsWith(MARKER_PREFIX)) markers.add(text);
    }
  }
  return { channel, markers };
}

/** Post every enabled changelog this server has not already received. */
export async function syncChangelogsForGuild(client: Client, guildId: string): Promise<void> {
  const channelId = await resolveUpdatesChannelId(guildId);
  if (!channelId) return;
  const sent = await sentMarkers(client, channelId);
  if (!sent) return;
  const now = new Date();
  const notices = await prisma.notice.findMany({
    where: {
      enabled: true,
      kind: "news",
      OR: [{ publishedAt: null }, { publishedAt: { lte: now } }],
    },
    orderBy: [{ publishedAt: "asc" }, { createdAt: "asc" }],
  });
  for (const notice of notices) {
    const key = marker(notice.id, notice.version);
    if (sent.markers.has(key)) continue;
    try {
      await sent.channel.send({ embeds: [changelogEmbed(notice)] });
      sent.markers.add(key);
    } catch (err) {
      console.error(`Changelog post failed for ${guildId}.`, err);
      return;
    }
  }
}

let running = false;

export async function syncChangelogs(client: Client): Promise<void> {
  if (running) return;
  running = true;
  try {
    const guilds = await prisma.guildConfig.findMany({
      where: { updatesChannelId: { not: null } },
      select: { guildId: true },
    });
    for (const guild of guilds) {
      await syncChangelogsForGuild(client, guild.guildId).catch((err) =>
        console.error(`Changelog sync failed for ${guild.guildId}.`, err),
      );
    }
  } finally {
    running = false;
  }
}

export function startChangelogSchedule(client: Client): void {
  void syncChangelogs(client).catch((err) => console.error("Changelog sync failed.", err));
  const timer = setInterval(() => {
    void syncChangelogs(client).catch((err) => console.error("Changelog sync failed.", err));
  }, SWEEP_MS);
  timer.unref?.();
}
