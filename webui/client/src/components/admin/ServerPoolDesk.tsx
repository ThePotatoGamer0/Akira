import { useEffect, useState } from "react";
import { ConfirmPop } from "../ConfirmPop.js";
import { useToast } from "../Toast.js";

type FetchApi = (path: string, init?: RequestInit) => Promise<Response>;

type PoolState = {
  guildId: string;
  totalBits: number;
  carriedBits: number;
  lastReset: string | null;
  activeBuff: string | null;
  activeBuffKinds: string[];
  buffTier: number;
  buffExpiry: string | null;
  pollMessage: string | null;
  pollDay: string | null;
  pollOptions: string[];
  pollGoal: number | null;
  tier: number;
  goal: number;
  choices: string[];
};

type PoolRow = {
  guildId: string;
  guild: { name: string | null; iconUrl: string | null };
  config: {
    dropChannelId: string | null;
    poolChannelId: string | null;
    updatesChannelId: string | null;
    karutaPrefix: boolean;
    defaultFrameId: number;
  };
  pool: PoolState | null;
};

type PoolTab = "overview" | "channels" | "pool";

const BUFF_LABELS: Record<string, string> = {
  drop_cooldown: "Drop cooldown",
  grab_cooldown: "Grab cooldown",
  burn_value: "Burn value",
  four_cards: "Four cards",
  shiny_luck: "Shiny luck",
  featured_series: "Featured series",
  quality_over_quantity: "Quality over quantity",
  tracked_pull: "Tracked pull",
};

