import assert from "node:assert/strict";
import test from "node:test";
import { browserLabel, debugFileName, osLabel, redact, truncateText } from "./debugInfo.js";

test("browser labels read the common WebUI engines", () => {
  assert.equal(
    browserLabel("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"),
    "Edge 131.0.0.0",
  );
  assert.equal(
    browserLabel("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1"),
    "Safari 18.1",
  );
  assert.equal(
    browserLabel("Mozilla/5.0 (iPhone) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"),
    "Chrome iOS 131.0.6778.73",
  );
});

test("OS labels separate iPadOS from macOS and identify Android", () => {
  assert.equal(osLabel("Mozilla/5.0 (iPhone) Mobile/15E148", "iPhone", 5), "iOS / iPadOS");
  assert.equal(osLabel("Mozilla/5.0 (Macintosh) Version/18.1 Safari/605.1.15", "MacIntel", 5), "iPadOS");
  assert.equal(
    osLabel("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36", "Linux armv8l", 5),
    "Android 15",
  );
});

test("redaction removes secrets without touching player ids", () => {
  const safe = redact({
    id: "player-1",
    discordUsername: "james",
    passwordHash: "yes",
    session: "secret",
    nested: { token: "abc", visible: true },
    rows: [{ authorization: "Bearer x", ok: 1 }],
  });
  assert.deepEqual(safe, {
    id: "player-1",
    discordUsername: "james",
    passwordHash: "[redacted]",
    session: "[redacted]",
    nested: { token: "[redacted]", visible: true },
    rows: [{ authorization: "[redacted]", ok: 1 }],
  });
});

test("long response bodies are capped with an explicit marker", () => {
  assert.deepEqual(truncateText("abc", 3), { text: "abc", truncated: false });
  assert.deepEqual(truncateText("abcdef", 3), { text: "abc\n…[truncated]", truncated: true });
});

test("debug filenames are timestamped and safe on every OS", () => {
  assert.equal(
    debugFileName("1.5.2", new Date("2026-12-13T12:34:56.000Z")),
    "akira-debug-1.5.2-2026-12-13-123456Z.json",
  );
});
