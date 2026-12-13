import { useEffect, useState } from "react";
import { MenuSelect } from "../../components/MenuSelect.js";
import { writeCollectionPrefs } from "../../lib/collectionPrefs.js";
import { COLLECTION_ORDERS, collectionOrder } from "../../lib/collectionView.js";
import { frameLabel, studioFrames } from "../../lib/frames.js";
import type { CollectionStudio, Me } from "../../types/index.js";
import { useToast } from "../../components/Toast.js";

const EMPTY_STUDIO: CollectionStudio = { serverFrame: 0, personalFrame: null, frames: [{ id: 0, name: "Dark" }], tags: [] };

export function CollectionSettings(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  readOnly?: boolean;
  onSaved: () => void;
}) {
  const [studio, setStudio] = useState<CollectionStudio>(EMPTY_STUDIO);
  const [order, setOrder] = useState(collectionOrder(props.me.collectionOrder));
  const [continuous, setContinuous] = useState(props.me.continuousScroll === true);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await props.fetchApi(`/collection/${props.me.id}/studio`);
      if (!res.ok || cancelled) return;
      const json = (await res.json()) as CollectionStudio;
      if (!cancelled) setStudio({ ...json, frames: studioFrames(json.frames) });
    })();
    return () => {
      cancelled = true;
    };
  }, [props.fetchApi, props.me.id]);

  async function patch(body: { collectionOrder?: string; continuousScroll?: boolean }) {
    const key = "collectionOrder" in body ? "order" : "scroll";
    const previous = { collectionOrder: order, continuousScroll: continuous };
    writeCollectionPrefs(props.me.id, body);
    if (props.readOnly) return true;
    setBusy(key);
    const res = await props.fetchApi("/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(null);
    if (res.ok) {
      props.onSaved();
      toast("Saved.", "success");
      return true;
    }
    if (res.status >= 500) return true;
    writeCollectionPrefs(props.me.id, previous);
    toast("Akira couldn't save that.", "error");
    return false;
  }

  async function saveFrame(value: string) {
    if (props.readOnly) {
      toast("She'll keep that frame when she's back.", "info");
      return;
    }
    const frameId = value === "" ? null : Number(value);
    if (frameId !== null && !Number.isInteger(frameId)) return;
    setBusy("frame");
    try {
      const res = await props.fetchApi(`/collection/${props.me.id}/default-frame`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frameId }),
      });
      const json = (await res.json()) as { personalFrame?: number | null; error?: string };
      if (!res.ok) {
        toast(json.error ?? "Akira couldn't save your frame.", "error");
        return;
      }
      setStudio((current) => ({ ...current, personalFrame: json.personalFrame ?? null }));
      toast(frameId === null ? "Your cards use the server frame again." : "Your frame is saved.", "success");
    } catch {
      toast("Akira couldn't save your frame.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <h2 className="page-title">
        <span className="gradient-text">Collection</span>
      </h2>
      <p className="webui-lede">Defaults for how your collection opens and looks.</p>

      <div className="panel">
        <div className="settings-row">
          <span className="settings-label">Your frame</span>
          <MenuSelect
            className="settings-menu"
            label="Your default frame"
            value={studio.personalFrame === null ? "" : String(studio.personalFrame)}
            disabled={busy !== null || props.readOnly}
            options={[
              { value: "", label: `Server frame · ${frameLabel(studio.frames, studio.serverFrame)}` },
              ...studio.frames.map((frame) => ({ value: String(frame.id), label: frame.name })),
            ]}
            onChange={(value) => void saveFrame(value)}
          />
        </div>
        <div className="settings-row">
          <span className="settings-label">Default order</span>
          <MenuSelect
            className="settings-menu"
            label="Default collection order"
            value={order}
            disabled={busy !== null}
            options={COLLECTION_ORDERS.map((option) => ({ value: option.id, label: option.label }))}
            onChange={(value) => {
              const next = collectionOrder(value);
              const previous = order;
              setOrder(next);
              void patch({ collectionOrder: next }).then((saved) => {
                if (!saved) setOrder(previous);
              });
            }}
          />
        </div>
        <div className="settings-row settings-switch">
          <div>
            <span className="settings-label">Continuous scrolling</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={continuous}
            aria-label="Continuous scrolling"
            disabled={busy !== null}
            onClick={() => {
              const next = !continuous;
              setContinuous(next);
              void patch({ continuousScroll: next }).then((saved) => {
                if (!saved) setContinuous(!next);
              });
            }}
          >
            <span />
          </button>
        </div>
      </div>
    </div>
  );
}
