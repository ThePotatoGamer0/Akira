import { useEffect, useState } from "react";
import { ChevronRight, Newspaper } from "lucide-react";
import { NoticeModal } from "../../components/NoticeModal.js";
import { useToast } from "../../components/Toast.js";
import type { Notice } from "../../types/index.js";

function when(value: string | undefined): string {
  if (!value) return "Unknown date";
  try {
    return new Date(value).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "Unknown date";
  }
}

function summary(body: string): string {
  const plain = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[#>*_~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 150 ? `${plain.slice(0, 147)}…` : plain;
}

export function NewsSettings(props: {
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
}) {
  const toast = useToast();
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [open, setOpen] = useState<Notice | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await props.fetchApi("/notices/history").catch(() => null);
      if (cancelled) return;
      if (!res?.ok) {
        toast("Akira couldn't load the news history.", "error");
        setNotices([]);
        return;
      }
      const body = (await res.json().catch(() => null)) as { notices?: Notice[] } | null;
      if (!cancelled) setNotices(body?.notices ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [props.fetchApi, toast]);

  return (
    <div className="settings-news">
      <div className="panel">
        <h2>
          <Newspaper size={17} aria-hidden="true" /> <span className="gradient-text">News</span>
        </h2>
        <p className="settings-hint">Every Akira changelog and notification, newest first.</p>

        {notices === null ? (
          <p className="settings-hint" role="status">
            Loading news…
          </p>
        ) : notices.length === 0 ? (
          <p className="settings-hint">Nothing has been posted yet.</p>
        ) : (
          <ol className="notice-history">
            {notices.map((notice) => (
              <li key={`${notice.id}:${notice.version}`}>
                <button type="button" className="notice-history__row" onClick={() => setOpen(notice)}>
                  <span className={`notice-history__kind${notice.kind === "news" ? " is-news" : ""}`}>
                    {notice.kind === "news" ? "Changelog" : notice.kind}
                  </span>
                  <span className="notice-history__copy">
                    <strong>{notice.title ?? summary(notice.body).slice(0, 60)}</strong>
                    <span>
                      {when(notice.publishedAt)} · {summary(notice.body)}
                    </span>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      {open ? (
        <NoticeModal
          notice={open}
          mode="history"
          onClose={() => setOpen(null)}
          onDismiss={() => setOpen(null)}
          onAction={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}
