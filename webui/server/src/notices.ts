import { prisma } from "./db/client.js";

type SeedNotice = {
  id: string;
  version: number;
  kind: string;
  body: string;
  audience: string;
  priority: number;
  actionRows: unknown;
};

const SEEDS: SeedNotice[] = [
  {
    id: "passkey-upsell",
    version: 1,
    kind: "tip",
    body: "Make next time one tap. Add a passkey and sign in with Face ID or your fingerprint.",
    audience: "password-no-passkey",
    priority: 30,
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
    body: "Want an easier way in next time? You can add a passkey or manage your password.",
    audience: "dm-login",
    priority: 20,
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
    body: "Akira now supports passkeys — sign in with Face ID or your fingerprint next time.",
    audience: "existing-users-no-passkey",
    priority: 10,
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
        body: notice.body,
        audience: notice.audience,
        priority: notice.priority,
        actionRows,
      },
      update: {
        version: notice.version,
        kind: notice.kind,
        body: notice.body,
        audience: notice.audience,
        priority: notice.priority,
        actionRows,
        enabled: true,
      },
    });
  }
}
