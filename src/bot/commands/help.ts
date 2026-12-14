import {
  ActionRowBuilder,
  EmbedBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ChatInputCommandInteraction,
  type Client,
  type StringSelectMenuInteraction,
} from "discord.js";
import { prisma } from "@akira/core/db/client.js";
import { akiraAddressName } from "@akira/core/utils/akira-address-name.js";
import { icon } from "@akira/core/utils/icons.js";
import { commandPrefix } from "../prefix.js";
import { syncDiscordUsernameForWebUi } from "../sync-webui-username.js";
import type { AkiraCommand } from "../../types/commands.js";

type HelpPage = {
  id: string;
  label: string;
  /** One-sentence summary under the title. */
  summary: string;
  lines: string[];
};

/** Shortcuts shown on a page. */
function shortcuts(names: string[]): string {
  return names.map((name) => `\`${commandPrefix()}${name}\``).join(", ");
}

/** Card-grab reactions in order, read from the icon set so they match the drop message. */
function slotIcons(): string {
  return `${icon("slot-1")} ${icon("slot-2")} ${icon("slot-3")}`;
}

function pages(): HelpPage[] {
  return [
    {
      id: "start",
      label: "Quick Start",
      summary: "Akira collects cards with you.",
      lines: [
        `Use \`/drop\` in the drop channel. React with ${slotIcons()} to grab a card.`,
        `Then check what you got with \`${commandPrefix()}c\`, \`${commandPrefix()}v\`, and \`${commandPrefix()}b\`, and claim your bits with \`/daily\`.`,
        "**Want to keep a card?** Frames, tags, and dyes live on the other pages.",
        "**Want more cards?** Trade, burn duplicates for bits, and spend bits in the shop or pool.",
        "",
        "Use the menu below to open a page.",
      ],
    },
    {
      id: "cards",
      label: "Cards",
      summary: "What you pull, where to look at it, and how to burn it.",
      lines: [
        "`/drop` — drop cards for the channel. 2-minute grab window.",
        "`/collection` — see what someone owns. Filter by series, tag, or quality.",
        "`/view` — inspect one card by its code.",
        "`/lookup` — search the catalog by character or series.",
        "`/burn` — turn one card into bits.",
        "`/multiburn` — burn every card on one of your tags at once.",
        "`/frame` — set a card's frame, or this server's default.",
        "",
        `Shortcuts: ${shortcuts(["c", "col", "v", "lu", "search", "find", "b", "mb", "frame"])}`,
      ],
    },
    {
      id: "timers",
      label: "Timers",
      summary: "Cooldowns, daily bits, and reminders.",
      lines: [
        "`/cooldowns` — drop, grab, and daily timers.",
        "`/daily` — claim today's bits.",
        "`/reminders` — toggle a ping when a cooldown ends.",
        "`/compensate` — claim bits if Akira was down.",
        "",
        `Shortcuts: ${shortcuts(["cd", "timers", "rm", "remind"])}`,
      ],
    },
    {
      id: "wishlist",
      label: "Wishlist",
      summary: "Get a DM when a character you want shows up.",
      lines: [
        "`/wishlist add` — watch a character. Akira DMs you a link when they drop.",
        "`/wishlist remove` — stop watching.",
        "`/wishlist show` — everything you are watching.",
        "`/cc` — characters you still don't have in the series you track.",
        "",
        `Shortcuts: ${shortcuts(["wl", "wa", "wish", "wishadd", "wr", "wishremove"])}`,
      ],
    },
    {
      id: "trading",
      label: "Trading",
      summary: "Hand cards to other players or trade them.",
      lines: [
        "`/give` — offer one of your cards to another player.",
        "`/trade` — offer one of your cards for one of theirs.",
        "`/multitrade` — trade several cards and bits at once.",
        "",
        `Shortcuts: ${shortcuts(["g", "mt"])}`,
      ],
    },
    {
      id: "bits",
      label: "Bits",
      summary: "Spend what you earn on buffs.",
      lines: [
        "`/shop` — personal buffs: changes to how drops work for you.",
        "`/inventory` — see your active buffs.",
        "`/pool` — the server pot. Spend bits tonight for everyone.",
        "`/milestone` — the server-wide bar. First stage is 250 bits, then each doubles.",
        "`/prestige` — reset the milestone cycle and keep permanents past tier 5.",
        "",
        `Shortcuts: ${shortcuts(["is", "itemshop", "i", "inv", "items"])}`,
      ],
    },
    {
      id: "tags",
      label: "Tags",
      summary: "Group your cards with emoji labels.",
      lines: [
        "`/tagcreate` — create a tag with an emoji.",
        "`/tag` — put one of your tags on cards.",
        "`/untag` — take the tag off cards you own.",
        "`/taglist` — see someone's tags.",
        "`/tagdelete` — delete one of your tags.",
        "",
        `Shortcuts: ${shortcuts(["tc", "ta", "tagadd", "t", "ut", "tl", "tags", "td", "tr", "tagremove"])}`,
      ],
    },
    {
      id: "players",
      label: "Players",
      summary: "Look up a player, or check she is still here.",
      lines: [
        "`/userinfo` — bits, cards, and prestige level.",
        "`/ping` — check if Akira is here.",
        "",
        `Shortcuts: ${shortcuts(["ui", "whois"])}`,
      ],
    },
    {
      id: "admin",
      label: "Admin",
      summary: "Server setup and maintenance.",
      lines: [
        "`/set` — choose this channel as the place Akira drops cards.",
        "`/updates channel` — choose where Akira posts changelogs. `/updates off` stops them.",
        "`/refresh` — pause Akira, redraw every cached card, and bring her back.",
        "`/farm` — pause Akira and redraw the cache on your PC.",
        "",
        "`/set` and `/updates channel` need an admin. The others are for the person hosting Akira.",
      ],
    },
  ];
}