function toLocal(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isoFromLocal(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatWhen(iso: string | null): string {
  if (!iso) return "never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "invalid";
  return date.toLocaleString();
}

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "Akira couldn't save that pool.";
}

function GuildIcon(props: { name: string; url: string | null }) {
  return (
    <span className="admin-avatar admin-avatar--big admin-avatar--square" aria-hidden="true">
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

export function ServerPoolDesk(props: { fetchApi: FetchApi }) {
  const toast = useToast();
  const [rows, setRows] = useState<PoolRow[]>([]);
  const [buffKinds, setBuffKinds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await props.fetchApi("/admin/pools");
      if (!res.ok) {
        setError(await errorText(res));
        return;
      }
      setError(null);
      const body = (await res.json()) as { pools: PoolRow[]; buffKinds: string[] };
      setRows(body.pools);
      setBuffKinds(body.buffKinds);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [props.fetchApi]);

  return (
    <div>
      <div className="panel">
        <div className="admin-panel-head">
          <div>
            <h3>Server pools</h3>
            <p className="admin-meta">
              {loading
                ? "Loading servers…"
                : `${rows.length} server${rows.length === 1 ? "" : "s"} with a pool or channel config`}
            </p>
          </div>
          <button type="button" className="secondary" onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {error ? <p className="admin-error">{error}</p> : null}
        {!loading && rows.length === 0 ? (
          <p className="admin-empty">No server has a pool or channel config yet.</p>
        ) : null}
        <p className="admin-meta">
          Channel and pool values are read by the bot on its next drop, poll or timer tick.
        </p>
      </div>

      {rows.map((row) => (
        <PoolEditor
          key={row.guildId}
          row={row}
          buffKinds={buffKinds}
          fetchApi={props.fetchApi}
          onSaved={() => {
            toast("Server pool saved.", "success");
            void load();
          }}
        />
      ))}
    </div>
  );
}

function PoolEditor(props: {
  row: PoolRow;
  buffKinds: string[];
  fetchApi: FetchApi;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { row } = props;
  const pool = row.pool;
  const guildName = row.guild.name ?? `Server ${row.guildId.slice(-4)}`;
  const [tab, setTab] = useState<PoolTab>("overview");
  const [guild, setGuild] = useState({
    dropChannelId: row.config.dropChannelId ?? "",
    poolChannelId: row.config.poolChannelId ?? "",
    updatesChannelId: row.config.updatesChannelId ?? "",
    defaultFrameId: String(row.config.defaultFrameId ?? 0),
    karutaPrefix: row.config.karutaPrefix,
  });
  const [draft, setDraft] = useState({
    totalBits: String(pool?.totalBits ?? 0),
    carriedBits: String(pool?.carriedBits ?? 0),
    activeBuffKinds: pool?.activeBuffKinds ?? [],
    buffTier: String(pool?.buffTier ?? 0),
    buffExpiry: toLocal(pool?.buffExpiry ?? null),
    lastReset: toLocal(pool?.lastReset ?? null),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    body: string;
    label: string;
    bodyJson: Record<string, unknown>;
  } | null>(null);

  useEffect(() => {
    setGuild({
      dropChannelId: row.config.dropChannelId ?? "",
      poolChannelId: row.config.poolChannelId ?? "",
      updatesChannelId: row.config.updatesChannelId ?? "",
      defaultFrameId: String(row.config.defaultFrameId ?? 0),
      karutaPrefix: row.config.karutaPrefix,
    });
    setDraft({
      totalBits: String(row.pool?.totalBits ?? 0),
      carriedBits: String(row.pool?.carriedBits ?? 0),
      activeBuffKinds: row.pool?.activeBuffKinds ?? [],
      buffTier: String(row.pool?.buffTier ?? 0),
      buffExpiry: toLocal(row.pool?.buffExpiry ?? null),
      lastReset: toLocal(row.pool?.lastReset ?? null),
    });
  }, [row]);

  async function patch(payload: Record<string, unknown>, label: string) {
    if (busy) return;
    setBusy(label);
    try {
      const res = await props.fetchApi(`/admin/pools/${row.guildId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        toast(await errorText(res), "error");
        return;
      }
      toast("Server pool saved.", "success");
      props.onSaved();
    } finally {
      setBusy(null);
    }
  }

  async function saveGuild(e: React.FormEvent) {
    e.preventDefault();
    const frame = Number(guild.defaultFrameId);
    if (!Number.isInteger(frame) || frame < 0) {
      toast("Default frame needs a number.", "error");
      return;
    }
    await patch(
      {
        dropChannelId: guild.dropChannelId.trim() || null,
        poolChannelId: guild.poolChannelId.trim() || null,
        updatesChannelId: guild.updatesChannelId.trim() || null,
        defaultFrameId: frame,
        karutaPrefix: guild.karutaPrefix,
      },
      "guild",
    );
  }

  async function savePool(e: React.FormEvent) {
    e.preventDefault();
    const totalBits = Number(draft.totalBits);
    const carriedBits = Number(draft.carriedBits);
    const buffTier = Number(draft.buffTier);
    if (!Number.isInteger(totalBits) || totalBits < 0 || !Number.isInteger(carriedBits) || carriedBits < 0) {
      toast("Bits need to be whole numbers, zero or more.", "error");
      return;
    }
    if (!Number.isInteger(buffTier) || buffTier < 0 || buffTier > 4) {
      toast("Buff tier needs to be between 0 and 4.", "error");
      return;
    }
    await patch(
      {
        totalBits,
        carriedBits,
        activeBuffKinds: draft.activeBuffKinds,
        buffTier,
        buffExpiry: isoFromLocal(draft.buffExpiry),
        lastReset: isoFromLocal(draft.lastReset),
      },
      "pool",
    );
  }

  async function createPool() {
    await patch({ totalBits: 0, carriedBits: 0 }, "create");
  }

  async function runConfirm() {
    if (!confirm) return;
    const body = confirm.bodyJson;
    const label = confirm.label;
    setConfirm(null);
    await patch(body, label);
  }

  const toggleBuff = (kind: string) => {
    setDraft((current) => ({
      ...current,
      activeBuffKinds: current.activeBuffKinds.includes(kind)
        ? current.activeBuffKinds.filter((item) => item !== kind)
        : [...current.activeBuffKinds, kind],
    }));
  };

  const activeBuffLabels = (pool?.activeBuffKinds ?? []).map((kind) => BUFF_LABELS[kind] ?? kind);

  return (
    <div className="panel admin-pool admin-guild-card">
      <div className="admin-player-hero__body">
        <GuildIcon name={guildName} url={row.guild.iconUrl} />
        <div className="admin-player-hero__identity">
          <h3>{guildName}</h3>
          <p className="admin-meta admin-mono">Guild id {row.guildId}</p>
        </div>
        <div className="admin-player-hero__stats">
          <StatChip label="Pot bits" value={pool?.totalBits ?? 0} />
          <StatChip label="Carried" value={pool?.carriedBits ?? 0} />
          <StatChip label="Tier" value={pool?.tier ?? 0} />
          <StatChip label="Goal" value={pool?.goal ? pool.goal.toLocaleString("en-US") : "None"} />
          <StatChip label="Active buffs" value={activeBuffLabels.length} />
          <StatChip label="Poll" value={pool?.pollMessage ? "Open" : "None"} />
        </div>
      </div>

      <div className="admin-switch admin-player-tabs">
        {(
          [
            ["overview", "Overview"],
            ["channels", "Channels & frame"],
            ["pool", "Pool state"],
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

      {tab === "overview" ? (
        <>
          <div className="admin-player-glance">
            <StatChip label="Last reset" value={formatWhen(pool?.lastReset ?? null)} />
            <StatChip label="Buff until" value={formatWhen(pool?.buffExpiry ?? null)} />
            <StatChip label="Drop channel" value={row.config.dropChannelId ?? "Not set"} />
            <StatChip label="Poll channel" value={row.config.poolChannelId ?? "Drop channel"} />
            <StatChip label="Server frame" value={`#${row.config.defaultFrameId}`} />
            <StatChip label="Poll day" value={pool?.pollDay ?? "None"} />
          </div>

          <div className="admin-guild-overview-grid">
            <div>
              <h4>Active buffs</h4>
              {activeBuffLabels.length > 0 ? (
                <div className="admin-buff-tags">
                  {activeBuffLabels.map((label) => (
                    <span key={label} className="admin-buff-tag">{label}</span>
                  ))}
                </div>
              ) : (
                <p className="admin-meta">No active server buff.</p>
              )}
            </div>
            <div>
              <h4>Poll state</h4>
              {pool?.pollMessage ? (
                <div className="admin-meta">
                  <p>Message: <span className="admin-mono">{pool.pollMessage}</span></p>
                  {pool.pollOptions.length > 0 ? (
                    <p>Options: {pool.pollOptions.map((kind) => BUFF_LABELS[kind] ?? kind).join(", ")}</p>
                  ) : null}
                </div>
              ) : (
                <p className="admin-meta">No stored poll.</p>
              )}
            </div>
          </div>

          {pool ? (
            <div className="admin-emergency">
              <button
                type="button"
                className="secondary"
                disabled={busy !== null}
                onClick={() =>
                  setConfirm({
                    title: "Clear the poll state?",
                    body: "The stored poll message and option data are cleared. The Discord message itself is left alone.",
                    label: "Clear poll",
                    bodyJson: { clearPoll: true },
                  })
                }
              >
                Clear poll
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy !== null}
                onClick={() =>
                  setConfirm({
                    title: "Clear the active pool buff?",
                    body: "Players lose the current server buff immediately.",
                    label: "Clear buff",
                    bodyJson: { clearBuff: true },
                  })
                }
              >
                Clear active buff
              </button>
              <button
                type="button"
                className="danger"
                disabled={busy !== null}
                onClick={() =>
                  setConfirm({
                    title: "Reset the pool pot?",
                    body: "totalBits, carriedBits and lastReset become empty/zero. The poll and buff are not touched.",
                    label: "Reset pot",
                    bodyJson: { resetPool: true },
                  })
                }
              >
                Reset pot
              </button>
            </div>
          ) : (
            <div>
              <p className="admin-meta">No ServerPool row exists for this guild yet.</p>
              <button type="button" onClick={() => void createPool()} disabled={busy !== null}>
                {busy === "create" ? "Creating…" : "Create pool row"}
              </button>
            </div>
          )}
        </>
      ) : null}

      {tab === "channels" ? (
        <form onSubmit={(e) => void saveGuild(e)}>
          <div className="admin-grid">
            <label>
              Drop channel id
              <input
                value={guild.dropChannelId}
                onChange={(e) => setGuild({ ...guild, dropChannelId: e.target.value })}
                placeholder="Empty to use env default or disable"
              />
            </label>
            <label>
              Poll channel id
              <input
                value={guild.poolChannelId}
                onChange={(e) => setGuild({ ...guild, poolChannelId: e.target.value })}
                placeholder="Empty falls back to drop channel"
              />
            </label>
            <label>
              Updates channel id
              <input
                value={guild.updatesChannelId}
                onChange={(e) => setGuild({ ...guild, updatesChannelId: e.target.value })}
                placeholder="Empty disables changelog posts"
              />
            </label>
            <label>
              Server default frame id
              <input
                type="number"
                value={guild.defaultFrameId}
                onChange={(e) => setGuild({ ...guild, defaultFrameId: e.target.value })}
              />
            </label>
          </div>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={guild.karutaPrefix}
              onChange={(e) => setGuild({ ...guild, karutaPrefix: e.target.checked })}
            />
            Accept Karuta k / k! prefixes (bot restart may be needed)
          </label>
          <button type="submit" disabled={busy !== null}>
            {busy === "guild" ? "Saving…" : "Save guild settings"}
          </button>
        </form>
      ) : null}

      {tab === "pool" ? (
        !pool ? (
          <div>
            <p className="admin-meta">This guild has no pool row. Create one with a zero pot to start editing.</p>
            <button type="button" onClick={() => void createPool()} disabled={busy !== null}>
              {busy === "create" ? "Creating…" : "Create pool row"}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void savePool(e)}>
            <div className="admin-grid">
              <label>
                Pot bits (totalBits)
                <input
                  type="number"
                  value={draft.totalBits}
                  onChange={(e) => setDraft({ ...draft, totalBits: e.target.value })}
                />
              </label>
              <label>
                Carried bits
                <input
                  type="number"
                  value={draft.carriedBits}
                  onChange={(e) => setDraft({ ...draft, carriedBits: e.target.value })}
                />
              </label>
              <label>
                Buff tier (0-4)
                <input
                  type="number"
                  min={0}
                  max={4}
                  value={draft.buffTier}
                  onChange={(e) => setDraft({ ...draft, buffTier: e.target.value })}
                />
              </label>
              <label>
                Buff expiry
                <input
                  type="datetime-local"
                  value={draft.buffExpiry}
                  onChange={(e) => setDraft({ ...draft, buffExpiry: e.target.value })}
                />
              </label>
              <label>
                Last reset
                <input
                  type="datetime-local"
                  value={draft.lastReset}
                  onChange={(e) => setDraft({ ...draft, lastReset: e.target.value })}
                />
              </label>
            </div>
            <fieldset className="admin-buff-picker">
              <legend>Active buffs</legend>
              {(props.buffKinds.length > 0 ? props.buffKinds : Object.keys(BUFF_LABELS)).map((kind) => (
                <label key={kind} className="admin-check">
                  <input
                    type="checkbox"
                    checked={draft.activeBuffKinds.includes(kind)}
                    onChange={() => toggleBuff(kind)}
                  />
                  {BUFF_LABELS[kind] ?? kind}
                </label>
              ))}
            </fieldset>
            <button type="submit" disabled={busy !== null}>
              {busy === "pool" ? "Saving…" : "Save pool state"}
            </button>
          </form>
        )
      ) : null}

      {confirm ? (
        <ConfirmPop
          title={confirm.title}
          body={confirm.body}
          confirmLabel={busy !== null ? "Working…" : confirm.label}
          busy={busy !== null}
          onConfirm={() => void runConfirm()}
          onCancel={() => { if (!busy) setConfirm(null); }}
        />
      ) : null}
    </div>
  );
}
