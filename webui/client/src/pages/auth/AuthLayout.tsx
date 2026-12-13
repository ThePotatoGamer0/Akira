import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { pickChosenHero, pickHero, preloadHero } from "../../lib/heroArt.js";
import { readArtChoice } from "../../lib/artPref.js";
import { LegalFooter } from "../../lib/legalLinks.js";

/**
 * The signed-out auth shell. Desktop is art left + card right; narrow screens get
 * the same card as a bottom sheet over the art.
 */
export function AuthLayout(props: { cardId: string; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const [hero] = useState(() => pickChosenHero(readArtChoice()) ?? pickHero());
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    let cancelled = false;
    void preloadHero(hero).then(() => {
      if (!cancelled) setReady(true);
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
    document.documentElement.classList.add("auth-lock");
    return () => {
      document.documentElement.classList.remove("auth-lock");
      if (previousTheme) document.documentElement.setAttribute("data-theme", previousTheme);
      else document.documentElement.removeAttribute("data-theme");
      if (previousMode) document.documentElement.setAttribute("data-mode", previousMode);
      else document.documentElement.removeAttribute("data-mode");
    };
  }, [ready]);

  return (
    <main ref={root} className={`auth-shell${ready ? " auth-shell--ready" : ""}`}>
      <div className={`auth-art ${hero.crop}`} aria-hidden="true">
        <img src={hero.src} alt="" />
      </div>
      <div className="auth-scrim" aria-hidden="true" />
      <p className="auth-credit">
        Art by{" "}
        <a href={hero.href} target="_blank" rel="noreferrer">
          @{hero.artist}
        </a>
      </p>
      <section className="auth-card" aria-labelledby={props.cardId}>
        {props.children}
      </section>
      <LegalFooter />
    </main>
  );
}

export function AuthBrand() {
  return (
    <div className="auth-brand">
      <p className="auth-kana">ア キ ラ</p>
      <div className="auth-wordmark">
        <span className="gradient-text">Akira</span>
      </div>
    </div>
  );
}
