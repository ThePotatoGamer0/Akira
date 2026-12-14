import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Client,
} from "discord.js";
import { setUpdatesChannel } from "@akira/core/game/drops.js";
import type { AkiraCommand } from "../../types/commands.js";
import { syncChangelogsForGuild } from "../changelog-posts.js";

const UPDATES_CHANNEL_TYPES = new Set<ChannelType>([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

export const updates: AkiraCommand = {
  data: new SlashCommandBuilder()
    .setName("updates")
    .setDescription("Choose where Akira posts changelogs (admin only)")
    .addSubcommand((sub) =>
      sub
        .setName("channel")
        .setDescription("Choose the #updates channel for changelogs")
        .addChannelOption((option) =>
          option.setName("channel").setDescription("The channel for changelogs").setRequired(true),
        ),
    )
    .addSubcommand((sub) => sub.setName("off").setDescription("Stop posting changelogs in this server")),
  execute: async (interaction: ChatInputCommandInteraction, client: Client) => {
    if (!interaction.guildId) {
      await interaction.reply({ content: "Akira only posts changelogs inside a server.", ephemeral: true });
      return;
    }
    if (!(interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false)) {
      await interaction.reply({ content: "Only a server admin can choose the updates channel.", ephemeral: true });
      return;
    }
    if (interaction.options.getSubcommand() === "off") {
      await setUpdatesChannel(interaction.guildId, null);
      await interaction.reply({ content: "Changelog posts are off for this server." });
      return;
    }
    const channel = interaction.options.getChannel("channel", true);
    const fetched = await client.channels.fetch(channel.id).catch(() => null);
    if (
      !fetched ||
      !UPDATES_CHANNEL_TYPES.has(fetched.type) ||
      !("guildId" in fetched) ||
      fetched.guildId !== interaction.guildId
    ) {
      await interaction.reply({ content: "Akira can only post changelogs in a text or announcement channel here." });
      return;
    }
    const me = fetched.guild.members.me ?? (await fetched.guild.members.fetchMe());
    const perms = fetched.permissionsFor(me);
    const needed = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.ReadMessageHistory,
    ];
    if (!perms?.has(needed)) {
      await interaction.reply({
        content: "Akira needs to view this channel, send messages and embeds, and read history.",
      });
      return;
    }
    await setUpdatesChannel(interaction.guildId, fetched.id);
    await interaction.reply({
      content: `Changelogs will be posted in <#${fetched.id}>.`,
      allowedMentions: { parse: [] },
    });
    void syncChangelogsForGuild(client, interaction.guildId).catch((err) =>
      console.error("Changelog post failed.", err),
    );
  },
};
