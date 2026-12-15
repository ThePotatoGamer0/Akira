import { useEffect, useState } from "react";
import { apiUrl } from "../../hooks/useAuth.js";
import { CollectionGrid } from "../collection/CollectionGrid.js";
import { ConfirmPop } from "../ConfirmPop.js";
import { useToast } from "../Toast.js";
import type { CollectionCard } from "../../types/index.js";

type FetchApi = (path: string, init?: RequestInit) => Promise<Response>;

type PlayerRow = {
  id: string;
  discordId: string;
  discordUsername: string | null;
  preferredName: string | null;
  avatarUrl: string | null;
  bits: number;
  prestigeLevel: number;
  cardCount: number;
};

type OwnedCard = {
  id: string;
  printNumber: number;
  quality: string;
  frameId: number | null;
  tag: string | null;
  alias: string | null;
  dye: string | null;
  variantId: string;
  variantName: string;
  characterName: string;
  seriesName: string;
  obtainedAt: string;
};

type GrantVariant = {
  id: string;
  name: string;
  rarity: string;
  characterName: string;
  seriesName: string;
};

type BuffRow = { kind: string; expiresAt: string; seriesId: string | null };
type PrestigeRow = { kind: string; stacks: number };
type CooldownRow = { type: string; expiresAt: string };

type PlayerDetail = PlayerRow & {
  milestoneCount: number;
  milestoneProgress: number;
  passiveBitsBonus: number;
  dropsSinceMint: number;
  defaultFrameId: number | null;
  lastGrabbedCardId: string | null;
  buffs: BuffRow[];
  prestigeBuffs: PrestigeRow[];
  cooldowns: CooldownRow[];
};

type DetailTab = "overview" | "profile" | "cards" | "buffs" | "cooldowns";

const BUFFS = [
  ["drop_cooldown", "Drop cooldown"],
  ["grab_cooldown", "Grab cooldown"],
  ["burn_value", "Burn value"],
  ["four_cards", "Four cards"],
  ["shiny_luck", "Shiny luck"],
  ["featured_series", "Featured series"],
  ["quality_over_quantity", "Quality over quantity"],
] as const;

const PRESTIGE = ["burn", "grab", "drop", "mint", "main"] as const;
const COOLDOWNS = ["DROP", "GRAB", "DAILY"] as const;
const QUALITIES = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"] as const;

function toLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "Akira couldn't save that.";
}

function displayName(player: { preferredName: string | null; discordUsername: string | null; discordId: string }): string {
  return player.preferredName || player.discordUsername || player.discordId;
}

function Avatar(props: { name: string; url: string | null; big?: boolean }) {
  return (
    <span className={`admin-avatar${props.big ? " admin-avatar--big" : ""}`} aria-hidden="true">
      {props.url ? <img src={props.url} alt="" /> : <span>{props.name.slice(0, 1).toUpperCase()}</span>}
    </span>
  );
}

function StatChip(props: { label: string; value: string | number }) {
  return (
    <span className="admin-stat-chip">
      <span className="admin-stat-chip__label">{props.label}</span>
      <strong>{typeof props.value === "number" ? props.value.toLocaleString("en-US") : props.value}</strong>
    </span>
  );
}

function toCollectionCard(card: OwnedCard, serverFrame: number): CollectionCard {
  const frame = card.frameId ?? serverFrame;
  const dye = card.dye && /^[a-zA-Z0-9_-]+$/.test(card.dye) ? card.dye : "none";
  const image = apiUrl(`/api/static/cards/${encodeURIComponent(card.variantId)}/${frame}/p${card.printNumber}/${dye}/normal.png`);
  return {
    id: card.id,
    printNumber: card.printNumber,
    quality: card.quality,
    frameChoice: card.frameId,
    frameId: frame,
    tag: card.tag,
    tagEmoji: card.tag ? "◾" : "◾",
    alias: card.alias,
    dye: card.dye,
    obtainedAt: card.obtainedAt,
    variant: { id: card.variantId, name: card.variantName },
    character: { id: "", name: card.characterName, slug: "" },
    series: { id: "", name: card.seriesName, slug: "" },
    assets: { normal: image, shiny: image, burn: image },
  };
}

