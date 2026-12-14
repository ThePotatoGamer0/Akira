import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  parseNoticeMarkdown,
  type NoticeBlock,
  type NoticeInline,
} from "../lib/noticeMarkdown.js";

function copyFallback(text: string): boolean {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyFallback(text);
  }
}

function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  async function copy(text: string): Promise<void> {
    if (!(await writeClipboard(text))) return;
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1_600);
  }

  return { copied, copy };
}

function InlineCode(props: { value: string }) {
  const { copied, copy } = useCopyFeedback();
  return (
    <button
      type="button"
      className={`notice-md-inline-code${copied ? " is-copied" : ""}`}
      onClick={() => void copy(props.value)}
      aria-label={copied ? "Copied" : "Tap to copy inline code"}
      title={copied ? "Copied" : "Tap to copy"}
    >
      {props.value}
    </button>
  );
}

function CodeBlock(props: { language: string | null; value: string }) {
  const { copied, copy } = useCopyFeedback();

  return (
    <div className="notice-md-code">
      <div className="notice-md-code__head">
        <span>{props.language ?? "code"}</span>
        <button
          type="button"
          className="notice-md-copy"
          onClick={() => void copy(props.value)}
          aria-label={copied ? "Copied" : "Tap to copy code"}
          title="Tap to copy"
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? (
            <span>Copied</span>
          ) : (
            <>
              <span className="notice-md-copy-label">Copy</span>
              <span className="notice-md-copy-label notice-md-copy-label--touch">Tap to copy</span>
            </>
          )}
        </button>
      </div>
      <pre>
        <code>{props.value}</code>
      </pre>
    </div>
  );
}

function Spoiler(props: { children: NoticeInline[] }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      className={`notice-md-spoiler${revealed ? " is-revealed" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={revealed ? "Spoiler revealed" : "Spoiler, tap to reveal"}
      onClick={() => setRevealed((value) => !value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setRevealed((value) => !value);
        }
      }}
    >
      {renderInline(props.children)}
    </span>
  );
}

function renderInline(nodes: NoticeInline[]) {
  return nodes.map((node, index) => {
    if (node.type === "text") return node.value;
    if (node.type === "break") return <br key={index} />;
    if (node.type === "code") {
      return <InlineCode key={index} value={node.value} />;
    }
    if (node.type === "link") {
      return (
        <a key={index} href={node.href} target="_blank" rel="noopener noreferrer">
          {renderInline(node.children)}
        </a>
      );
    }
    if (node.type === "spoiler") {
      return <Spoiler key={index} children={node.children} />;
    }
    if (node.type === "strong") return <strong key={index}>{renderInline(node.children)}</strong>;
    if (node.type === "em") return <em key={index}>{renderInline(node.children)}</em>;
    if (node.type === "del") return <del key={index}>{renderInline(node.children)}</del>;
    return <u key={index}>{renderInline(node.children)}</u>;
  });
}

function Block({ block }: { block: NoticeBlock }) {
  if (block.type === "heading") {
    if (block.level === 1) return <h1>{renderInline(block.children)}</h1>;
    if (block.level === 2) return <h2>{renderInline(block.children)}</h2>;
    return <h3>{renderInline(block.children)}</h3>;
  }
  if (block.type === "paragraph") return <p>{renderInline(block.children)}</p>;
  if (block.type === "subtext") return <p className="notice-md-subtext">{renderInline(block.children)}</p>;
  if (block.type === "quote") {
    return (
      <blockquote>
        {block.children.map((child, index) => (
          <Block key={index} block={child} />
        ))}
      </blockquote>
    );
  }
  if (block.type === "list") {
    const Tag = block.ordered ? "ol" : "ul";
    return (
      <Tag>
        {block.items.map((item, index) => (
          <li key={index}>{renderInline(item)}</li>
        ))}
      </Tag>
    );
  }
  return <CodeBlock language={block.language} value={block.value} />;
}

export function NoticeMarkdown(props: { source: string }) {
  const blocks = useMemo(() => parseNoticeMarkdown(props.source), [props.source]);
  return (
    <div className="notice-md">
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}
