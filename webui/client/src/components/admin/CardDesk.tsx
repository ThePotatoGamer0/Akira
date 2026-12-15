import { useEffect, useRef, useState } from "react";
import { apiUrl } from "../../hooks/useAuth.js";
import { CollectionGrid } from "../collection/CollectionGrid.js";
import { ConfirmPop } from "../ConfirmPop.js";
import { QualityStars } from "../marks.js";
import { useToast } from "../Toast.js";
import type { CollectionCard } from "../../types/index.js";

type FetchApi = (path: string, init?: RequestInit) => Promise<Response>;

type CardRow = {
  id: string;
  printNumber: number;
  quality: string;
  frameId: number | null;
  tag: string | null;
  alias: string | null;
  dye: string | null;
  obtainedAt: string;
  variantId: string;
  variantName: string;
  rarity: string;
  characterName: string;
  seriesName: string;
  owner: { discordId: string; discordUsername: string | null; preferredName: string | null } | null;
};

type VariantRow = {
  id: string;
  name: string;
  rarity: string;
  characterName: string;
  seriesName: string;
};

type FrameRow = { id: number; name: string };

const QUALITIES = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"] as const;
const PAGE_SIZE = 24;

const emptyDraft = {
  variantId: "",
  quality: "COMMON",
  printNumber: "",
  owner: "",
  frameId: "",
  dye: "",
  tag: "",
  alias: "",
};

const emptyVariant: VariantRow = { id: "", name: "", rarity: "", characterName: "", seriesName: "" };

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "Akira couldn't save that.";
}

function cardImageUrl(card: CardRow, serverFrame: number): string {
  const frame = card.frameId ?? serverFrame;
  const dye = card.dye && /^[a-zA-Z0-9_-]+$/.test(card.dye) ? card.dye : "none";
  return apiUrl(`/api/static/cards/${encodeURIComponent(card.variantId)}/${frame}/p${card.printNumber}/${dye}/normal.png`);
}

/** Present an admin card row through the exact same collection tile/grid component. */
function toCollectionCard(card: CardRow, serverFrame: number): CollectionCard {
  const image = cardImageUrl(card, serverFrame);
  return {
    id: card.id,
    printNumber: card.printNumber,
    quality: card.quality,
    frameChoice: card.frameId,
    frameId: card.frameId ?? serverFrame,
    tag: card.tag,
    tagEmoji: card.tag ? "◾" : "◾",
    alias: card.alias,
    dye: card.dye,
    obtainedAt: card.obtainedAt,
    variant: { id: card.variantId, name: card.variantName },
    character: { id: "", name: card.characterName, slug: "" },
    series: { id: "", name: card.seriesName, slug: "" },
    // Admin browser uses the cheap normal frame; the studio renders shiny previews on demand.
    assets: { normal: image, shiny: image, burn: image },
  };
}

