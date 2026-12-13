import { useEffect, useState } from "react";
import { MenuSelect } from "../../components/MenuSelect.js";
import { ThemeMark } from "../../components/ThemeMark.js";
import { THEMES, currentTheme, setTheme } from "../../lib/theme.js";
import { hapticsEnabled, hapticsSupported, setHapticsEnabled } from "../../lib/haptics.js";
import { writeCollectionPrefs } from "../../lib/collectionPrefs.js";
import { HEROES, heroById, pickHero } from "../../lib/heroArt.js";
import { Check, Shuffle } from "lucide-react";
import { readArtChoice, writeArtChoice } from "../../lib/artPref.js";
import type { Me } from "../../types/index.js";
import { useToast } from "../../components/Toast.js";

export function AppearanceSettings(props: {
  me: Me;
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  readOnly?: boolean;
  onSaved: () => void;
}) {
  const [seriesTitle, setSeriesTitle] = useState(props.me.seriesTitle === "romaji" ? "romaji" : "english");
  const [art, setArt] = useState(() => readArtChoice() ?? "");
  const [haptics, setHaptics] = useState(hapticsEnabled);
  const [theme, setThemeId] = useState(currentTheme);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const [canBuzz] = useState(hapticsSupported);
  const [ratio, setRatio] = useState(() => window.innerWidth / window.innerHeight);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 620px)").matches);
  const [artSample] = useState(() => pickHero());

  useEffect(() => {
    const query = window.matchMedia("(max-width: 620px)");
    const sync = () => {
      setRatio(window.innerWidth / window.innerHeight);
      setCompact(query.matches);
    };
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    query.addEventListener("change", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      query.removeEventListener("change", sync);
    };
  }, []);

  const selectedHero = art ? heroById(art) ?? artSample : artSample;

  function chooseArt(src: string | null) {
    setArt(src ?? "");
    writeArtChoice(src);
  }

  async function saveSeriesTitle(next: "english" | "romaji") {
    const previous = seriesTitle;
    setSeriesTitle(next);
    writeCollectionPrefs(props.me.id, { seriesTitle: next });
    if (props.readOnly) return;
    setBusy("titles");
    try {
      const res = await props.fetchApi("/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seriesTitle: next }),
      });
      if (!res.ok) {
        setSeriesTitle(previous);
        writeCollectionPrefs(props.me.id, { seriesTitle: previous });
        toast("Akira couldn't save that.", "error");
        return;
      }
      toast("Saved.", "success");
      props.onSaved();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <h2 className="page-title">
        <span className="gradient-text">Appearance</span>
      </h2>
      <p className="webui-lede">How Akira looks and names things for you.</p>

      <div className="panel">
        <div className="settings-row">
          <span className="settings-label">Series titles</span>
          <MenuSelect
            className="settings-menu"
            label="Series titles"
            value={seriesTitle}
            disabled={busy !== null || props.readOnly}
            options={[
              { value: "english", label: "English" },
              { value: "romaji", label: "Romaji" },
            ]}
            onChange={(value) => void saveSeriesTitle(value === "english" ? "english" : "romaji")}
          />
        </div>

        <div className="settings-row">
          <span className="settings-label">Home artwork</span>
          {compact ? (
            <>
              <div className="settings-art-gallery" role="group" aria-label="Home artwork">
                <button
                  type="button"
                  className={`settings-art-tile settings-art-tile--rotate${art === "" ? " active" : ""}`}
                  aria-pressed={art === ""}
                  onClick={() => chooseArt(null)}
                >
                  <Shuffle size={20} aria-hidden="true" />
                  <span>Rotate</span>
                </button>
                {HEROES.map((hero) => (
                  <button
                    key={hero.src}
                    type="button"
                    className={`settings-art-tile${art === hero.src ? " active" : ""}`}
                    style={{ aspectRatio: ratio }}
                    aria-pressed={art === hero.src}
                    aria-label={`${hero.label}, art by @${hero.artist}`}
                    onClick={() => chooseArt(hero.src)}
                  >
                    <span className={`settings-art-thumb ${hero.crop}`} aria-hidden="true">
                      <img src={hero.src} alt="" />
                    </span>
                    {art === hero.src ? (
                      <span className="settings-art-selected" aria-hidden="true">
                        <Check size={14} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
              <p className="settings-art-credit">
                {art ? (
                  <>
                    Art by{" "}
                    <a href={selectedHero.href} target="_blank" rel="noreferrer">
                      @{selectedHero.artist}
                    </a>
                  </>
                ) : (
                  `Rotating through ${HEROES.length} pieces.`
                )}
              </p>
            </>
          ) : (
            <>
              <div className="settings-art-card">
                <div className="settings-art-controls">
                  <MenuSelect
                    className="settings-menu settings-art-menu"
                    label="Home artwork"
                    value={art}
                    options={[
                      { value: "", label: `Rotate · ${HEROES.length}` },
                      ...HEROES.map((hero) => ({ value: hero.src, label: hero.label })),
                    ]}
                    onChange={(value) => chooseArt(value === "" ? null : value)}
                  />
                  <p className="settings-art-credit">
                    Art by{" "}
                    <a href={selectedHero.href} target="_blank" rel="noreferrer">
                      @{selectedHero.artist}
                    </a>
                  </p>
                </div>
                <div className={`settings-art-frame ${selectedHero.crop}`} style={{ aspectRatio: ratio }}>
                  <img src={selectedHero.src} alt="" />
                </div>
              </div>
            </>
          )}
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
              setThemeId(next);
              setTheme(next);
            }}
          />
        </div>

        {canBuzz ? (
          <div className="settings-row settings-switch">
            <div>
              <span className="settings-label">Button buzz</span>
              <p className="settings-hint">Buzz on button presses.</p>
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
      </div>
    </div>
  );
}
