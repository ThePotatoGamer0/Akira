import {
  EmbedBuilder,
  SlashCommandBuilder,
  type Client,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { AkiraCommand } from "../../types/commands.js";
import { BOT_BUILD_TIME, BOT_GIT_COMMIT, BOT_VERSION } from "../../version.js";
import { syncDiscordUsernameForWebUi } from "../sync-webui-username.js";

export const ping: AkiraCommand = {
  data: new SlashCommandBuilder().setName("ping").setDescription("Check if Akira is here"),
  execute: async (interaction: ChatInputCommandInteraction, _client: Client) => {
    await syncDiscordUsernameForWebUi(interaction.user.id, interaction.user.username, interaction.user.avatar);
    const embed = new EmbedBuilder()
      .setTitle("Akira Info")
      .setColor(0x9b6bff)
      .addFields(
        { name: "Version", value: BOT_VERSION },
        { name: "Build Time", value: BOT_BUILD_TIME },
        { name: "Git Commit", value: BOT_GIT_COMMIT },
      );
    await interaction.reply({ content: "Pong!", embeds: [embed], ephemeral: true });
  },
};