export function CardDesk(props: { fetchApi: FetchApi }) {
  const [query, setQuery] = useState("");
  const [qualityFilter, setQualityFilter] = useState("");
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<CardRow[]>([]);
  const [browse, setBrowse] = useState<"browse" | "edit" | "new">("browse");
  const [card, setCard] = useState<CardRow | null>(null);
  const [owner, setOwner] = useState("");
  const [variantQuery, setVariantQuery] = useState("");
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [variantsSearched, setVariantsSearched] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [newVariant, setNewVariant] = useState<VariantRow>(emptyVariant);
  const [frames, setFrames] = useState<FrameRow[]>([]);
  const [serverFrame, setServerFrame] = useState(0);
  const [previewKind, setPreviewKind] = useState<"normal" | "shiny">("normal");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewMime, setPreviewMime] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewGenerated, setPreviewGenerated] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loadingCards, setLoadingCards] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const previewUrlRef = useRef("");
  const toast = useToast();

  function setObjectPreview(url: string, mime = "") {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setPreviewUrl(url);
    setPreviewMime(mime);
  }

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await props.fetchApi("/admin/cards/frames");
      if (!res.ok) return;
      const body = (await res.json()) as { serverFrame: number; frames: FrameRow[] };
      setServerFrame(body.serverFrame);
      setFrames(body.frames);
    })();
  }, [props.fetchApi]);

  async function loadCards(nextPage = page, nextQuery = query, nextQuality = qualityFilter) {
    setLoadingCards(true);
    try {
      const params = new URLSearchParams({
        q: nextQuery,
        offset: String(nextPage * PAGE_SIZE),
        limit: String(PAGE_SIZE),
      });
      if (nextQuality) params.set("quality", nextQuality);
      const res = await props.fetchApi(`/admin/cards?${params.toString()}`);
      if (!res.ok) {
        setSearchError(await errorText(res));
        return;
      }
      setSearchError(null);
      const body = (await res.json()) as { cards: CardRow[]; total: number };
      setRows(body.cards);
      setTotal(body.total);
    } finally {
      setLoadingCards(false);
    }
  }

  function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    setPage(0);
    void loadCards(0, query, qualityFilter);
  }

  function openCard(next: CardRow) {
    setCard(next);
    setBrowse("edit");
    setOwner(next.owner?.discordUsername ?? next.owner?.discordId ?? "");
    setAskDelete(false);
    setPreviewGenerated(false);
    setObjectPreview("");
  }

  function startNew() {
    setCard(null);
    setBrowse("new");
    setDraft(emptyDraft);
    setNewVariant(emptyVariant);
    setVariants([]);
    setVariantsSearched(false);
    setAskDelete(false);
    setPreviewGenerated(false);
    setObjectPreview("");
  }

  function backToBrowse() {
    setBrowse("browse");
    setAskDelete(false);
    setPreviewGenerated(false);
    setObjectPreview("");
  }

  async function saveCard(e: React.FormEvent) {
    e.preventDefault();
    if (!card) return;
    const res = await props.fetchApi(`/admin/cards/${card.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quality: card.quality,
        printNumber: card.printNumber,
        variantId: card.variantId,
        frameId: card.frameId ?? "",
        dye: card.dye ?? "",
        tag: card.tag ?? "",
        alias: card.alias ?? "",
        owner,
      }),
    });
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { card: CardRow };
    setCard(body.card);
    setOwner(body.card.owner?.discordUsername ?? body.card.owner?.discordId ?? "");
    toast("Card saved.", "success");
    void loadCards();
  }

  async function removeCard() {
    if (!card || deleting) return;
    setDeleting(true);
    const res = await props.fetchApi(`/admin/cards/${card.id}`, { method: "DELETE" });
    setDeleting(false);
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    setAskDelete(false);
    setCard(null);
    toast("Card deleted.", "success");
    setBrowse("browse");
    void loadCards();
  }

  async function findVariants(e: React.FormEvent) {
    e.preventDefault();
    const res = await props.fetchApi(`/admin/cards/variants?q=${encodeURIComponent(variantQuery)}`);
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { variants: VariantRow[] };
    setVariants(body.variants);
    setVariantsSearched(true);
  }

  async function createCard(e: React.FormEvent) {
    e.preventDefault();
    const res = await props.fetchApi("/admin/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { card: CardRow };
    setDraft(emptyDraft);
    setCard(body.card);
    setBrowse("edit");
    setOwner(body.card.owner?.discordUsername ?? body.card.owner?.discordId ?? "");
    toast(`Card ${body.card.id} created.`, "success");
    void loadCards(0, body.card.id, "");
  }

  async function generatePreview() {
    const variantId = browse === "new" ? draft.variantId : card?.variantId ?? "";
    if (!variantId) {
      toast("Pick an edition before generating a preview.", "error");
      return;
    }
    const quality = browse === "new" ? draft.quality : card?.quality ?? "COMMON";
    const printNumber = browse === "new" ? draft.printNumber : String(card?.printNumber ?? "");
    const frameId =
      browse === "new" ? draft.frameId : card?.frameId === null || card?.frameId === undefined ? "" : String(card.frameId);
    const dye = browse === "new" ? draft.dye : card?.dye ?? "";
    setPreviewBusy(true);
    try {
      const res = await props.fetchApi("/admin/cards/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, quality, printNumber, frameId, dye, kind: previewKind }),
      });
      if (!res.ok) {
        toast(await errorText(res), "error");
        return;
      }
      const blob = await res.blob();
      const mime = res.headers.get("content-type") ?? blob.type;
      setObjectPreview(URL.createObjectURL(blob), mime);
      setPreviewGenerated(true);
      toast("Preview rendered without touching the card cache.", "success");
    } catch {
      toast("Akira couldn't render that preview.", "error");
    } finally {
      setPreviewBusy(false);
    }
  }

  useEffect(() => {
    void loadCards(0, "", "");
  }, []);

  const creating = browse === "new";
  const editing = browse === "edit" && card !== null;
  const variantId = creating ? draft.variantId : card?.variantId ?? "";
  const previewCharacter = creating ? newVariant.characterName || draft.variantId : card?.characterName ?? "";
  const previewSeries = creating ? newVariant.seriesName : card?.seriesName ?? "";
  const previewEdition = creating ? newVariant.name : card?.variantName ?? "";
  const previewQuality = creating ? draft.quality : card?.quality ?? "COMMON";
  const previewPrint = creating ? draft.printNumber : card ? String(card.printNumber) : "";
  const previewFrameId = creating
    ? draft.frameId === ""
      ? null
      : Number(draft.frameId)
    : card?.frameId ?? null;
  const effectiveFrame = previewFrameId ?? serverFrame;
  const frameName = frames.find((frame) => frame.id === effectiveFrame)?.name ?? `Frame ${effectiveFrame}`;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (browse === "browse") {
    return (
      <div>
        <div className="panel admin-browser">
          <div className="admin-panel-head">
            <div>
              <h3>Card browser</h3>
              <p className="admin-meta">
                {total.toLocaleString("en-US")} card{total === 1 ? "" : "s"} found. Pick a card to open it, or start a
                new card in the studio.
              </p>
            </div>
            <button type="button" className="primary" onClick={startNew}>
              + New card
            </button>
          </div>
          <form className="admin-card-filters" onSubmit={(e) => void runSearch(e)}>
            <label>
              Search
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Card code, character, series, or owner"
              />
            </label>
            <label>
              Quality
              <select
                value={qualityFilter}
                onChange={(e) => {
                  setQualityFilter(e.target.value);
                  setPage(0);
                  void loadCards(0, query, e.target.value);
                }}
              >
                <option value="">Any quality</option>
                {QUALITIES.map((quality) => (
                  <option key={quality} value={quality}>
                    {quality}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Search</button>
          </form>
          {searchError ? <p className="admin-error">{searchError}</p> : null}
          {loadingCards ? <p className="admin-empty">Loading cards…</p> : null}
          {!loadingCards && rows.length === 0 ? (
            <p className="admin-empty">No cards matched that search.</p>
          ) : (
            <CollectionGrid
              cards={rows.map((row) => toCollectionCard(row, serverFrame))}
              selecting={false}
              selectedIds={new Set()}
              onSelect={(chosen) => {
                const row = rows.find((candidate) => candidate.id === chosen.id);
                if (row) openCard(row);
              }}
              onToggle={() => undefined}
            />
          )}
          {total > PAGE_SIZE ? (
            <div className="admin-pagination">
              <button
                type="button"
                className="secondary"
                disabled={page === 0 || loadingCards}
                onClick={() => {
                  const next = page - 1;
                  setPage(next);
                  void loadCards(next);
                }}
              >
                ← Previous
              </button>
              <span className="admin-meta">
                Page {page + 1} of {pageCount}
              </span>
              <button
                type="button"
                className="secondary"
                disabled={page + 1 >= pageCount || loadingCards}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void loadCards(next);
                }}
              >
                Next →
              </button>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div>
      {askDelete && card ? (
        <ConfirmPop
          title={`Delete card ${card.id}?`}
          body={`${card.characterName} will be removed from the database.`}
          confirmLabel={deleting ? "Deleting…" : "Delete card"}
          busy={deleting}
          onConfirm={() => void removeCard()}
          onCancel={() => { if (!deleting) setAskDelete(false); }}
        />
      ) : null}

      <div className="panel admin-studio-panel">
        <div className="admin-panel-head">
          <div>
            <button type="button" className="secondary admin-back-button" onClick={backToBrowse}>
              ← Back to cards
            </button>
            <h3>
              {editing && card ? (
                <>
                  {card.characterName} <span className="admin-meta">{card.id}</span>
                </>
              ) : (
                "New card studio"
              )}
            </h3>
            <p className="admin-meta">
              {editing
                ? "Edit the card and preview the rendered result without caching it."
                : "Pick an edition, tune the card, preview it, then create it."}
            </p>
          </div>
        </div>

        <div className="admin-studio__layout">
          <div className="admin-studio__form">
            {creating ? (
              <>
                <form onSubmit={(e) => void findVariants(e)} className="admin-search-row">
                  <label>
                    Find an edition
                    <input
                      value={variantQuery}
                      onChange={(e) => setVariantQuery(e.target.value)}
                      placeholder="Character, series, or edition id"
                    />
                  </label>
                  <button type="submit" className="secondary">
                    Find editions
                  </button>
                </form>
                {variantsSearched && variants.length === 0 ? (
                  <p className="admin-empty">No editions matched.</p>
                ) : null}
                <div className="admin-variant-list">
                  {variants.map((variant) => (
                    <button
                      key={variant.id}
                      type="button"
                      className={`admin-pick${draft.variantId === variant.id ? " is-selected" : ""}`}
                      onClick={() => {
                        setDraft({ ...draft, variantId: variant.id });
                        setNewVariant(variant);
                        setPreviewGenerated(false);
                      }}
                    >
                      <span>
                        {variant.characterName} · {variant.name}
                      </span>
                      <span className="admin-meta">
                        {variant.seriesName} · {variant.rarity} · {variant.id}
                      </span>
                    </button>
                  ))}
                </div>
                {draft.variantId ? (
                  <p className="admin-meta">
                    Selected edition: <strong>{newVariant.characterName || draft.variantId}</strong>
                    {newVariant.name ? ` · ${newVariant.name}` : ""}
                  </p>
                ) : (
                  <p className="admin-meta">Search for an edition above, then click one to select it.</p>
                )}
              </>
            ) : null}

            <form onSubmit={(e) => void (editing ? saveCard(e) : createCard(e))}>
              <div className="admin-grid">
                <label>
                  Edition id
                  <input
                    value={creating ? draft.variantId : card?.variantId ?? ""}
                    onChange={(e) => {
                      if (creating) setDraft({ ...draft, variantId: e.target.value });
                      else if (card) setCard({ ...card, variantId: e.target.value });
                      setPreviewGenerated(false);
                    }}
                  />
                </label>
                <label>
                  Quality
                  <select
                    value={creating ? draft.quality : card?.quality ?? "COMMON"}
                    onChange={(e) => {
                      if (creating) setDraft({ ...draft, quality: e.target.value });
                      else if (card) setCard({ ...card, quality: e.target.value });
                      setPreviewGenerated(false);
                    }}
                  >
                    {QUALITIES.map((quality) => (
                      <option key={quality} value={quality}>
                        {quality}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Print
                  {creating ? (
                    <input
                      value={draft.printNumber}
                      onChange={(e) => {
                        setDraft({ ...draft, printNumber: e.target.value });
                        setPreviewGenerated(false);
                      }}
                      placeholder="Empty uses the next print"
                    />
                  ) : (
                    <input
                      type="number"
                      value={card?.printNumber ?? 1}
                      onChange={(e) => {
                        if (card) setCard({ ...card, printNumber: Number(e.target.value) });
                        setPreviewGenerated(false);
                      }}
                    />
                  )}
                </label>
                <label>
                  Owner
                  {creating ? (
                    <input
                      value={draft.owner}
                      onChange={(e) => setDraft({ ...draft, owner: e.target.value })}
                      placeholder="Empty leaves it unowned"
                    />
                  ) : (
                    <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Username or Discord id" />
                  )}
                </label>
                <label>
                  Frame
                  <select
                    value={creating ? draft.frameId : card?.frameId === null || card?.frameId === undefined ? "" : String(card.frameId)}
                    onChange={(e) => {
                      if (creating) setDraft({ ...draft, frameId: e.target.value });
                      else if (card) setCard({ ...card, frameId: e.target.value === "" ? null : Number(e.target.value) });
                      setPreviewGenerated(false);
                    }}
                  >
                    <option value="">
                      Server frame ({frames.find((frame) => frame.id === serverFrame)?.name ?? `Frame ${serverFrame}`})
                    </option>
                    {frames.map((frame) => (
                      <option key={frame.id} value={frame.id}>
                        {frame.name} (#{frame.id})
                      </option>
                    ))}
                    {!creating && editing && card?.frameId !== null && card?.frameId !== undefined && !frames.some((frame) => frame.id === card.frameId) ? (
                      <option value={card.frameId}>Frame {card.frameId} (missing artwork)</option>
                    ) : null}
                  </select>
                </label>
                <label>
                  Dye
                  <input
                    value={creating ? draft.dye : card?.dye ?? ""}
                    onChange={(e) => {
                      const value = e.target.value || (creating ? "" : null);
                      if (creating) setDraft({ ...draft, dye: e.target.value });
                      else if (card) setCard({ ...card, dye: value as string | null });
                      setPreviewGenerated(false);
                    }}
                  />
                </label>
                <label>
                  Tag
                  <input
                    value={creating ? draft.tag : card?.tag ?? ""}
                    onChange={(e) => {
                      const value = e.target.value || (creating ? "" : null);
                      if (creating) setDraft({ ...draft, tag: e.target.value });
                      else if (card) setCard({ ...card, tag: value as string | null });
                    }}
                  />
                </label>
                <label>
                  Alias
                  <input
                    value={creating ? draft.alias : card?.alias ?? ""}
                    onChange={(e) => {
                      const value = e.target.value || (creating ? "" : null);
                      if (creating) setDraft({ ...draft, alias: e.target.value });
                      else if (card) setCard({ ...card, alias: value as string | null });
                    }}
                  />
                </label>
              </div>
              <div className="admin-studio__buttons">
                <button type="submit">{creating ? "Create card" : "Save card"}</button>
                {editing ? (
                  <button type="button" className="secondary" onClick={() => setAskDelete(true)}>
                    Delete card
                  </button>
                ) : null}
              </div>
            </form>
          </div>

          <div className="admin-studio__preview">
            <div className="admin-studio__stage">
              {previewUrl ? (
                <img
                  key={previewUrl}
                  src={previewUrl}
                  alt={`${previewCharacter || "Card"} preview`}
                  className="admin-studio__image"
                />
              ) : (
                <div className="admin-studio__placeholder">
                  <span>No preview yet</span>
                  <span className="admin-meta">Click Generate preview to render an uncached image.</span>
                </div>
              )}
            </div>
            <div className="admin-studio__controls">
              <label>
                Preview kind
                <select
                  value={previewKind}
                  onChange={(e) => {
                    setPreviewKind(e.target.value === "shiny" ? "shiny" : "normal");
                    setPreviewGenerated(false);
                  }}
                >
                  <option value="normal">Normal (PNG)</option>
                  <option value="shiny">Shiny (APNG)</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => void generatePreview()}
                disabled={previewBusy || !variantId}
              >
                {previewBusy ? "Rendering…" : "Generate preview"}
              </button>
            </div>
            <div className="admin-studio__meta">
              <p className="admin-studio__kicker">{previewSeries || "Series"}</p>
              <h4>{previewCharacter || "Character"}</h4>
              {previewEdition && previewEdition !== previewCharacter ? (
                <p className="admin-meta">Edition · {previewEdition}</p>
              ) : null}
              <p>
                <QualityStars quality={previewQuality} size={16} /> {previewQuality}
              </p>
              <p className="admin-meta">
                #{previewPrint || "next"} · {frameName} ·{" "}
                {previewGenerated ? `uncached ${previewMime || previewKind}` : "preview not generated"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
