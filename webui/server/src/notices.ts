import { prisma } from "./db/client.js";
import { CHANGELOG_NOTICES } from "./changelogs.js";

type SeedNotice = {
  id: string;
  version: number;
  kind: string;
  title: string;
  body: string;
  imageUrl?: string;
  enabled?: boolean;
  publishedAt?: string;
  audience: string;
  priority: number;
  actionRows: unknown;
};

const SEEDS: SeedNotice[] = [
  ...CHANGELOG_NOTICES,
  {
    id: "changelog-1-7-0",
    version: 1,
    kind: "news",
    title: "Akira 1.7.0",
    body:
      "## WebUI update notice\n" +
      "The WebUI now lets you know when a new version is ready. A small pill appears at the top with a **Reload** button.\n\n" +
      "Installed PWAs and tabs left open for a long time will update themselves after a while, so you won't get stuck on an old version.\n" +
      "-# Open **Settings → News** to revisit this or any older update.",
    audience: "existing-users",
    priority: 70,
    publishedAt: "2026-12-15T20:30:00Z",
    actionRows: [
      [{ id: "got-it", text: "Got it", kind: "complete", variant: "primary" }],
      [
        {
          id: "open-news",
          text: "Open News",
          icon: "Newspaper",
          kind: "navigate",
          target: "/settings/news",
        },
      ],
    ],
  },
  {
    id: "whats-new-1-6-2",
    version: 1,
    kind: "news",
    title: "Akira 1.6.2",
    body:
      "## News history\n" +
      "Every changelog and notification now has a permanent home in **Settings → News**.\n\n" +
      "- Missed a modal? Open it again here, newest first.\n" +
      "- Changelogs and tips stay available after you dismiss them.\n\n" +
      "Open **Settings → News** to browse the archive.",
    audience: "existing-users",
    priority: 60,
    publishedAt: "2026-12-14T00:00:00Z",
    actionRows: [
      [
        {
          id: "open-news",
          text: "Open News",
          icon: "Newspaper",
          kind: "navigate",
          target: "/settings/news",
          variant: "primary",
        },
      ],
      [{ id: "not-now", text: "Maybe later", kind: "snooze" }],
    ],
  },
  {
    id: "whats-new-1-6-0",
    version: 1,
    kind: "news",
    title: "Akira 1.6 is here",
    body:
      "Settings has a new home, the economy page is now a live dashboard, and you can sign in with a **passkey**.\n\n" +
      "- **Settings** — appearance, collection, reminders, and account\n" +
      "- **Economy** — live balance, goals, shop, and active effects\n" +
      "- **Account** — review and sign out active sessions\n\n" +
      "[Read the docs](https://docs.akira.potatogamer.uk)\n" +
      "-# More updates soon.",
    audience: "existing-users",
    priority: 50,
    publishedAt: "2026-12-13T22:50:00Z",
    actionRows: [
      [
        {
          id: "open-settings",
          text: "Explore settings",
          icon: "Sparkles",
          kind: "navigate",
          target: "/settings",
          variant: "primary",
        },
      ],
      [
        {
          id: "open-economy",
          text: "Open the economy",
          icon: "ArrowRight",
          kind: "navigate",
          target: "/economy",
        },
      ],
      [{ id: "not-now", text: "Maybe later", kind: "snooze" }],
    ],
  },
  {
    id: "passkey-upsell",
    version: 1,
    kind: "tip",
    title: "Sign in faster",
    imageUrl: "/notice/face-id.json",
    body: "Make next time **one tap**. Add a passkey and sign in with Face ID or your fingerprint.",
    audience: "password-no-passkey",
    priority: 40,
    publishedAt: "2026-12-14T00:00:00Z",
    actionRows: [
      [
        {
          id: "add-passkey",
          text: "Add a passkey",
          icon: "KeyRound",
          kind: "passkey-register",
          variant: "primary",
        },
      ],
      [{ id: "not-now", text: "Not now", kind: "snooze" }],
    ],
  },
  {
    id: "dm-login-help",
    version: 1,
    kind: "help",
    title: "Easier sign-in",
    body: "Want an **easier way** in next time? You can add a passkey or manage your password.",
    audience: "dm-login",
    priority: 30,
    publishedAt: "2026-12-14T00:00:00Z",
    actionRows: [
      [
        {
          id: "add-passkey",
          text: "Add a passkey",
          icon: "Fingerprint",
          kind: "passkey-register",
          when: { hasPasskey: false, supportsPasskey: true },
        },
      ],
      [
        {
          id: "change-password",
          text: "Change password",
          icon: "Lock",
          kind: "password-change",
          when: { hasPassword: true },
        },
      ],
      [
        {
          id: "manage-passkeys",
          text: "Manage passkeys",
          icon: "KeyRound",
          kind: "navigate",
          target: "/settings/account",
          when: { hasPasskey: true },
        },
      ],
    ],
  },
  {
    id: "passkey-launch",
    version: 1,
    kind: "feature",
    title: "Passkeys are here",
    imageUrl: "/notice/face-id.json",
    body: "Akira now supports **passkeys** — sign in with Face ID or your fingerprint next time.",
    audience: "existing-users-no-passkey",
    priority: 20,
    publishedAt: "2026-12-14T00:00:00Z",
    actionRows: [
      [{ id: "add-passkey", text: "Add a passkey", icon: "KeyRound", kind: "passkey-register" }],
      [{ id: "maybe-later", text: "Maybe later", kind: "snooze" }],
    ],
  },
];

/** Idempotent seed for the initial notices. Content is data, not client code. */
export async function seedNotices(): Promise<void> {
  for (const notice of SEEDS) {
    const actionRows = JSON.stringify(notice.actionRows);
    await prisma.notice.upsert({
      where: { id: notice.id },
      create: {
        id: notice.id,
        version: notice.version,
        kind: notice.kind,
        title: notice.title,
        imageUrl: notice.imageUrl ?? null,
        body: notice.body,
        audience: notice.audience,
        priority: notice.priority,
        actionRows,
        enabled: notice.enabled ?? true,
        publishedAt: notice.publishedAt ? new Date(notice.publishedAt) : null,
      },
      update: {
        version: notice.version,
        kind: notice.kind,
        title: notice.title,
        imageUrl: notice.imageUrl ?? null,
        body: notice.body,
        audience: notice.audience,
        priority: notice.priority,
        actionRows,
        publishedAt: notice.publishedAt ? new Date(notice.publishedAt) : null,
      },
    });
  }
}
