import { SlashCommandBuilder, type Client, type ChatInputCommandInteraction } from "discord.js";
import type { AkiraCommand } from "../../types/commands.js";
import { prisma } from "@akira/core/db/client.js";
import { akiraAddressName } from "@akira/core/utils/akira-address-name.js";
import { icon } from "@akira/core/utils/icons.js";
import { commandPrefix } from "../prefix.js";
import { syncDiscordUsernameForWebUi } from "../sync-webui-username.js";

export const help: AkiraCommand = {
  data: new SlashCommandBuilder().setName("help").setDescription("What Akira can do (overview)"),
  execute: async (interaction: ChatInputCommandInteraction, _client: Client) => {
    await syncDiscordUsernameForWebUi(interaction.user.id, interaction.user.username, interaction.user.avatar);
    const user = await prisma.user.findUnique({ where: { discordId: interaction.user.id } });
    const name = akiraAddressName(user ?? { discordUsername: interaction.user.username });
    await interaction.reply({
      content:
        `**${name}** - Akira collects cards with you. ` +
        `Use \`/drop\` or \`${commandPrefix()}d\` in the drop channel, react with ${icon("slot-1")} ${icon("slot-2")} ${icon("slot-3")} to grab, then \`${commandPrefix()}c\`, \`${commandPrefix()}v\`, \`${commandPrefix()}b\`, and \`/daily\`. ` +
        `Lookup is \`${commandPrefix()}lu\`, cooldowns are \`${commandPrefix()}cd\`, wishlist is \`${commandPrefix()}wl\`, and frames are \`${commandPrefix()}frame\`. ` +
        `Bits go to \`/shop\`, \`/pool\`, \`/milestone\`, and \`/prestige\`. ` +
        `A longer trade is \`${commandPrefix()}mt @friend\`. ` +
        `An admin runs \`${commandPrefix()}set\` in a channel to make that the drop channel. ` +
        "`/wishlist add` DMs you a link when a character shows up in a drop. " +
        `\`${commandPrefix()}cc\` lists characters you still don't have in the series you track. ` +
        "Running `/ping` or `/help` also saves your Discord name so the browser WebUI can find you.",
      ephemeral: true,
    });
  },
};
