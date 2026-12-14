import test from "node:test";
import assert from "node:assert/strict";
import { parseNoticeInline, parseNoticeMarkdown } from "./noticeMarkdown.js";

test("inline markdown covers Discord formatting", () => {
  const nodes = parseNoticeInline("**bold** *italic* ~~gone~~ __under__ ||secret|| `x`");
  const types = nodes.filter((node) => node.type !== "text").map((node) => node.type);
  assert.deepEqual(types, ["strong", "em", "del", "underline", "spoiler", "code"]);
});

test("only safe links are rendered", () => {
  const safe = parseNoticeInline("[Akira](https://example.com)");
  assert.equal(safe[0]?.type, "link");
  assert.equal(safe[0]?.type === "link" && safe[0].href, "https://example.com");

  const unsafe = parseNoticeInline("[bad](javascript:alert(1))");
  assert.equal(unsafe[0]?.type, "text");
  assert.equal(unsafe[0]?.type === "text" && unsafe[0].value, "bad");
});

test("bare links and escaped markers work", () => {
  const nodes = parseNoticeInline("https://example.com/a \\*not italic\\*");
  assert.equal(nodes[0]?.type, "link");
  assert.equal(nodes[1]?.type, "text");
  assert.equal(nodes[1]?.type === "text" && nodes[1].value, " *not italic*");
});

test("block markdown handles headings, lists, quotes and code fences", () => {
  const blocks = parseNoticeMarkdown(
    "# One\n\n- a\n- b\n\n> quoted\n\n```ts\nconst x = 1;\n```\n\n-# small",
  );
  assert.deepEqual(
    blocks.map((block) => block.type),
    ["heading", "list", "quote", "code", "subtext"],
  );
  const list = blocks[1];
  assert.equal(list?.type === "list" && list.ordered, false);
  const code = blocks[3];
  assert.equal(code?.type === "code" && code.language, "ts");
  assert.equal(code?.type === "code" && code.value, "const x = 1;");
});

test("paragraphs keep hard line breaks", () => {
  const blocks = parseNoticeMarkdown("line one\nline two");
  assert.equal(blocks.length, 1);
  const paragraph = blocks[0];
  assert.equal(paragraph?.type, "paragraph");
  const breaks = paragraph?.type === "paragraph" ? paragraph.children.filter((node) => node.type === "break") : [];
  assert.equal(breaks.length, 1);
});
