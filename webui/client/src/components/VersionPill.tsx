import { useVersionMismatch } from "../hooks/useVersionMismatch.js";

export function VersionPill() {
  const { notice, dismiss } = useVersionMismatch();
  if (!notice) return null;

  const newer = notice.kind === "api-newer";
  return (
    <div
      className={`version-pill${newer ? " version-pill--reload" : " version-pill--old"}`}
      role="status"
      aria-live="polite"
    >
      <span className="version-pill__dot" aria-hidden="true" />
      <span className="version-pill__text">
        {newer ? (
          <>
            A new version of Akira is ready (<strong>v{notice.apiVersion}</strong> on the server; this page is{" "}
            <strong>v{notice.clientVersion}</strong>). Reload to update the site.
          </>
        ) : (
          <>
            The Akira server is running <strong>v{notice.apiVersion}</strong>, older than this page (
            <strong>v{notice.clientVersion}</strong>). Some things may misbehave until the server is updated.
          </>
        )}
      </span>
      {newer ? (
        <button type="button" className="version-pill__action" onClick={() => window.location.reload()}>
          Reload
        </button>
      ) : null}
      <button type="button" className="version-pill__close" aria-label="Dismiss version notice" onClick={dismiss}>
        ×
      </button>
    </div>
  );
}
