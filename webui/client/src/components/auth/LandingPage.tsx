import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { pickChosenHero, pickHero, preloadHero } from "../../lib/heroArt.js";
import { readArtChoice } from "../../lib/artPref.js";
import { LegalFooter } from "../../lib/legalLinks.js";

const DOCS_URL = "https://docs.akira.potatogamer.uk";
const GITHUB_URL = "https://github.com/thepotatogamer0/Akira";
const DISCORD_URL = "https://discord.gg/H7BcjqtYgs";

export function LandingPage(props: { onSignIn: () => void }) {
  const root = useRef<HTMLElement>(null);
  // Chosen once per visit, so the plate does not swap mid-animation. A piece the
  // player picked in settings is honoured here too, before they are signed in.
  const [hero] = useState(() => pickChosenHero(readArtChoice()) ?? pickHero());
  // The plate fills the screen, so it is loaded before the page is revealed.
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    let cancelled = false;
    void preloadHero(hero).then(() => {
      if (cancelled) return;
      setReady(true);
      // Warm a different piece so the next visit opens instantly. A player who
      // picked a piece is never shown another one, so there is nothing to warm.
      if (hero.src === pickChosenHero(readArtChoice())?.src) return;
      const spare = pickHero();
      if (spare.src !== hero.src) void preloadHero(spare);
    });
    return () => {
      cancelled = true;
    };
  }, [hero]);

  useLayoutEffect(() => {
    if (!ready) return;
    const previousTheme = document.documentElement.getAttribute("data-theme");
    const previousMode = document.documentElement.getAttribute("data-mode");
    document.documentElement.setAttribute("data-theme", "akira");
    document.documentElement.setAttribute("data-mode", "dark");
    document.documentElement.classList.add("landing-lock");

    const ctx = gsap.context(() => {
      gsap.fromTo(".landing-media img", { scale: 1.1 }, { scale: 1, duration: 2.8, ease: "power2.out" });
      gsap.from(
        ".landing-credit, .landing-kana, .landing-brand, .landing-rule, .landing-lead, .landing-beats, .landing-actions",
        { y: 28, opacity: 0, duration: 0.85, stagger: 0.1, ease: "power3.out", delay: 0.12 },
      );
    }, root);

    return () => {
      ctx.revert();
      document.documentElement.classList.remove("landing-lock");
      if (previousTheme) document.documentElement.setAttribute("data-theme", previousTheme);
      else document.documentElement.removeAttribute("data-theme");
      if (previousMode) document.documentElement.setAttribute("data-mode", previousMode);
      else document.documentElement.removeAttribute("data-mode");
    };
  }, [ready, root]);

  const media = (
    <>
      <div className={`landing-media ${hero.focus}`} aria-hidden="true">
        <img src={hero.src} alt="" />
      </div>
      <div className="landing-scrim" aria-hidden="true" />
    </>
  );

  if (!ready) {
    return (
      <main className="landing landing--loading" aria-busy="true">
        {media}
      </main>
    );
  }

  return (
    <main ref={root} className="landing">
      {media}
      <p className="landing-credit">
        Art by{" "}
        <a href={hero.href} target="_blank" rel="noreferrer">
          @{hero.artist}
        </a>
      </p>
      <div className="landing-copy">
        <p className="landing-kana">ア キ ラ</p>
        <h1 className="landing-brand">
          <span className="gradient-text">Akira</span>
        </h1>
        <div className="landing-rule" aria-hidden="true" />
        <p className="landing-lead">Collect anime cards with friends on Discord. Drop, grab, trade, and keep score on the WebUI.</p>
        <p className="landing-beats">
          <span>Drop</span>
          <span aria-hidden="true">·</span>
          <span>Grab</span>
          <span aria-hidden="true">·</span>
          <span>Trade</span>
          <span aria-hidden="true">·</span>
          <span>Prestige</span>
        </p>
        <div className="landing-actions">
          <button type="button" className="landing-cta" onClick={props.onSignIn}>
            Sign in
          </button>
          <a className="landing-link" href={DOCS_URL} target="_blank" rel="noreferrer">
            Docs
          </a>
          <a className="landing-link" href={GITHUB_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a className="landing-link" href={DISCORD_URL} target="_blank" rel="noreferrer">
            Discord
          </a>
        </div>
      </div>
      <LegalFooter />
    </main>
  );
}
