import { useEffect, useState } from "react";
import { MenuSelect } from "../components/MenuSelect.js";
import { ThemeMark } from "../components/ThemeMark.js";
import { THEMES, currentTheme, setTheme, toggles } from "../lib/theme.js";
import { PREFERRED_NAME_MAX, sanitizePreferredName } from "../lib/akiraAddressName.js";
import { chromeRailSupported, setChromeLayout, type ChromeLayout } from "../lib/chromeLayout.js";
import { hapticsEnabled, hapticsSupported, setHapticsEnabled } from "../lib/haptics.js";
import { writeCollectionPrefs } from "../lib/collectionPrefs.js";
import { COLLECTION_ORDERS, collectionOrder } from "../lib/collectionView.js";
import { HEROES, heroById, pickHero } from "../lib/heroArt.js";
import { readArtChoice, writeArtChoice } from "../lib/artPref.js";
import { frameLabel, studioFrames } from "../lib/frames.js";
import type { CollectionStudio, Me } from "../types/index.js";

const EMPTY_STUDIO: CollectionStudio = { serverFrame: 0, personalFrame: null, frames: [{ id: 0, name: "Dark" }], tags: [] };

export function SettingsPage(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  readOnly?: boolean;
  chrome: ChromeLayout;
  onChromeChange: (layout: ChromeLayout) => void;
  onSaved: () => void;
  /** Called once the session is gone on the server: clears this device and reloads. */
  onEndSession: (kind: "signed-out" | "deleted") => void;
}) {
  const [preferredName, setPreferredName] = useState(sanitizePreferredName(props.me.preferredName ?? "") ?? "");
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [studio, setStudio] = useState<CollectionStudio>(EMPTY_STUDIO);
  const [order, setOrder] = useState(collectionOrder(props.me.collectionOrder));
  const [continuous, setContinuous] = useState(props.me.continuousScroll === true);
  const [seriesTitle, setSeriesTitle] = useState(props.me.seriesTitle === "romaji" ? "romaji" : "english");
  const [art, setArt] = useState(() => readArtChoice() ?? "");
  // What the preview shows for "Rotate": one piece, held for this visit.
  const [artSample] = useState(() => pickHero());
  const [collectionMsg, setCollectionMsg] = useState<string | null>(null);
  const [collectionBusy, setCollectionBusy] = useState<string | null>(null);
  const [reminders, setReminders] = useState<{ action: string; enabled: boolean }[] | null>(null);
  const [remindersDown, setRemindersDown] = useState(false);
  const [reminderBusy, setReminderBusy] = useState<string | null>(null);
  const [reminderMsg, setReminderMsg] = useState<string | null>(null);
  const [haptics, setHaptics] = useState(hapticsEnabled);
  const [theme, setThemeId] = useState(currentTheme);
  const currentThemeInfo = THEMES.find((entry) => entry.id === theme);
  const [canBuzz, setCanBuzz] = useState(hapticsSupported);
  const [wideScreen, setWideScreen] = useState(chromeRailSupported);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [dangerMsg, setDangerMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Typed by hand: the handle is what the DELETE route checks, not a button press.
  const [deleteTyped, setDeleteTyped] = useState("");
  const deleteHandle = props.me.discordUsername ?? "";

  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const sync = () => setCanBuzz(hapticsSupported());
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 900px)");
    const sync = () => setWideScreen(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setPreferredName(sanitizePreferredName(props.me.preferredName ?? "") ?? "");
  }, [props.me.preferredName, props.me.id]);

  useEffect(() => {
    setOrder(collectionOrder(props.me.collectionOrder));
    setContinuous(props.me.continuousScroll === true);
    setSeriesTitle(props.me.seriesTitle === "romaji" ? "romaji" : "english");
  }, [props.me.collectionOrder, props.me.continuousScroll, props.me.seriesTitle, props.me.id]);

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

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await props.fetchApi("/reminders");
      if (cancelled) return;
      if (!res.ok) {
        setRemindersDown(true);
        return;
      }
      const json = (await res.json()) as { reminders?: { action: string; enabled: boolean }[] };
      setRemindersDown(false);
      setReminders(json.reminders ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [props.fetchApi]);

  async function setReminder(action: string, enabled: boolean) {
    setReminderMsg(null);
    setReminderBusy(action);
    const res = await props.fetchApi("/reminders", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, enabled }),
    });
    setReminderBusy(null);
    if (!res.ok) {
      setReminderMsg("Akira couldn't save that reminder.");
      return false;
    }
    const json = (await res.json()) as { reminders?: { action: string; enabled: boolean }[] };
    setReminders(json.reminders ?? []);
    return true;
  }

  async function patchName(value: string) {
    if (props.readOnly) {
      setNameMsg("She'll remember that name when she's back.");
      return;
    }
    setNameMsg(null);
    setSavingName(true);
    const res = await props.fetchApi("/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferredName: value.trim() }),
    });
    const j = (await res.json()) as Me | { error?: string };
    setSavingName(false);
    if (!res.ok) {
      setNameMsg("error" in j ? (j.error ?? "Could not save") : "Could not save");
      return;
    }
    const next = j as Me;
    setPreferredName(next.preferredName ?? "");
    props.onSaved();
    setNameMsg(value.trim() && !next.preferredName ? "Akira is using your Discord name." : "Saved.");
  }

  async function patchCollection(body: {
    collectionOrder?: string;
    continuousScroll?: boolean;
    seriesTitle?: string;
  }) {
    const key = "seriesTitle" in body ? "titles" : "collectionOrder" in body ? "order" : "scroll";
    const previous = { collectionOrder: order, continuousScroll: continuous, seriesTitle };
    writeCollectionPrefs(props.me.id, body);
    setCollectionMsg(null);
    if (props.readOnly) return true;
    setCollectionBusy(key);
    const res = await props.fetchApi("/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = (await res.json()) as Me | { error?: string };
    setCollectionBusy(null);
    if (res.ok) {
      props.onSaved();
      setCollectionMsg("Saved.");
      return true;
    }
    if (res.status >= 500) return true;
    writeCollectionPrefs(props.me.id, previous);
    setCollectionMsg("error" in j ? (j.error ?? "Could not save") : "Could not save");
    return false;
  }

  async function saveFrame(value: string) {
    if (props.readOnly) {
      setCollectionMsg("She'll keep that frame when she's back.");
      return;
    }
    const frameId = value === "" ? null : Number(value);
    if (frameId !== null && !Number.isInteger(frameId)) return;
    setCollectionMsg(null);
    setCollectionBusy("frame");
    try {
      const res = await props.fetchApi(`/collection/${props.me.id}/default-frame`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frameId }),
      });
      const json = (await res.json()) as { personalFrame?: number | null; error?: string };
      if (!res.ok) {
        setCollectionMsg(json.error ?? "Akira couldn't save your frame.");
        return;
      }
      setStudio((current) => ({ ...current, personalFrame: json.personalFrame ?? null }));
      setCollectionMsg(frameId === null ? "Your cards use the server frame again." : "Your frame is saved.");
    } catch {
      setCollectionMsg("Akira couldn't save your frame.");
    } finally {
      setCollectionBusy(null);
    }
  }

  async function signOut() {
    setDangerMsg(null);
    setSignOutBusy(true);
    try {
      const res = await props.fetchApi("/auth/logout", { method: "POST" });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        setDangerMsg(json?.error ?? "Akira couldn't sign you out.");
        return;
      }
      // The reload is the page change: the hook has no "signed out" view of its own.
      props.onEndSession("signed-out");
    } catch {
      setDangerMsg("Akira couldn't reach the server to sign you out.");
    } finally {
      setSignOutBusy(false);
    }
  }

  async function deleteAccount() {
    setDangerMsg(null);
    setSignOutBusy(true);
    try {
      const res = await props.fetchApi("/auth/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: deleteTyped }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setDangerMsg(json?.error ?? "Akira couldn't delete the account.");
        return;
      }
      props.onEndSession("deleted");
    } catch {
      setDangerMsg("Akira couldn't reach the server to delete the account.");
    } finally {
      setSignOutBusy(false);
    }
  }

  return (
    <div>
      <h2 className="page-title">
        <span className="gradient-text">Settings</span>
      </h2>
      <p className="webui-lede">
        These stay put until you change them. Search, the order for this visit, tags, and select still live on the collection page.
      </p>

      <div className="panel">
        <h2>
          <span className="gradient-text">General</span>
        </h2>
        <p className="settings-hint">
          Choose how Akira addresses you in the WebUI home greeting and in <code>/ping</code> and <code>/help</code>. One word, up to {PREFERRED_NAME_MAX} letters. Only the first letter can be a capital. Leave it blank to use your Discord handle (<strong>{props.me.discordUsername ?? "-"}</strong>).
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void patchName(preferredName);
          }}
        >
          <label>
            What should Akira call you?
            <input
              value={preferredName}
              onChange={(e) => setPreferredName(sanitizePreferredName(e.target.value) ?? "")}
              placeholder={props.me.discordUsername ?? "e.g. Potato"}
              maxLength={64}
              autoComplete="nickname"
              spellCheck={false}
              disabled={props.readOnly}
            />
          </label>
          <button type="submit" disabled={savingName || props.readOnly}>
            {savingName ? "Saving…" : "Save"}
          </button>
          <button type="button" className="secondary" disabled={savingName || props.readOnly} onClick={() => void patchName("")}>
            Use Discord name only
          </button>
          {nameMsg ? <p role="status">{nameMsg}</p> : null}
        </form>
        <p className="settings-current">
          Currently: <strong>{props.me.displayName}</strong>
        </p>
        <div className="settings-row">
          <span className="settings-label">Series titles</span>
          <MenuSelect
            className="settings-menu"
            label="Series titles"
            value={seriesTitle}
            disabled={collectionBusy !== null || props.readOnly}
            options={[
              { value: "english", label: "English" },
              { value: "romaji", label: "Romaji" },
            ]}
            onChange={(value) => {
              const next = value === "english" ? "english" : "romaji";
              const previous = seriesTitle;
              setSeriesTitle(next);
              void patchCollection({ seriesTitle: next }).then((saved) => {
                if (!saved) setSeriesTitle(previous);
              });
            }}
          />
          <p className="settings-hint">
            Names on Characters, Collection, and Stats. Search still finds English and Romaji.
          </p>
        </div>
        <div className="settings-row">
          <span className="settings-label">Home artwork</span>
          <MenuSelect
            className="settings-menu"
            label="Home artwork"
            value={art}
            options={[
              { value: "", label: `Rotate · ${HEROES.length} pieces` },
              ...HEROES.map((hero) => ({ value: hero.src, label: `${hero.label} · @${hero.artist}` })),
            ]}
            onChange={(value) => {
              // On this device only: the landing page has to honour it before
              // there is an account to save anything against.
              setArt(value);
              writeArtChoice(value === "" ? null : value);
            }}
          />
          <p className="settings-hint">
            The image behind the greeting. Rotate picks a different one each visit; picking a piece keeps it.{" "}
            {art
              ? `Showing ${heroById(art)?.label ?? "your pick"} on this device.`
              : `Showing ${artSample.label} on this device right now; the next visit may differ.`}{" "}
            Saved on this device only, like the theme.
          </p>
        </div>
        <div className="settings-row">
          <span className="settings-label">Theme</span>
          <MenuSelect
            className="settings-menu"
            label="Theme"
            value={theme}
            options={THEMES.map((entry) => ({
              value: entry.id,
              label: entry.label,
              icon: <ThemeMark looks={entry.looks} />,
            }))}
            onChange={(value) => {
              if (value === theme) return;
              const next = value as (typeof THEMES)[number]["id"];
              // Not a repaint of this page: it unloads and comes back in the new
              // palette, so the state here is only for the moment before it goes.
              setThemeId(next);
              setTheme(next);
            }}
          />
          <p className="settings-hint">
            {currentThemeInfo?.hint}{" "}
            {currentThemeInfo && toggles(currentThemeInfo)
              ? "The moon button in the corner switches it between light and dark."
              : "This theme has one look, so there is no moon button; the bell takes its corner."}{" "}
            Saved on this device; the page reloads to wear it.
          </p>
        </div>
        {canBuzz ? (
          <div className="settings-row settings-switch">
            <div>
              <span className="settings-label">Button buzz</span>
              <p className="settings-hint">A short buzz when you press a button or pick something from a menu.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={haptics}
              aria-label="Button buzz"
              onClick={() => {
                const next = !haptics;
                setHaptics(next);
                setHapticsEnabled(next);
              }}
            >
              <span />
            </button>
          </div>
        ) : null}
        <div className="settings-row settings-switch">
          <div>
            <span className="settings-label">Left navigation</span>
            <p className="settings-hint">
              {wideScreen
                ? "Put the title and page links in a column on the left, using the empty space beside the page."
                : "On a wide desktop window, put the title and page links in a column on the left. Phones keep the top bar."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={props.chrome === "rail"}
            aria-label="Left navigation"
            onClick={() => {
              const next: ChromeLayout = props.chrome === "rail" ? "top" : "rail";
              setChromeLayout(next);
              props.onChromeChange(next);
            }}
          >
            <span />
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>
          <span className="gradient-text">Collection</span>
        </h2>
        <div className="settings-row">
          <span className="settings-label">Your frame</span>
          <MenuSelect
            className="settings-menu"
            label="Your default frame"
            value={studio.personalFrame === null ? "" : String(studio.personalFrame)}
            disabled={collectionBusy !== null || props.readOnly}
            options={[
              { value: "", label: `Server frame · ${frameLabel(studio.frames, studio.serverFrame)}` },
              ...studio.frames.map((frame) => ({ value: String(frame.id), label: frame.name })),
            ]}
            onChange={(value) => void saveFrame(value)}
          />
          <p className="settings-hint">Cards without a frame of their own use this one.</p>
        </div>
        <div className="settings-row">
          <span className="settings-label">Default order</span>
          <MenuSelect
            className="settings-menu"
            label="Default collection order"
            value={order}
            disabled={collectionBusy !== null}
            options={COLLECTION_ORDERS.map((option) => ({ value: option.id, label: option.label }))}
            onChange={(value) => {
              const next = collectionOrder(value);
              const previous = order;
              setOrder(next);
              void patchCollection({ collectionOrder: next }).then((saved) => {
                if (!saved) setOrder(previous);
              });
            }}
          />
          <p className="settings-hint">
            The collection opens in this order. The menu on that page can change it while you look. Auto puts search matches first; any other order keeps the collection sorted that way during a search.
          </p>
        </div>
        <div className="settings-row settings-switch">
          <div>
            <span className="settings-label">Continuous scrolling</span>
            <p className="settings-hint">
              Turn this on to drop the page buttons. The grid still loads 16 cards at a time as you scroll.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={continuous}
            aria-label="Continuous scrolling"
            disabled={collectionBusy !== null}
            onClick={() => {
              const next = !continuous;
              setContinuous(next);
              void patchCollection({ continuousScroll: next }).then((saved) => {
                if (!saved) setContinuous(!next);
              });
            }}
          >
            <span />
          </button>
        </div>
        {collectionMsg ? <p role="status">{collectionMsg}</p> : null}
      </div>
      <div className="panel">
        <h2>Reminders</h2>
        <p className="settings-hint">
          These are the same switches as /reminders. When one is on, Akira DMs you and leaves a note in the bell.
        </p>
        {remindersDown ? (
          <p className="settings-hint">She'll take reminder notes when she's back.</p>
        ) : reminders === null ? (
          <p className="settings-hint">Loading…</p>
        ) : (
          reminders.map((row) => (
            <div className="settings-row settings-switch" key={row.action}>
              <div>
                <span className="settings-label">{row.action === "daily" ? "Daily" : row.action === "drop" ? "Drop" : "Grab"}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={row.enabled}
                aria-label={`${row.action} reminder`}
                disabled={reminderBusy !== null || props.readOnly}
                onClick={() => {
                  const next = !row.enabled;
                  setReminders((current) =>
                    current?.map((item) => (item.action === row.action ? { ...item, enabled: next } : item)) ?? current,
                  );
                  void setReminder(row.action, next).then((saved) => {
                    if (!saved) {
                      setReminders((current) =>
                        current?.map((item) => (item.action === row.action ? { ...item, enabled: !next } : item)) ?? current,
                      );
                    }
                  });
                }}
              >
                <span />
              </button>
            </div>
          ))
        )}
        {reminderMsg ? (
          <p role="alert">{reminderMsg}</p>
        ) : null}
      </div>

      <div className="panel panel--danger">
        <h2>
          <span className="gradient-text">Dangerous</span>
        </h2>
        <p className="settings-hint">
          Signing out only forgets this browser. Deleting the account cannot be undone, and your cards go back to the pool.
        </p>
        <div className="settings-row">
          <div>
            <span className="settings-label">Sign out</span>
            <p className="settings-hint">Keeps your account and cards. The next visit asks for a Discord code again.</p>
          </div>
          <button type="button" className="secondary" disabled={signOutBusy} onClick={() => void signOut()}>
            {signOutBusy ? "Working…" : "Sign out"}
          </button>
        </div>
        <div className="settings-row">
          <div>
            <span className="settings-label">Delete account</span>
            <p className="settings-hint">
              {confirmDelete
                ? `Cannot be undone. Type ${deleteHandle || "your Discord handle"} to confirm.`
                : "Your collection, bits, and every setting go with the account, permanently."}
            </p>
          </div>
          {confirmDelete ? (
            <button
              type="button"
              className="secondary"
              disabled={signOutBusy}
              onClick={() => {
                setConfirmDelete(false);
                setDeleteTyped("");
                setDangerMsg(null);
              }}
            >
              Cancel
            </button>
          ) : (
            <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>
              Delete account
            </button>
          )}
        </div>
        {confirmDelete ? (
          <form
            className="danger-confirm"
            onSubmit={(e) => {
              e.preventDefault();
              void deleteAccount();
            }}
          >
            <label>
              Type {deleteHandle || "your Discord handle"} to confirm
              <input
                value={deleteTyped}
                onChange={(e) => setDeleteTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                disabled={signOutBusy || !deleteHandle}
              />
            </label>
            <button
              type="submit"
              className="danger"
              disabled={
                signOutBusy ||
                !deleteHandle ||
                deleteTyped.trim().toLowerCase() !== deleteHandle.trim().toLowerCase()
              }
            >
              {signOutBusy ? "Deleting…" : "Delete forever"}
            </button>
          </form>
        ) : null}
        {dangerMsg ? (
          <p role="alert">{dangerMsg}</p>
        ) : null}
      </div>
    </div>
  );
}
