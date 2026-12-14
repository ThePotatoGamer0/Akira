import test from "node:test";
import assert from "node:assert/strict";
import {
  EXISTING_USER_CUTOFF,
  actionRowsFor,
  audienceMatches,
  safeImageUrl,
  type NoticeAudienceContext,
} from "./notices.js";

const base: NoticeAudienceContext = {
  authMethod: "password",
  hasPassword: true,
  hasPasskey: false,
  supportsPasskey: true,
  createdAt: new Date(EXISTING_USER_CUTOFF.getTime() - 60_000),
};

test("audiences target the intended login and account states", () => {
  assert.equal(audienceMatches("all", base), true);
  assert.equal(audienceMatches("password-no-passkey", base), true);
  assert.equal(audienceMatches("password-no-passkey", { ...base, hasPasskey: true }), false);
  assert.equal(audienceMatches("password-no-passkey", { ...base, supportsPasskey: false }), false);
  assert.equal(audienceMatches("dm-login", { ...base, authMethod: "discord_dm" }), true);
  assert.equal(audienceMatches("dm-login", base), false);
  assert.equal(audienceMatches("existing-users", base), true);
  assert.equal(audienceMatches("existing-users", { ...base, createdAt: new Date(EXISTING_USER_CUTOFF.getTime() + 60_000) }), false);
  assert.equal(audienceMatches("existing-users-no-passkey", base), true);
  assert.equal(audienceMatches("existing-users-no-passkey", { ...base, hasPasskey: true }), false);
});

test("action rows drop unknown buttons, filtered rows and empty rows", () => {
  const rows = actionRowsFor(
    [
      [
        { id: "keep", text: "Keep", kind: "navigate", target: "/settings" },
        { id: "bad-kind", text: "Bad", kind: "eval" },
        { id: "bad-target", text: "Bad", kind: "navigate", target: "//example.com" },
      ],
      [{ id: "filtered", text: "Hidden", kind: "snooze", when: { hasPasskey: true } }],
      [],
      [{ id: "icon", icon: "Fingerprint", kind: "snooze", ariaLabel: "Later" }],
    ],
    base,
  );
  assert.deepEqual(
    rows.map((row) => row.map((action) => action.id)),
    [["keep"], ["icon"]],
  );
  assert.equal(rows[1]?.[0]?.ariaLabel, "Later");
});

test("icon-only actions need an accessible label and unknown icons are dropped", () => {
  const rows = actionRowsFor(
    [
      [
        { id: "no-label", icon: "Bell", kind: "snooze" },
        { id: "unknown", icon: "NotAnIcon", kind: "snooze", ariaLabel: "Unknown" },
        { id: "text", text: "Text", kind: "snooze" },
      ],
    ],
    base,
  );
  assert.deepEqual(rows.map((row) => row.map((action) => action.id)), [["text"]]);
});

test("image URLs and action targets are constrained", () => {
  assert.equal(safeImageUrl("/notice/a.png"), "/notice/a.png");
  assert.equal(safeImageUrl("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(safeImageUrl("javascript:alert(1)"), null);
  assert.equal(safeImageUrl("//example.com/a.png"), null);
  const rows = actionRowsFor(
    [
      [
        { id: "external", text: "Open", kind: "external", target: "https://example.com" },
        { id: "unsafe", text: "Unsafe", kind: "external", target: "javascript:alert(1)" },
      ],
    ],
    base,
  );
  assert.deepEqual(rows.map((row) => row.map((action) => action.id)), [["external"]]);
});
