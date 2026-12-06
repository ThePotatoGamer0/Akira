import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { akiraAddressName } from "../lib/akiraAddressName.js";
import { pickChosenHero, pickHero, plateGlowClass, preloadHero, type HeroArt } from "../lib/heroArt.js";
import { readArtChoice } from "../lib/artPref.js";
import { homeWelcomeLines } from "../lib/homeWelcome.js";
import type { Me } from "../types/index.js";

/** The hero's own copy colours, so the site theme never has to change for it. */
type HeroTone = { kicker: string; lead: string; ink: string; soft: string; credit: string };

const DARK_TONE: HeroTone = {
  kicker: "rgba(244, 239, 255, 0.72)",
  lead: "rgba(196, 181, 253, 0.92)",
  ink: "#f4efff",
  soft: "rgba(244, 239, 255, 0.62)",
  credit: "rgba(244, 239, 255, 0.55)",
};

const LIGHT_TONE: HeroTone = {
  kicker: "rgba(46, 33, 46, 0.72)",
  lead: "rgba(124, 60, 150, 0.9)",
  ink: "#2a1f2e",
  soft: "rgba(42, 31, 46, 0.7)",
  credit: "rgba(42, 31, 46, 0.62)",
};

/** Follows the theme switch live, so copy stays legible over the same art. */
function useTone(): HeroTone {
  const [tone, setTone] = useState<HeroTone>(DARK_TONE);
  useLayoutEffect(() => {
    const read = () => {
      const dark = document.documentElement.getAttribute("data-mode") !== "light";
      setTone(dark ? DARK_TONE : LIGHT_TONE);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode"] });
    return () => observer.disconnect();
  }, []);
  return tone;
}

/**
 * The signed-in home: the landing's plate and scrim, filling the first screen
 * under the real chrome, with the greeting as the wordmark. Only the bottom of
 * the plate is washed toward the page colour, so the page below continues it.
 */
export function Home(props: { me: Me; showChannel?: boolean }) {
  const address = akiraAddressName(props.me);
  const welcome = useMemo(() => homeWelcomeLines(new Date(), address), [address]);
  const tone = useTone();

  const root = useRef<HTMLElement>(null);
  const [hero, setHero] = useState<HeroArt | null>(null);

  // The player's chosen piece if they picked one, otherwise a fresh one each
  // visit. Either way it is shown once it is ready rather than half-drawn.
  useLayoutEffect(() => {
    let cancelled = false;
    const pick = pickChosenHero(readArtChoice()) ?? pickHero();
    void preloadHero(pick).then(() => {
      if (!cancelled) setHero(pick);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The plate owns the screen, so the shell drops its column width and chrome
  // fills for as long as this page is mounted.
  useLayoutEffect(() => {
    const shell = root.current?.closest(".webui-root");
    if (!shell) return;
    shell.classList.add("home-full");
    return () => shell.classList.remove("home-full");
  }, []);

  const style = {
    "--home-tone-kicker": tone.kicker,
    "--home-tone-lead": tone.lead,
    "--home-tone-ink": tone.ink,
    "--home-tone-soft": tone.soft,
    "--home-tone-credit": tone.credit,
  } as React.CSSProperties;

  return (
    <section
      ref={root}
      className={`home-hero ${hero ? plateGlowClass(hero.glow) : ""}${hero ? "" : " home-hero--loading"}`}
      style={style}
    >
      {hero ? (
        <>
          {/* `hero.band` is already a `hero-band--*` class, so it is used whole. */}
          <div className={`home-hero__media ${hero.band}`} aria-hidden="true">
            <img src={hero.src} alt="" />
          </div>
          <div className="home-hero__scrim" aria-hidden="true" />
        </>
      ) : null}
      <div className="home-hero__copy">
        {/* The heading itself is the flow-root box, so the credit can keep its
            corner and the greeting stays inside the page column. The halo layer
            is a copy of the same two runs, with no glyphs of its own. */}
        <h1 className="home-hero__greeting">
          <span className="home-hero__shadow" aria-hidden="true">
            <span className="home-hero__kicker">
              {welcome.lead}
              <br />
            </span>
            <span className="home-hero__name">
              <span className="home-hero__glyph">{welcome.name}</span>
            </span>
          </span>
          <span className="home-hero__kicker">
            {welcome.lead}
            <br />
          </span>
          <span className="home-hero__name">
            <span className="home-hero__glyph gradient-text">{welcome.name}</span>
          </span>
          {hero ? (
            <span className="home-hero__credit">
              Art by{" "}
              <a href={hero.href} target="_blank" rel="noreferrer">
                @{hero.artist}
              </a>
            </span>
          ) : null}
        </h1>
        <p className="home-hero__beats">
          <span>Drop</span>
          <span aria-hidden="true">·</span>
          <span>Grab</span>
          <span aria-hidden="true">·</span>
          <span>Trade</span>
          <span aria-hidden="true">·</span>
          <span>Prestige</span>
        </p>
      </div>
    </section>
  );
}
