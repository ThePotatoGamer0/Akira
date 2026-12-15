import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { fetchWithTimeout } from "./fetch-timeout.js";

test("fetchWithTimeout aborts requests that take too long", async () => {
  const server = http.createServer((_req, res) => {
    setTimeout(() => res.end("late"), 5_000).unref();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    await assert.rejects(() =>
      fetchWithTimeout(`http://127.0.0.1:${address.port}/`, {}, 50),
    );
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
