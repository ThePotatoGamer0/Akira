import { useCallback, useEffect, useRef, useState } from "react";
import { CardOverlay } from "./CardOverlay.js";
import { CollectionGrid } from "./CollectionGrid.js";
import { MenuSelect } from "../MenuSelect.js";
import { COLLECTION_ORDERS, type CollectionOrder } from "../../lib/collectionView.js";
import {
  editCompare,
  otherPlayer,
  setLinked,
  wantQuery,
  type CompareSide,
  type CompareState,
} from "../../lib/compareCollections.js";
import type { CollectionCard, CollectionSlice, CollectionStudio, Me } from "../../types/index.js";

const PAGE_SIZE = 24;

type Player = { id: string; name: string };

type Want = "1" | "owner" | null;

function slicePath(side: CompareSide, want: Want, offset: number, limit: number): string {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
    order: side.order,
  });
  if (side.q) params.set("q", side.q);
  if (side.want && want) params.set("want", want);
  return `/collection/${side.userId}?${params.toString()}`;
}

function resultLine(slice: CollectionSlice | null, side: CompareSide): string {
  if (!slice) return "…";
  const noun = slice.total === 1 ? "card" : "cards";
  if (side.want) return `${slice.total} wanted ${noun}`;
  if (side.q) return `${slice.total} of ${slice.owned} ${noun}`;
  return `${slice.owned} ${noun}`;
}

function ComparePane(props: {
  side: "left" | "right";
  state: CompareSide;
  /** Whose wishlist the Wished button reads: the other board's player. */
  want: Want;
  otherName: string;
  players: Player[];
  me: Me;
  studio: CollectionStudio;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  liveRev?: number;
  onChange: (patch: Partial<CompareSide>) => void;
}) {
  const { side, state, want } = props;
  // The button reads the other player's wishlist, so it is both meaningless and
  // unanswerable when that is the binder already on screen.
  const wantsBy = want && state.want ? want : null;
  const [cards, setCards] = useState<CollectionCard[]>([]);
  const [slice, setSlice] = useState<CollectionSlice | null>(null);
  const [draft, setDraft] = useState(state.q);
  const [open, setOpen] = useState<CollectionCard | null>(null);
  const [page, setPage] = useState(0);
  const epoch = useRef(0);

  useEffect(() => setDraft(state.q), [state.q]);

  // A new player, search, or order starts at the first page on both sides when linked.
  useEffect(() => {
    setPage(0);
  }, [state.userId, state.q, state.order, state.want, want, wantsBy]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = draft.trim();
      if (next !== state.q) props.onChange({ q: next });
    }, 200);
    return () => window.clearTimeout(handle);
  }, [draft, state.q]);

  const load = useCallback(async () => {
    const ticket = ++epoch.current;
    const res = await props.fetchApi(slicePath(state, wantsBy, page * PAGE_SIZE, PAGE_SIZE));
    if (ticket !== epoch.current) return;
    if (!res.ok) {
      setCards([]);
      setSlice(null);
      return;
    }
    const json = (await res.json()) as CollectionSlice;
    setCards(json.cards);
    setSlice(json);
  }, [props.fetchApi, state.userId, state.q, state.order, wantsBy, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!props.liveRev) return;
    void load();
  }, [props.liveRev, load]);

  const name = props.players.find((player) => player.id === state.userId)?.name ?? "that player";
  const pageCount = slice ? Math.max(1, Math.ceil(slice.total / PAGE_SIZE)) : 1;

  return (
    <section className={`compare-board compare-board--${side}`} aria-label={`${name}'s side`}>
      <div className="compare-board__head">
        <MenuSelect
          variant="heading"
          label={`Player on the ${side}`}
          value={state.userId}
          display={name}
          options={props.players.map((player) => ({
            value: player.id,
            label: player.id === props.me.id ? "Your collection" : `${player.name}'s collection`,
          }))}
          onChange={(userId) => props.onChange({ userId })}
        />
        <span className="compare-board__count">{slice ? resultLine(slice, state) : "…"}</span>
      </div>
      <div className="collection-tools compare-board__tools">
        <input
          className="collection-search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Search name, series:titan, tag, or damaged"
          aria-label={`Search ${name}'s collection`}
          autoComplete="off"
          spellCheck={false}
        />
        <MenuSelect
          className="collection-order"
          label="Order"
          value={state.order}
          options={COLLECTION_ORDERS.map((option) => ({ value: option.id, label: option.label }))}
          onChange={(order) => props.onChange({ order: order as CollectionOrder })}
        />
        {want ? (
          <button
            type="button"
            className={state.want ? "collection-tags compare-want" : "secondary collection-tags compare-want"}
            aria-pressed={state.want}
            title={`Only cards whose character is on ${props.otherName}'s wishlist`}
            onClick={() => props.onChange({ want: !state.want })}
          >
            Wished
          </button>
        ) : null}
      </div>
      {slice && slice.total === 0 && !state.q && !state.want ? (
        <p className="webui-muted collection-pending">No cards yet.</p>
      ) : slice && slice.total === 0 && wantsBy ? (
        <p className="webui-muted collection-pending">
          {wantsBy === "1"
            ? `Nothing here is on ${props.otherName}'s wishlist.`
            : `Nothing here is on your wishlist.`}
        </p>
      ) : (
        <CollectionGrid
          cards={cards}
          selecting={false}
          selectedIds={EMPTY}
          onSelect={(card) => setOpen(card)}
          onToggle={() => undefined}
        />
      )}
      {pageCount > 1 ? (
        <nav className="compare-board__pager" aria-label={`${name}'s pages`}>
          <button type="button" className="secondary" disabled={page === 0} onClick={() => setPage((n) => Math.max(0, n - 1))}>
            Prev
          </button>
          <span className="collection-pager__status">
            Page {Math.min(page, pageCount - 1) + 1} of {pageCount}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={page >= pageCount - 1}
            onClick={() => setPage((n) => Math.min(pageCount - 1, n + 1))}
          >
            Next
          </button>
        </nav>
      ) : null}
      {open ? (
        <CardOverlay
          key={open.id}
          card={open}
          studio={props.studio}
          canEdit={false}
          userId={state.userId}
          fetchApi={props.fetchApi}
          onClose={() => setOpen(null)}
          onSaved={() => undefined}
          onBurned={() => undefined}
        />
      ) : null}
    </section>
  );
}