export function PlayerDesk(props: { fetchApi: FetchApi }) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PlayerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [discordId, setDiscordId] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [ownedCards, setOwnedCards] = useState<OwnedCard[]>([]);
  const [serverFrame, setServerFrame] = useState(0);
  const [ownedLoading, setOwnedLoading] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [grantQuery, setGrantQuery] = useState("");
  const [grantVariants, setGrantVariants] = useState<GrantVariant[]>([]);
  const [grantVariantId, setGrantVariantId] = useState("");
  const [grantQuality, setGrantQuality] = useState("COMMON");
  const [grantPrint, setGrantPrint] = useState("");
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    body: string;
    label: string;
    run: () => Promise<void>;
  } | null>(null);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const toast = useToast();

  async function search(e?: React.FormEvent, nextQuery = query) {
    e?.preventDefault();
    setLoading(true);
    try {
      const res = await props.fetchApi(`/admin/players?q=${encodeURIComponent(nextQuery)}`);
      if (!res.ok) {
        setSearchError(await errorText(res));
        return;
      }
      setSearchError(null);
      const body = (await res.json()) as { players: PlayerRow[] };
      setRows(body.players);
    } finally {
      setLoading(false);
    }
  }

  async function loadCards(id: string) {
    setOwnedLoading(true);
    try {
      const res = await props.fetchApi(`/admin/players/${id}/cards`);
      if (!res.ok) return;
      const body = (await res.json()) as { cards: OwnedCard[] };
      setOwnedCards(body.cards);
    } finally {
      setOwnedLoading(false);
    }
  }

  async function open(id: string, nextTab: DetailTab = "overview") {
    const res = await props.fetchApi(`/admin/players/${id}`);
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { player: PlayerDetail };
    setAskDelete(false);
    setPlayer(body.player);
    setTab(nextTab);
    setGrantQuery("");
    setGrantVariants([]);
    setGrantVariantId("");
    setGrantPrint("");
    await loadCards(id);
  }

  async function backToPlayers() {
    setPlayer(null);
    setAskDelete(false);
    await search();
  }

  useEffect(() => {
    void (async () => {
      const res = await props.fetchApi("/admin/cards/frames");
      if (!res.ok) return;
      const body = (await res.json()) as { serverFrame: number };
      setServerFrame(body.serverFrame);
    })();
  }, [props.fetchApi]);

  useEffect(() => {
    void search();
  }, []);

  async function createPlayer(e: React.FormEvent) {
    e.preventDefault();
    const res = await props.fetchApi("/admin/players", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ discordId, discordUsername: newUsername }),
    });
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { player: { id: string } };
    setDiscordId("");
    setNewUsername("");
    setShowAdd(false);
    toast("Player added.", "success");
    await open(body.player.id);
    await search();
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!player) return;
    const res = await props.fetchApi(`/admin/players/${player.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        discordUsername: player.discordUsername ?? "",
        preferredName: player.preferredName ?? "",
        bits: player.bits,
        prestigeLevel: player.prestigeLevel,
        milestoneCount: player.milestoneCount,
        milestoneProgress: player.milestoneProgress,
        passiveBitsBonus: player.passiveBitsBonus,
        dropsSinceMint: player.dropsSinceMint,
        defaultFrameId: player.defaultFrameId ?? "",
        lastGrabbedCardId: player.lastGrabbedCardId ?? "",
      }),
    });
    if (res.ok) {
      toast("Player saved.", "success");
      await open(player.id, "profile");
    } else {
      toast(await errorText(res), "error");
    }
  }

  function stacks(): Record<(typeof PRESTIGE)[number], number> {
    const base = { burn: 0, grab: 0, drop: 0, mint: 0, main: 0 };
    for (const row of player?.prestigeBuffs ?? []) {
      if (row.kind in base) base[row.kind as keyof typeof base] = row.stacks;
    }
    return base;
  }

  async function savePrestige(e: React.FormEvent) {
    e.preventDefault();
    if (!player) return;
    const res = await props.fetchApi(`/admin/players/${player.id}/prestige`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stacks()),
    });
    if (res.ok) toast("Prestige saved.", "success");
    else toast(await errorText(res), "error");
  }

  async function saveBuffs() {
    if (!player) return;
    if (player.buffs.some((buff) => Number.isNaN(new Date(buff.expiresAt).getTime()))) {
      toast("Each buff needs an end time.", "error");
      return;
    }
    const res = await props.fetchApi(`/admin/players/${player.id}/buffs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        buffs: player.buffs.map((buff) => ({
          kind: buff.kind,
          expiresAt: new Date(buff.expiresAt).toISOString(),
          seriesId: buff.seriesId,
        })),
      }),
    });
    if (res.ok) {
      toast("Buffs saved.", "success");
      await open(player.id, "buffs");
    } else {
      toast(await errorText(res), "error");
    }
  }

  async function saveCooldowns(e: React.FormEvent) {
    e.preventDefault();
    if (!player) return;
    const body: Record<string, string | null> = {};
    for (const type of COOLDOWNS) {
      const row = player.cooldowns.find((cooldown) => cooldown.type === type);
      body[type] = row?.expiresAt ? new Date(row.expiresAt).toISOString() : null;
    }
    const res = await props.fetchApi(`/admin/players/${player.id}/cooldowns`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      toast("Cooldowns saved.", "success");
      await open(player.id, "cooldowns");
    } else {
      toast(await errorText(res), "error");
    }
  }

  async function removePlayer() {
    if (!player || deleting) return;
    setDeleting(true);
    const res = await props.fetchApi(`/admin/players/${player.id}`, { method: "DELETE" });
    setDeleting(false);
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    setAskDelete(false);
    setPlayer(null);
    toast("Player deleted.", "success");
    await search();
  }

  async function emergency(endpoint: string, message: string) {
    if (!player || emergencyBusy) return;
    setEmergencyBusy(true);
    try {
      const res = await props.fetchApi(`/admin/players/${player.id}/${endpoint}`, { method: "POST" });
      if (!res.ok) {
        toast(await errorText(res), "error");
        return;
      }
      toast(message, "success");
      await open(player.id, tab);
    } finally {
      setEmergencyBusy(false);
      setConfirmAction(null);
    }
  }

  async function returnCard(cardId: string) {
    if (!player) return;
    const res = await props.fetchApi(`/admin/players/${player.id}/cards/${encodeURIComponent(cardId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    toast(`Card ${cardId} returned to the pool.`, "success");
    setConfirmAction(null);
    await loadCards(player.id);
    const detail = await props.fetchApi(`/admin/players/${player.id}`);
    if (detail.ok) {
      const body = (await detail.json()) as { player: PlayerDetail };
      setPlayer(body.player);
    }
  }

  async function findGrantVariants(e: React.FormEvent) {
    e.preventDefault();
    const res = await props.fetchApi(`/admin/cards/variants?q=${encodeURIComponent(grantQuery)}`);
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { variants: GrantVariant[] };
    setGrantVariants(body.variants);
  }

  async function grantCard(e: React.FormEvent) {
    e.preventDefault();
    if (!player || !grantVariantId) {
      toast("Pick an edition first.", "error");
      return;
    }
    const res = await props.fetchApi("/admin/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variantId: grantVariantId,
        quality: grantQuality,
        owner: player.discordId,
        printNumber: grantPrint,
      }),
    });
    if (!res.ok) {
      toast(await errorText(res), "error");
      return;
    }
    const body = (await res.json()) as { card: { id: string } };
    toast(`Card ${body.card.id} granted.`, "success");
    setGrantVariantId("");
    setGrantPrint("");
    await loadCards(player.id);
    const detail = await props.fetchApi(`/admin/players/${player.id}`);
    if (detail.ok) {
      const detailBody = (await detail.json()) as { player: PlayerDetail };
      setPlayer(detailBody.player);
    }
  }

  const prestige = stacks();
  const activeCooldowns = player?.cooldowns.filter((row) => new Date(row.expiresAt).getTime() > Date.now()) ?? [];
  const activeBuffs = player?.buffs.filter((row) => new Date(row.expiresAt).getTime() > Date.now()) ?? [];

  return (
    <div>
      {askDelete && player ? (
        <ConfirmPop
          title={`Delete ${displayName(player)}?`}
          body="Their cards stay in the database with no owner."
          confirmLabel={deleting ? "Deleting…" : "Delete player"}
          busy={deleting}
          onConfirm={() => void removePlayer()}
          onCancel={() => { if (!deleting) setAskDelete(false); }}
        />
      ) : null}
      {confirmAction ? (
        <ConfirmPop
          title={confirmAction.title}
          body={confirmAction.body}
          confirmLabel={emergencyBusy ? "Working…" : confirmAction.label}
          busy={emergencyBusy}
          onConfirm={() => void confirmAction.run()}
          onCancel={() => { if (!emergencyBusy) setConfirmAction(null); }}
        />
      ) : null}

      {!player ? (
        <>
          <div className="panel">
            <div className="admin-panel-head">
              <div>
                <h3>Players</h3>
                <p className="admin-meta">
                  {loading ? "Loading roster…" : `${rows.length} player${rows.length === 1 ? "" : "s"} shown`}
                </p>
              </div>
              <button type="button" onClick={() => setShowAdd((value) => !value)}>
                {showAdd ? "Close add player" : "+ Add player"}
              </button>
            </div>
            <form className="admin-card-filters" onSubmit={(e) => void search(e)}>
              <label>
                Search players
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Username, Discord id, or preferred name"
                />
              </label>
              <button type="submit">Search</button>
            </form>
            {searchError ? <p className="admin-error">{searchError}</p> : null}
            {!loading && rows.length === 0 ? <p className="admin-empty">No players matched.</p> : null}
            <div className="admin-player-grid">
              {rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className="admin-player-card"
                  onClick={() => void open(row.id)}
                >
                  <Avatar name={displayName(row)} url={row.avatarUrl} big />
                  <span className="admin-player-card__name">{displayName(row)}</span>
                  <span className="admin-meta">@{row.discordUsername ?? row.discordId}</span>
                  <span className="admin-player-card__chips">
                    <span>{row.bits.toLocaleString("en-US")} bits</span>
                    <span>P{row.prestigeLevel}</span>
                    <span>{row.cardCount.toLocaleString("en-US")} cards</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {showAdd ? (
            <div className="panel">
              <h3>Add a player</h3>
              <form onSubmit={(e) => void createPlayer(e)}>
                <div className="admin-grid">
                  <label>
                    Discord id
                    <input value={discordId} onChange={(e) => setDiscordId(e.target.value)} placeholder="639906782658953256" />
                  </label>
                  <label>
                    Discord username
                    <input value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="thepotatogamer" />
                  </label>
                </div>
                <button type="submit">Add player</button>
              </form>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="panel admin-player-hero">
            <button type="button" className="secondary admin-back-button" onClick={() => void backToPlayers()}>
              ← Back to players
            </button>
            <div className="admin-player-hero__body">
              <Avatar name={displayName(player)} url={player.avatarUrl} big />
              <div className="admin-player-hero__identity">
                <h3>{displayName(player)}</h3>
                <p className="admin-meta">
                  @{player.discordUsername ?? "no username"} · Discord id {player.discordId}
                </p>
              </div>
              <div className="admin-player-hero__stats">
                <StatChip label="Bits" value={player.bits} />
                <StatChip label="Prestige" value={player.prestigeLevel} />
                <StatChip label="Cards" value={player.cardCount} />
                <StatChip label="Active buffs" value={activeBuffs.length} />
                <StatChip label="Cooldowns" value={activeCooldowns.length} />
              </div>
            </div>
            <div className="admin-switch admin-player-tabs">
              {(
                [
                  ["overview", "Overview"],
                  ["profile", "Profile"],
                  ["cards", "Cards"],
                  ["buffs", "Buffs & Prestige"],
                  ["cooldowns", "Cooldowns"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={tab === id ? "active" : ""}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {tab === "overview" ? (
            <>
              <div className="panel">
                <h3>At a glance</h3>
                <div className="admin-player-glance">
                  <StatChip label="Milestones claimed" value={player.milestoneCount} />
                  <StatChip label="Milestone progress" value={player.milestoneProgress} />
                  <StatChip label="Daily bonus" value={player.passiveBitsBonus} />
                  <StatChip label="Drops since mint" value={player.dropsSinceMint} />
                  <StatChip label="Personal frame" value={player.defaultFrameId ?? "Server default"} />
                  <StatChip label="Last grabbed card" value={player.lastGrabbedCardId ?? "None"} />
                </div>
              </div>
              <div className="panel">
                <h3>Emergency actions</h3>
                <p className="admin-meta">Fast repairs for when an update or a stuck interaction blocks a player.</p>
                <div className="admin-emergency">
                  <button
                    type="button"
                    className="secondary"
                    disabled={emergencyBusy}
                    onClick={() =>
                      setConfirmAction({
                        title: "Clear all cooldowns?",
                        body: `Drop, grab and daily cooldowns for ${displayName(player)} will be removed.`,
                        label: "Clear cooldowns",
                        run: () => emergency("clear-cooldowns", "Cooldowns cleared."),
                      })
                    }
                  >
                    Clear all cooldowns
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={emergencyBusy}
                    onClick={() =>
                      setConfirmAction({
                        title: "Cancel open trades?",
                        body: "All pending transfer offers and open multitrades involving this player will be cancelled.",
                        label: "Cancel trades",
                        run: () => emergency("cancel-trades", "Open trades cancelled."),
                      })
                    }
                  >
                    Cancel open trades
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={emergencyBusy}
                    onClick={() =>
                      setConfirmAction({
                        title: "Clear active drops?",
                        body: "Drop rows where this player is the dropper or has claimed a slot will be deleted. Their claimed cards stay in their collection.",
                        label: "Clear drops",
                        run: () => emergency("clear-drops", "Active drops cleared."),
                      })
                    }
                  >
                    Clear active drops
                  </button>
                </div>
              </div>
            </>
          ) : null}

          {tab === "profile" ? (
            <div className="panel">
              <h3>Profile</h3>
              <form onSubmit={(e) => void saveProfile(e)}>
                <div className="admin-grid">
                  <label>
                    Discord username
                    <input
                      value={player.discordUsername ?? ""}
                      onChange={(e) => setPlayer({ ...player, discordUsername: e.target.value })}
                    />
                  </label>
                  <label>
                    Preferred name
                    <input
                      value={player.preferredName ?? ""}
                      onChange={(e) => setPlayer({ ...player, preferredName: e.target.value })}
                    />
                  </label>
                  <label>
                    Bits
                    <input
                      type="number"
                      value={player.bits}
                      onChange={(e) => setPlayer({ ...player, bits: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Prestige level
                    <input
                      type="number"
                      value={player.prestigeLevel}
                      onChange={(e) => setPlayer({ ...player, prestigeLevel: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Milestones claimed
                    <input
                      type="number"
                      value={player.milestoneCount}
                      onChange={(e) => setPlayer({ ...player, milestoneCount: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Milestone progress
                    <input
                      type="number"
                      value={player.milestoneProgress}
                      onChange={(e) => setPlayer({ ...player, milestoneProgress: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Daily bonus
                    <input
                      type="number"
                      value={player.passiveBitsBonus}
                      onChange={(e) => setPlayer({ ...player, passiveBitsBonus: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Drops since a mint
                    <input
                      type="number"
                      value={player.dropsSinceMint}
                      onChange={(e) => setPlayer({ ...player, dropsSinceMint: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Personal frame id
                    <input
                      value={player.defaultFrameId ?? ""}
                      onChange={(e) =>
                        setPlayer({
                          ...player,
                          defaultFrameId: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      placeholder="Empty uses the server frame"
                    />
                  </label>
                  <label>
                    Last grabbed card
                    <input
                      value={player.lastGrabbedCardId ?? ""}
                      onChange={(e) => setPlayer({ ...player, lastGrabbedCardId: e.target.value })}
                    />
                  </label>
                </div>
                <div className="admin-studio__buttons">
                  <button type="submit">Save player</button>
                  <button type="button" className="danger" onClick={() => setAskDelete(true)}>
                    Delete player
                  </button>
                </div>
              </form>
            </div>
          ) : null}

          {tab === "cards" ? (
            <>
              <div className="panel">
                <div className="admin-panel-head">
                  <div>
                    <h3>Cards <span className="admin-meta">{ownedCards.length}</span></h3>
                    <p className="admin-meta">Click a card to return it to the pool (the card is not deleted).</p>
                  </div>
                </div>
                {ownedLoading ? <p className="admin-empty">Loading cards…</p> : null}
                {!ownedLoading && ownedCards.length === 0 ? (
                  <p className="admin-empty">This player owns no cards.</p>
                ) : (
                  <CollectionGrid
                    cards={ownedCards.map((card) => toCollectionCard(card, serverFrame))}
                    selecting={false}
                    selectedIds={new Set()}
                    onSelect={(chosen) => {
                      const card = ownedCards.find((row) => row.id === chosen.id);
                      if (!card) return;
                      setConfirmAction({
                        title: `Return ${card.id} to the pool?`,
                        body: `${card.characterName} will become unowned. The card is not deleted.`,
                        label: "Return card",
                        run: () => returnCard(card.id),
                      });
                    }}
                    onToggle={() => undefined}
                  />
                )}
              </div>

              <div className="panel">
                <h3>Grant a card</h3>
                <form onSubmit={(e) => void findGrantVariants(e)} className="admin-search-row">
                  <label>
                    Find an edition
                    <input
                      value={grantQuery}
                      onChange={(e) => setGrantQuery(e.target.value)}
                      placeholder="Character, series, or edition id"
                    />
                  </label>
                  <button type="submit" className="secondary">
                    Find editions
                  </button>
                </form>
                {grantVariants.length > 0 ? (
                  <div className="admin-variant-list">
                    {grantVariants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        className={`admin-pick${grantVariantId === variant.id ? " is-selected" : ""}`}
                        onClick={() => setGrantVariantId(variant.id)}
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
                ) : null}
                <form onSubmit={(e) => void grantCard(e)}>
                  <div className="admin-grid">
                    <label>
                      Edition id
                      <input value={grantVariantId} onChange={(e) => setGrantVariantId(e.target.value)} />
                    </label>
                    <label>
                      Quality
                      <select value={grantQuality} onChange={(e) => setGrantQuality(e.target.value)}>
                        {QUALITIES.map((quality) => (
                          <option key={quality} value={quality}>
                            {quality}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Print
                      <input
                        value={grantPrint}
                        onChange={(e) => setGrantPrint(e.target.value)}
                        placeholder="Empty uses the next print"
                      />
                    </label>
                  </div>
                  <button type="submit">Grant card</button>
                </form>
              </div>
            </>
          ) : null}

          {tab === "buffs" ? (
            <>
              <div className="panel">
                <h3>Prestige</h3>
                <form onSubmit={(e) => void savePrestige(e)}>
                  <div className="admin-grid">
                    {PRESTIGE.map((kind) => (
                      <label key={kind}>
                        {kind}
                        <input
                          type="number"
                          value={prestige[kind]}
                          onChange={(e) =>
                            setPlayer({
                              ...player,
                              prestigeBuffs: PRESTIGE.map((name) => ({
                                kind: name,
                                stacks: name === kind ? Number(e.target.value) : prestige[name],
                              })),
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button type="submit">Save prestige</button>
                </form>
              </div>

              <div className="panel">
                <h3>Buffs</h3>
                {player.buffs.length === 0 ? <p className="admin-empty">No buffs active or stored.</p> : null}
                {player.buffs.map((buff, index) => (
                  <div className="admin-grid" key={`${buff.kind}-${index}`}>
                    <label>
                      Buff
                      <select
                        value={buff.kind}
                        onChange={(e) => {
                          const buffs = player.buffs.slice();
                          const current = buffs[index];
                          if (!current) return;
                          buffs[index] = { ...current, kind: e.target.value };
                          setPlayer({ ...player, buffs });
                        }}
                      >
                        {BUFFS.map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Ends
                      <input
                        type="datetime-local"
                        value={toLocal(buff.expiresAt)}
                        onChange={(e) => {
                          const buffs = player.buffs.slice();
                          const current = buffs[index];
                          if (!current) return;
                          buffs[index] = { ...current, expiresAt: e.target.value };
                          setPlayer({ ...player, buffs });
                        }}
                      />
                    </label>
                    <label>
                      Series id
                      <input
                        value={buff.seriesId ?? ""}
                        onChange={(e) => {
                          const buffs = player.buffs.slice();
                          const current = buffs[index];
                          if (!current) return;
                          buffs[index] = { ...current, seriesId: e.target.value || null };
                          setPlayer({ ...player, buffs });
                        }}
                        placeholder="Series slug, for featured series"
                      />
                    </label>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setPlayer({ ...player, buffs: player.buffs.filter((_, i) => i !== index) })}
                    >
                      Remove buff
                    </button>
                  </div>
                ))}
                <div className="admin-studio__buttons">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setPlayer({
                        ...player,
                        buffs: [
                          ...player.buffs,
                          { kind: "drop_cooldown", expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), seriesId: null },
                        ],
                      })
                    }
                  >
                    Add buff
                  </button>
                  <button type="button" onClick={() => void saveBuffs()}>
                    Save buffs
                  </button>
                </div>
              </div>
            </>
          ) : null}

          {tab === "cooldowns" ? (
            <div className="panel">
              <h3>Cooldowns</h3>
              <form onSubmit={(e) => void saveCooldowns(e)}>
                <div className="admin-grid">
                  {COOLDOWNS.map((type) => {
                    const row = player.cooldowns.find((cooldown) => cooldown.type === type);
                    return (
                      <label key={type}>
                        {type.toLowerCase()}
                        <input
                          type="datetime-local"
                          value={toLocal(row?.expiresAt)}
                          onChange={(e) => {
                            const rest = player.cooldowns.filter((cooldown) => cooldown.type !== type);
                            setPlayer({
                              ...player,
                              cooldowns: e.target.value ? [...rest, { type, expiresAt: e.target.value }] : rest,
                            });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
                <div className="admin-studio__buttons">
                  <button type="submit">Save cooldowns</button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={emergencyBusy}
                    onClick={() =>
                      setConfirmAction({
                        title: "Clear all cooldowns?",
                        body: `Drop, grab and daily cooldowns for ${displayName(player)} will be removed.`,
                        label: "Clear cooldowns",
                        run: () => emergency("clear-cooldowns", "Cooldowns cleared."),
                      })
                    }
                  >
                    Clear all cooldowns
                  </button>
                </div>
              </form>
              <p className="admin-meta">Leave a time empty to clear that cooldown.</p>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
