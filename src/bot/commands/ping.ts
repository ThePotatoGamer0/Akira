import { SlashCommandBuilder, type Client, type ChatInputCommandInteraction } from "discord.js";
import type { AkiraCommand } from "../../types/commands.js";
import { prisma } from "@akira/core/db/client.js";
import { akiraAddressName } from "@akira/core/utils/akira-address-name.js";
import { BOT_VERSION } from "../../version.js";
import { syncDiscordUsernameForWebUi } from "../sync-webui-username.js";

export const ping: AkiraCommand = {
  data: new SlashCommandBuilder().setName("ping").setDescription("Check if Akira is here"),
  execute: async (interaction: ChatInputCommandInteraction, _client: Client) => {
    await syncDiscordUsernameForWebUi(interaction.user.id, interaction.user.username, interaction.user.avatar);
    const user = await prisma.user.findUnique({ where: { discordId: interaction.user.id } });
    const name = akiraAddressName(user ?? { discordUsername: interaction.user.username });
    await interaction.reply({
      content: `Akira's here, ${name}! Pong. Running version **${BOT_VERSION}**.`,
      ephemeral: true,
    });
  },
};
