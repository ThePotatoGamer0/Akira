export type NoticeInline =
  | { type: "text"; value: string }
  | { type: "strong"; children: NoticeInline[] }
  | { type: "em"; children: NoticeInline[] }
  | { type: "del"; children: NoticeInline[] }
  | { type: "underline"; children: NoticeInline[] }
  | { type: "spoiler"; children: NoticeInline[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: NoticeInline[] }
  | { type: "break" };

export type NoticeBlock =
  | { type: "heading"; level: 1 | 2 | 3; children: NoticeInline[] }
  | { type: "paragraph"; children: NoticeInline[] }
  | { type: "quote"; children: NoticeBlock[] }
  | { type: "list"; ordered: boolean; items: NoticeInline[][] }
  | { type: "code"; language: string | null; value: string }
  | { type: "subtext"; children: NoticeInline[] };

const FENCE = /^(```|~~~)\s*([a-zA-Z0-9_+-]*)\s*$/;
const HEADING = /^(#{1,3})\s+(.+)$/;
const SUBTEXT = /^-#\s+(.+)$/;
const QUOTE = /^>\s?(.*)$/;
const LIST_ITEM = /^\s*([-*+]|\d+\.)\s+(.*)$/;

function safeHref(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:" ? raw : null;
  } catch {
    return null;
  }
}

function trimUrl(value: string): string {
  return value.replace(/[),.!?;:]+$/g, "");
}

/** Parse Discord-flavoured inline markdown into a small safe AST. */
export function parseNoticeInline(source: string): NoticeInline[] {
  const nodes: NoticeInline[] = [];
  let text = "";
  let i = 0;
  const flush = () => {
    if (text) nodes.push({ type: "text", value: text });
    text = "";
  };

  while (i < source.length) {
    const rest = source.slice(i);

    if (source[i] === "\\" && i + 1 < source.length) {
      text += source[i + 1];
      i += 2;
      continue;
    }

    if (source[i] === "`") {
      const run = /^`+/.exec(rest)?.[0] ?? "`";
      const close = rest.indexOf(run, run.length);
      if (close > -1) {
        flush();
        nodes.push({ type: "code", value: rest.slice(run.length, close) });
        i += close + run.length;
        continue;
      }
    }

    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
    if (link) {
      flush();
      const href = safeHref(link[2] ?? "");
      if (href) nodes.push({ type: "link", href, children: parseNoticeInline(link[1] ?? "") });
      else nodes.push({ type: "text", value: link[1] ?? "" });
      i += link[0].length;
      continue;
    }

    const bare = /^https?:\/\/[^\s<]+/.exec(rest);
    if (bare) {
      const raw = trimUrl(bare[0]);
      const href = safeHref(raw);
      if (href) {
        flush();
        nodes.push({ type: "link", href, children: [{ type: "text", value: raw }] });
        i += raw.length;
        continue;
      }
    }

    if (rest.startsWith("***")) {
      const close = rest.indexOf("***", 3);
      if (close > -1) {
        flush();
        nodes.push({
          type: "strong",
          children: [{ type: "em", children: parseNoticeInline(rest.slice(3, close)) }],
        });
        i += close + 3;
        continue;
      }
    }

    const delimiters: Array<[string, NoticeInline["type"]]> = [
      ["**", "strong"],
      ["__", "underline"],
      ["~~", "del"],
      ["||", "spoiler"],
      ["*", "em"],
      ["_", "em"],
    ];
    let matched = false;
    for (const [delimiter, type] of delimiters) {
      if (!rest.startsWith(delimiter)) continue;
      const close = rest.indexOf(delimiter, delimiter.length);
      if (close <= delimiter.length) continue;
      const inner = rest.slice(delimiter.length, close);
      if (!inner.trim()) continue;
      flush();
      const children = parseNoticeInline(inner);
      if (type === "strong") nodes.push({ type: "strong", children });
      else if (type === "underline") nodes.push({ type: "underline", children });
      else if (type === "del") nodes.push({ type: "del", children });
      else if (type === "spoiler") nodes.push({ type: "spoiler", children });
      else nodes.push({ type: "em", children });
      i += close + delimiter.length;
      matched = true;
      break;
    }
    if (matched) continue;

    if (source[i] === "\n") {
      flush();
      nodes.push({ type: "break" });
      i += 1;
      continue;
    }

    text += source[i];
    i += 1;
  }
  flush();
  return nodes;
}

function startsBlock(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || SUBTEXT.test(line) || QUOTE.test(line) || LIST_ITEM.test(line);
}

/** Parse the notice body. Only the line-level constructs Discord supports are included. */
export function parseNoticeMarkdown(source: string): NoticeBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: NoticeBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1] ?? "```";
      const language = fence[2] || null;
      const code: string[] = [];
      i += 1;
      while (i < lines.length && lines[i]?.trim() !== marker) {
        code.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", language, value: code.join("\n") });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: Math.min(3, heading[1]?.length ?? 1) as 1 | 2 | 3,
        children: parseNoticeInline(heading[2] ?? ""),
      });
      i += 1;
      continue;
    }

    const subtext = SUBTEXT.exec(line);
    if (subtext) {
      blocks.push({ type: "subtext", children: parseNoticeInline(subtext[1] ?? "") });
      i += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length) {
        const match = QUOTE.exec(lines[i] ?? "");
        if (!match) break;
        quoted.push(match[1] ?? "");
        i += 1;
      }
      blocks.push({ type: "quote", children: parseNoticeMarkdown(quoted.join("\n")) });
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item) {
      const ordered = /\d+\./.test(item[1] ?? "");
      const items: NoticeInline[][] = [];
      while (i < lines.length) {
        const match = LIST_ITEM.exec(lines[i] ?? "");
        if (!match || /\d+\./.test(match[1] ?? "") !== ordered) break;
        items.push(parseNoticeInline(match[2] ?? ""));
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paragraph: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i] ?? "";
      if (!next.trim() || startsBlock(next)) break;
      paragraph.push(next);
      i += 1;
    }
    blocks.push({ type: "paragraph", children: parseNoticeInline(paragraph.join("\n")) });
  }

  return blocks;
}