function embedFor(page: HelpPage, name: string): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(`Akira — ${page.label}`)
    .setDescription(`**${name}**, ${page.summary}\n\n${page.lines.join("\n")}`.trim())
    .setColor(0x9b6bff)
    .setFooter({ text: "Pick a page in the menu below" });
}

function menuFor(userId: string, current: string): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`help:page:${userId}`)
      .setPlaceholder("Choose a page")
      .addOptions(
        pages().map((page) => ({
          label: page.label,
          value: page.id,
          description: page.summary.slice(0, 100),
          default: page.id === current,
        })),
      ),
  );
}

function payloadFor(pageId: string, userId: string, name: string) {
  const all = pages();
  const page = all.find((p) => p.id === pageId) ?? all[0]!;
  return { embeds: [embedFor(page, name)], components: [menuFor(userId, page.id)] };
}

async function displayNameFor(userId: string, username: string): Promise<string> {
  const user = await prisma.user.findUnique({ where: { discordId: userId } });
  return akiraAddressName(user ?? { discordUsername: username });
}

export const help: AkiraCommand = {
  data: new SlashCommandBuilder().setName("help").setDescription("What Akira can do"),
  execute: async (interaction: ChatInputCommandInteraction, _client: Client) => {
    await syncDiscordUsernameForWebUi(
      interaction.user.id,
      interaction.user.username,
      interaction.user.avatar,
    );
    const name = await displayNameFor(interaction.user.id, interaction.user.username);
    await interaction.reply({ ...payloadFor("start", interaction.user.id, name), ephemeral: true });
  },
};

export async function handleHelpSelect(interaction: StringSelectMenuInteraction): Promise<boolean> {
  const match = /^help:page:(\d+)$/.exec(interaction.customId);
  if (!match) return false;
  if (interaction.user.id !== match[1]) {
    await interaction.reply({ content: "Run `/help` to open your own menu.", ephemeral: true });
    return true;
  }
  const name = await displayNameFor(interaction.user.id, interaction.user.username);
  await interaction.update(payloadFor(interaction.values[0] ?? "start", interaction.user.id, name));
  return true;
}
