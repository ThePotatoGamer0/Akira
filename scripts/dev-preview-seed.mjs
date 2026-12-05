// Local preview only: catalog seed + a signed-in demo player with a handful of cards.
import bcrypt from "bcryptjs";
import { prisma } from "@akira/core/db/client.js";
import { mintCardCode } from "@akira/core/game/codes.js";
import { seedCatalog } from "../src/init/seeder/index.js";

const USERNAME = "preview";
const PASSWORD = "preview";
const DISCORD_ID = "preview-local-0001";
const QUALITIES = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"];

await seedCatalog();

const passwordHash = await bcrypt.hash(PASSWORD, 10);
const user = await prisma.user.upsert({
  where: { discordId: DISCORD_ID },
  create: {
    discordId: DISCORD_ID,
    discordUsername: USERNAME,
    preferredName: "Preview",
    passwordHash,
    bits: 12500,
    isAdmin: false,
  },
  update: {
    discordUsername: USERNAME,
    preferredName: "Preview",
    passwordHash,
    bits: 12500,
  },
});

const variants = await prisma.cardVariant.findMany({
  take: 36,
  orderBy: { id: "asc" },
  select: { id: true },
});

if (variants.length === 0) {
  console.error("No variants after seedCatalog — is input/ present?");
  process.exit(1);
}

await prisma.card.deleteMany({ where: { ownerId: user.id } });

let print = 1;
for (const variant of variants) {
  const id = await mintCardCode(async (code) => Boolean(await prisma.card.findUnique({ where: { id: code } })));
  await prisma.card.create({
    data: {
      id,
      variantId: variant.id,
      assetKey: variant.id,
      frameId: null,
      printNumber: print,
      quality: QUALITIES[print % QUALITIES.length],
      ownerId: user.id,
      dye: print % 9 === 0 ? "pink" : null,
    },
  });
  print += 1;
}

console.log(`Demo user ready: ${USERNAME} / ${PASSWORD} (${variants.length} cards)`);
await prisma.$disconnect();
