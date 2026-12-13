import { useEffect, useState } from "react";
import {
  Coins,
  Flame,
  Gem,
  Layers,
  ShoppingBag,
  Sparkles,
  Star,
  Target,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import { ConfirmPop } from "../components/ConfirmPop.js";
import { NappingNotice } from "../components/NappingNotice.js";
import { useToast } from "../components/Toast.js";
import type { Me, ShopItem } from "../types/index.js";

type MilestoneRow = {
  step: number;
  cost: number;
  payout: number;
  prestige: string | null;
  claimed: boolean;
};

type Status = {
  claimed: number;
  progress: number;
  bitsLeft: number | null;
  canClaim: boolean;
  milestones: MilestoneRow[];
  prestigePreview: { waiting: string; keep: string[]; canPrestige: boolean };
  shop: { kind: string; name: string; expiresAt: string; seriesName: string | null }[];
  server: { names: string[]; expiresAt: string } | null;
  prestige: { line: string; stacks: number }[];
  combined: string[];
};

type PoolState = {
  totalBits: number;
  carriedBits: number;
  tier: number;
  goal: number;
  choices: string[];
  live: string[];
  buffExpiry: string | null;
};

type Cooldowns = {
  serverNow: number;
  drop: number;
  grab: number;
  daily: number;
  ready: { drop: boolean; grab: boolean; daily: boolean };
};

type ShopState = { items: ShopItem[]; bits: number; featuredName: string | null };

const SHORT_EFFECT: Record<string, string> = {
  drop_cooldown: "20m → 10m drop cooldown",
  grab_cooldown: "5m → 2m 30s grab cooldown",
  burn_value: "Double burn bits",
  four_cards: "4 cards per drop",
  shiny_luck: "Better mint odds",
  featured_series: "90% featured series",
  quality_over_quantity: "1 card, MAIN only",
};

const SHOP_ICON: Record<string, typeof Timer> = {
  drop_cooldown: Timer,
  grab_cooldown: Zap,
  burn_value: Flame,
  four_cards: Layers,
  shiny_luck: Sparkles,
  featured_series: Star,
  quality_over_quantity: Gem,
};

function left(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}

function bar(ratio: number) {
  return { width: `${Math.max(0, Math.min(1, ratio)) * 100}%` };
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function EconomyPage(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  liveRev?: number;
  onRefreshMe: () => void;
}) {
  const toast = useToast();
  const now = useNow();
  const [status, setStatus] = useState<Status | null>(null);
  const [pool, setPool] = useState<PoolState | null>(null);
  const [shop, setShop] = useState<ShopState | null>(null);
  const [cooldowns, setCooldowns] = useState<Cooldowns | null>(null);
  const [serverSkew, setServerSkew] = useState(0);
  const [down, setDown] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [amount, setAmount] = useState("100");
  const [confirmPrestige, setConfirmPrestige] = useState(false);

  async function load() {
    const [statusRes, poolRes, shopRes, cooldownRes] = await Promise.all([
      props.fetchApi("/economy/status"),
      props.fetchApi("/economy/pool"),
      props.fetchApi("/economy/shop"),
      props.fetchApi("/economy/cooldowns"),
    ]);
    if (!statusRes.ok || !shopRes.ok || !cooldownRes.ok) {
      setDown(true);
      return;
    }
    setDown(false);
    setStatus((await statusRes.json()) as Status);
    setShop((await shopRes.json()) as ShopState);
    const nextCooldowns = (await cooldownRes.json()) as Cooldowns;
    setCooldowns(nextCooldowns);
    setServerSkew(nextCooldowns.serverNow - Date.now());
    setPool(poolRes.ok ? ((await poolRes.json()) as PoolState) : null);
  }

  useEffect(() => {
    void load();
    // The fetch helper is stable for the page; liveRev asks for a refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fetchApi, props.liveRev]);

  async function claimDaily() {
    setBusy("daily");
    try {
      const res = await props.fetchApi("/economy/daily", { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(body && typeof body === "object" && "error" in body ? String(body.error) : "Akira couldn't claim daily.", "error");
        return;
      }
      toast(`Daily claimed${body && typeof body === "object" && "awarded" in body ? ` · +${Number(body.awarded).toLocaleString()} bits` : ""}.`, "success");
      props.onRefreshMe();
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function claimMilestone() {
    setBusy("milestone");
    try {
      const res = await props.fetchApi("/economy/milestone/claim", { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(body && typeof body === "object" && "error" in body ? String(body.error) : "Akira couldn't claim that.", "error");
        return;
      }
      toast(`Milestone claimed${body && typeof body === "object" && "payout" in body ? ` · +${Number(body.payout).toLocaleString()} bits` : ""}.`, "success");
      props.onRefreshMe();
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function buy(item: ShopItem) {
    setBusy(item.id);
    try {
      const res = await props.fetchApi("/economy/shop/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(body && typeof body === "object" && "error" in body ? String(body.error) : "Akira couldn't buy that.", "error");
        return;
      }
      toast(`${item.name} active.`, "success");
      props.onRefreshMe();
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function contribute(bits: number) {
    if (!Number.isInteger(bits) || bits < 1) {
      toast("Enter a whole number of bits.", "error");
      return;
    }
    setBusy("pool");
    try {
      const res = await props.fetchApi("/economy/pool/contribute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bits }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(body && typeof body === "object" && "error" in body ? String(body.error) : "Akira couldn't add that.", "error");
        return;
      }
      toast(`Added ${bits.toLocaleString()} bits to the pool.`, "success");
      props.onRefreshMe();
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function prestige() {
    setBusy("prestige");
    try {
      const res = await props.fetchApi("/economy/prestige", { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast(body && typeof body === "object" && "error" in body ? String(body.error) : "Akira couldn't prestige.", "error");
        return;
      }
      setConfirmPrestige(false);
      toast("Prestige complete. The bar is back at the start.", "success");
      props.onRefreshMe();
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (down) return <NappingNotice body="The economy can wait. Peek back in a moment?" />;
  if (!status || !shop || !cooldowns) {
    return <p className="settings-hint" role="status">Loading economy…</p>;
  }

  const next = status.milestones.find((row) => !row.claimed);
  const stage = next?.step ?? status.claimed;
  const ratio = next && next.cost > 0 ? status.progress / next.cost : 1;
  const dailyLeft = Math.max(0, cooldowns.daily - (now + serverSkew));
  const dailyReady = cooldowns.ready.daily || dailyLeft <= 0;
  const active = new Map(status.shop.map((row) => [row.kind, row]));
  const POOL_GOALS = [500, 2_000, 2_500, 5_000, 10_000, 25_000, 50_000] as const;
  const poolGoal = !pool ? null : (POOL_GOALS.find((goal) => pool.totalBits < goal) ?? null);
  const poolRatio = pool && poolGoal ? pool.totalBits / poolGoal : 1;
  const rollChoices = pool ? pool.choices.filter((choice) => choice !== "Tracked pull") : [];
  const rollCount = !pool || pool.tier <= 0 ? 0 : pool.tier >= 4 ? 2 : 1;
  const trackedGuaranteed = Boolean(pool && pool.goal >= 10_000);
  const pollCount = !pool ? 0 : pool.goal >= 50_000 ? 2 : pool.goal >= 25_000 ? 1 : 0;
  const nextGoalLabel: Record<number, string> = {
    500: "tier 1",
    2_000: "tier 2",
    2_500: "tier 3",
    5_000: "tier 4",
    10_000: "the tracked pull",
    25_000: "the poll",
    50_000: "the full poll",
  };
  const activeCount = status.shop.length + (status.server ? status.server.names.length : 0) + status.prestige.length;

  return (
    <div className="economy-dashboard">
      <h2 className="page-title">
        <span className="gradient-text">Economy</span>
      </h2>

      <div className="economy-summary">
        <div className="economy-summary-item">
          <Coins size={18} aria-hidden="true" />
          <div>
            <strong>{props.me.bits.toLocaleString()}</strong>
            <span>bits</span>
          </div>
        </div>
        <div className="economy-summary-item">
          <Timer size={18} aria-hidden="true" />
          <div>
            <strong>{dailyReady ? "Ready" : left(dailyLeft)}</strong>
            <span>daily</span>
          </div>
        </div>
        <div className="economy-summary-item">
          <Target size={18} aria-hidden="true" />
          <div>
            <strong>{status.canClaim ? "Ready" : status.bitsLeft === null ? "Max" : status.bitsLeft.toLocaleString()}</strong>
            <span>{status.canClaim ? "claim milestone" : status.bitsLeft === null ? "stage complete" : "to next stage"}</span>
          </div>
        </div>
        <div className="economy-summary-item">
          <Sparkles size={18} aria-hidden="true" />
          <div>
            <strong>{activeCount}</strong>
            <span>active effects</span>
          </div>
        </div>
      </div>

      <div className="economy-columns">
        <div className="economy-column">
          <section className="economy-card">
            <h3>
              <Coins size={16} aria-hidden="true" /> Earn
            </h3>
            <div className="economy-earn-block">
              <div className="economy-action">
                <div>
                  <strong>Daily</strong>
                  <span>{dailyReady ? "Ready to claim" : `Ready in ${left(dailyLeft)}`}</span>
                </div>
                <button type="button" className="secondary" disabled={!dailyReady || busy !== null} onClick={() => void claimDaily()}>
                  {busy === "daily" ? "Claiming…" : "Claim"}
                </button>
              </div>
            </div>
            <div className="economy-earn-block">
              <div className="economy-action">
                <div>
                  <strong>Milestone {stage}</strong>
                  <span>
                    {status.canClaim
                      ? "Ready to claim"
                      : status.bitsLeft === null
                        ? "Final stage"
                        : `${status.bitsLeft.toLocaleString()} bits to go`}
                  </span>
                </div>
                {status.canClaim ? (
                  <button type="button" className="secondary" disabled={busy !== null} onClick={() => void claimMilestone()}>
                    {busy === "milestone" ? "Claiming…" : "Claim"}
                  </button>
                ) : null}
              </div>
              <div className="economy-progress">
                <div className="economy-progress-head">
                  <span>Milestone progress</span>
                  <span>
                    {status.progress.toLocaleString()} / {next?.cost.toLocaleString() ?? "complete"}
                  </span>
                </div>
                <div className="economy-meter">
                  <span style={bar(ratio)} />
                </div>
              </div>
            </div>
            <details className="economy-details">
              <summary>Stages</summary>
              <ul>
                {status.milestones.map((row) => (
                  <li key={row.step} className={row.claimed ? "is-done" : row.step === stage ? "is-current" : ""}>
                    <span>Stage {row.step}</span>
                    <span>{row.claimed ? "Claimed" : `${row.cost.toLocaleString()} · pays ${row.payout.toLocaleString()}`}</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>

          <section className="economy-card">
            <h3>
              <Users size={16} aria-hidden="true" /> Server pool
            </h3>
            {pool ? (
              <>
                <div className="economy-pool-number">
                  <strong>{pool.totalBits.toLocaleString()}</strong>
                  <span>{poolGoal ? ` / ${poolGoal.toLocaleString()}` : " bits"}</span>
                </div>
                <div className="economy-meter economy-meter--pool">
                  <span style={bar(poolRatio)} />
                </div>
                <p className="economy-inline-note">
                  {poolGoal
                    ? `${Math.max(0, poolGoal - pool.totalBits).toLocaleString()} to ${nextGoalLabel[poolGoal] ?? "the next goal"}`
                    : "Top goal reached"}
                </p>
                {trackedGuaranteed ? (
                  <div className="economy-pool-group">
                    <span className="economy-subhead">Guaranteed tonight</span>
                    <div className="economy-chips">
                      <span className="economy-chip economy-chip--guaranteed">Tracked pull</span>
                    </div>
                  </div>
                ) : null}
                <div className="economy-pool-group">
                  <span className="economy-subhead">
                    Roll{rollCount > 0 ? ` · ${rollCount} of ${rollChoices.length}` : ""}
                  </span>
                  {rollChoices.length > 0 ? (
                    <div className="economy-chips">
                      {rollChoices.map((choice) => (
                        <span className="economy-chip" key={choice}>
                          {choice}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="economy-inline-note">No server buffs until 500 bits.</p>
                  )}
                </div>
                {pollCount > 0 ? (
                  <p className="economy-inline-note">
                    The poll picks {pollCount === 1 ? "one" : "both"} of the roll slots.
                  </p>
                ) : null}
                <div className="economy-contribute">
                  <input
                    type="number"
                    min={1}
                    max={props.me.bits}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-label="Bits to give the pool"
                  />
                  <button type="button" className="secondary" disabled={busy !== null} onClick={() => void contribute(Number(amount))}>
                    {busy === "pool" ? "Adding…" : "Give"}
                  </button>
                </div>
                <div className="economy-presets">
                  {[100, 500, props.me.bits].map((value, index) => (
                    <button
                      key={`${index}-${value}`}
                      type="button"
                      className="secondary"
                      disabled={props.me.bits < 1 || value < 1 || busy !== null}
                      onClick={() => setAmount(String(value))}
                    >
                      {index === 2 ? "All" : value.toLocaleString()}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="economy-inline-note">Server pool is unavailable.</p>
            )}
          </section>
        </div>

        <div className="economy-column">
          <section className="economy-card">
            <h3>
              <ShoppingBag size={16} aria-hidden="true" /> Shop
            </h3>
            <div className="economy-shop">
              {shop.items.map((item) => {
                const running = active.get(item.id);
                const Icon = SHOP_ICON[item.id] ?? ShoppingBag;
                const afford = props.me.bits >= item.priceBits;
                return (
                  <div className={`economy-shop-row${running ? " is-active" : ""}`} key={item.id} title={item.description}>
                    <span className="economy-shop-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <div className="economy-shop-copy">
                      <strong>
                        {item.name}
                        {running ? <span className="economy-badge">Active</span> : null}
                      </strong>
                      <span>
                        {SHORT_EFFECT[item.id] ?? item.description} · {item.durationHours}h
                        {running ? " · buying extends it" : ""}
                      </span>
                    </div>
                    <div className="economy-shop-buy">
                      <span>{item.priceBits.toLocaleString()}</span>
                      <button
                        type="button"
                        className="secondary"
                        disabled={!afford || busy !== null}
                        onClick={() => void buy(item)}
                      >
                        {busy === item.id
                          ? "Buying…"
                          : afford
                            ? running
                              ? "Extend"
                              : "Buy"
                            : `Need ${(item.priceBits - props.me.bits).toLocaleString()}`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="economy-column">
          <section className="economy-card">
            <h3>
              <Sparkles size={16} aria-hidden="true" /> Active effects
            </h3>
            {activeCount === 0 ? (
              <p className="economy-inline-note">Nothing active right now.</p>
            ) : (
              <>
                {status.shop.length > 0 ? (
                  <div className="economy-effect-group">
                    <span className="economy-subhead">Shop</span>
                    <div className="economy-effects">
                      {status.shop.map((row) => (
                        <span className="economy-effect" key={`shop-${row.kind}`}>
                          <strong>{row.name}</strong>
                          <span>{left(new Date(row.expiresAt).getTime() - now)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {status.server && status.server.names.length > 0 ? (
                  <div className="economy-effect-group">
                    <span className="economy-subhead">Server pool</span>
                    <div className="economy-effects">
                      {status.server.names.map((name) => (
                        <span className="economy-effect economy-effect--server" key={`server-${name}`}>
                          <strong>{name}</strong>
                          <span>{left(new Date(status.server!.expiresAt).getTime() - now)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {status.prestige.length > 0 ? (
                  <div className="economy-effect-group">
                    <span className="economy-subhead">Prestige</span>
                    <div className="economy-effects">
                      {status.prestige.map((row) => (
                        <span className="economy-effect economy-effect--permanent" key={`prestige-${row.line}`}>
                          <strong>{row.line}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
            {status.combined.length > 0 ? (
              <details className="economy-details">
                <summary>Effect details</summary>
                {status.combined.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </details>
            ) : null}
          </section>

          <section className="economy-card">
            <h3>
              <Star size={16} aria-hidden="true" /> Prestige
            </h3>
            <p className="economy-inline-note">
              {status.prestigePreview.canPrestige
                ? "Resets your milestone bar to stage 1."
                : "Prestige unlocks after stage 5."}
            </p>
            {status.prestigePreview.keep.length > 0 ? (
              <div className="economy-chips">
                {status.prestigePreview.keep.map((line) => (
                  <span className="economy-chip" key={line}>
                    {line}
                  </span>
                ))}
              </div>
            ) : status.prestigePreview.canPrestige ? (
              <p className="economy-inline-note">No permanent buffs yet.</p>
            ) : null}
            {status.prestigePreview.canPrestige ? (
              <button type="button" className="secondary" onClick={() => setConfirmPrestige(true)}>
                Prestige
              </button>
            ) : null}
          </section>
        </div>
      </div>

      {confirmPrestige ? (
        <ConfirmPop
          title="Prestige now?"
          body="This resets the milestone bar to the first stage and keeps the permanent buffs shown above."
          confirmLabel="Prestige"
          busy={busy === "prestige"}
          onConfirm={() => void prestige()}
          onCancel={() => setConfirmPrestige(false)}
        />
      ) : null}
    </div>
  );
}
