import fs from "node:fs";
import { AttachmentBuilder } from "discord.js";
import { dropAnnouncement } from "@akira/core/game/display.js";
import { ensureCardImage, visualKind } from "@akira/core/game/compose.js";
import type { PresentedSlot } from "@akira/core/game/drops.js";
import { renderDropStripFromStills } from "@akira/core/renderer/drop-strip.js";

export async function renderDropStripBuffer(slots: PresentedSlot[]): Promise<{ data: Buffer; animated: boolean }> {
  const cards = await Promise.all(slots.map(async (slot) => {
    const imagePath = await ensureCardImage({
      variantId: slot.variantId,
      seriesSlug: slot.seriesSlug,
      characterSlug: slot.characterSlug,
      imageFile: slot.imageFile,
      characterName: slot.characterName,
      seriesName: slot.seriesName,
      frameId: slot.frameId,
      printNumber: null,
      dye: null,
      kind: "normal",
    });
    return { image: fs.readFileSync(imagePath), shiny: visualKind(slot.quality, null) === "shiny" };
  }));
  return renderDropStripFromStills(cards);
}

export function dropMessageFromStrip(input: {
  dropperDiscordId: string;
  slots: PresentedSlot[];
  strip: Buffer;
  animated: boolean;
  dropperWishlistNames?: string[] | undefined;
}) {
  const name = input.animated ? "drop.gif" : "drop.png";
  const announcement = dropAnnouncement(
    input.dropperDiscordId,
    input.slots.length,
    input.dropperWishlistNames ?? [],
  );
  return {
    content: announcement,
    embeds: [],
    files: [new AttachmentBuilder(input.strip, { name })],
  };
}

export async function renderDropMessage(input: {
  dropperDiscordId: string;
  slots: PresentedSlot[];
  dropperWishlistNames?: string[] | undefined;
}) {
  const strip = await renderDropStripBuffer(input.slots);
  return dropMessageFromStrip({
    dropperDiscordId: input.dropperDiscordId,
    slots: input.slots,
    strip: strip.data,
    animated: strip.animated,
    ...(input.dropperWishlistNames ? { dropperWishlistNames: input.dropperWishlistNames } : {}),
  });
}