const EMPTY: ReadonlySet<string> = new Set();

export function CompareBoard(props: {
  state: CompareState;
  players: Player[];
  me: Me;
  studio: CollectionStudio;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  liveRev?: number;
  onChange: (next: CompareState) => void;
  onExit: () => void;
}) {
  return (
    <div className="compare">
      <div className="compare-bar">
        <button type="button" className="secondary compare-exit" onClick={props.onExit}>
          Back to your collection
        </button>
        <button
          type="button"
          className={props.state.linked ? "compare-link" : "secondary compare-link"}
          aria-pressed={props.state.linked}
          aria-label={props.state.linked ? "Search and sort are linked. Unlink them." : "Link search and sort on both sides"}
          onClick={() => props.onChange(setLinked(props.state, !props.state.linked))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M9.5 14.5 14.5 9.5M8.2 11.3 6.4 13.1a3.5 3.5 0 0 0 5 5l1.8-1.8M15.8 12.7l1.8-1.8a3.5 3.5 0 0 0-5-5l-1.8 1.8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </svg>
          {props.state.linked ? "Linked" : "Unlinked"}
        </button>
      </div>
      <div className="compare-body">
        <div className="compare-grid">
          <ComparePane
            side="left"
            state={props.state.left}
            want={wantQuery(props.state, "left", props.me.id)}
            otherName={
              props.players.find((player) => player.id === otherPlayer(props.state, "left"))?.name ?? "that player"
            }
            players={props.players}
            me={props.me}
            studio={props.studio}
            fetchApi={props.fetchApi}
            liveRev={props.liveRev}
            onChange={(patch) => props.onChange(editCompare(props.state, "left", patch))}
          />
          <ComparePane
            side="right"
            state={props.state.right}
            want={wantQuery(props.state, "right", props.me.id)}
            otherName={
              props.players.find((player) => player.id === otherPlayer(props.state, "right"))?.name ?? "that player"
            }
            players={props.players}
            me={props.me}
            studio={props.studio}
            fetchApi={props.fetchApi}
            liveRev={props.liveRev}
            onChange={(patch) => props.onChange(editCompare(props.state, "right", patch))}
          />
        </div>
      </div>
    </div>
  );
}
