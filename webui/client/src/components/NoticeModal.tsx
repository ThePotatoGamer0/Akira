import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ScanFace, X } from "lucide-react";
import { DEFAULT_NOTICE_VIDEO, NoticeMedia } from "./NoticeMedia.js";
import { NoticeMarkdown } from "./NoticeMarkdown.js";
import { noticeIcon } from "../lib/noticeIcons.js";
import type { Notice, NoticeAction } from "../types/index.js";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function actionVariant(action: NoticeAction, fallback: boolean): NoticeAction["variant"] {
  return action.variant ?? (fallback ? "primary" : "secondary");
}

export function NoticeModal(props: {
  notice: Notice;
  mode?: "live" | "history";
  onClose: () => void;
  onDismiss: () => void;
  onAction: (action: NoticeAction) => void;
}) {
  const history = props.mode === "history";
  const card = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const [mediaFailed, setMediaFailed] = useState(false);
  const bodyId = useId();
  const titleId = useId();
  const close = useRef(props.onClose);
  close.current = props.onClose;

  useEffect(() => {
    restore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMediaFailed(false);
    const first = closeButton.current ?? card.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && (history || props.notice.dismissible)) {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...(card.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      restore.current?.focus();
    };
  }, [history, props.notice.id, props.notice.dismissible]);

  const rows = props.notice.actionRows;
  const explicitPrimary = rows.flat().find((action) => action.variant === "primary");
  const primary = explicitPrimary ?? rows.find((row) => row.length > 0)?.[0];

  return createPortal(
    <div className="notice-modal" role="presentation">
      <div
        ref={card}
        className={`notice-modal__card${mediaFailed ? " notice-modal__card--no-image" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={props.notice.title ? titleId : bodyId}
        aria-describedby={bodyId}
      >
        {history || props.notice.dismissible ? (
          <button
            ref={closeButton}
            type="button"
            className="notice-modal__close"
            aria-label="Close notice"
            onClick={props.onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        ) : null}

        {mediaFailed ? (
          <div className="notice-modal__hero" aria-hidden="true">
            <span className="notice-modal__hero-ring" />
            <ScanFace size={64} strokeWidth={1.4} />
          </div>
        ) : (
          <NoticeMedia
            key={`${props.notice.id}:${props.notice.imageUrl ?? DEFAULT_NOTICE_VIDEO}`}
            url={props.notice.imageUrl ?? DEFAULT_NOTICE_VIDEO}
            alt={props.notice.imageAlt}
            onFailure={() => setMediaFailed(true)}
          />
        )}

        <div className="notice-modal__body">
          {props.notice.title ? <h2 id={titleId}>{props.notice.title}</h2> : null}
          <div id={bodyId}>
            <NoticeMarkdown source={props.notice.body} />
          </div>
        </div>

        <div className={`notice-modal__footer${history ? " notice-modal__footer--history" : ""}`}>
          {rows.map((row, rowIndex) => (
            <div className="notice-actions" key={rowIndex}>
              {row.map((action) => {
                const Icon = noticeIcon(action.icon);
                const variant = actionVariant(action, action === primary);
                return (
                  <button
                    key={action.id}
                    type="button"
                    className={`notice-action notice-action--${variant}${action.text ? "" : " notice-action--icon"}`}
                    aria-label={action.ariaLabel}
                    disabled={history}
                    onClick={() => props.onAction(action)}
                  >
                    {Icon ? <Icon size={18} aria-hidden="true" /> : null}
                    {action.text ? <span>{action.text}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
          {!history && props.notice.dismissible ? (
            <button type="button" className="notice-modal__dismiss" onClick={props.onDismiss}>
              Don’t show again
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
