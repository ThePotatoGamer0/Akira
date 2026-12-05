import { useLayoutEffect, useMemo, useRef } from "react";
import gsap from "gsap";

const DOCS_URL = "https://docs.akira.potatogamer.uk";
const GITHUB_URL = "https://github.com/thepotatogamer0/Akira";
const DISCORD_URL = "https://discord.gg/H7BcjqtYgs";

type HeroArt = {
  src: string;
  /** Extra class for crop / focus per piece. */
  focus: string;
  artist: string;
  href: string;
};

const HEROES: HeroArt[] = [
  {
    src: "/landing/hero-makima.jpg",
    focus: "landing-media--makima",
    artist: "cherrymaru8",
    href: "https://x.com/cherrymaru8",
  },
  {
    src: "/landing/hero-reze.jpg",
    focus: "landing-media--reze",
    artist: "Kumolin33",
    href: "https://x.com/Kumolin33",
  },
];

function pickHero(): HeroArt {
  return HEROES[Math.floor(Math.random() * HEROES.length)] ?? HEROES[0]!;
}

export function LandingPage(props: { onSignIn: () => void }) {
  const root = useRef<HTMLElement>(null);
  const hero = useMemo(() => pickHero(), []);

  useLayoutEffect(() => {
    const previousTheme = document.documentElement.getAttribute("data-theme");
    const previousMode = document.documentElement.getAttribute("data-mode");
    document.documentElement.setAttribute("data-theme", "akira");
    document.documentElement.setAttribute("data-mode", "dark");
    document.documentElement.classList.add("landing-lock");

    const ctx = gsap.context(() => {
      gsap.fromTo(".landing-media img", { scale: 1.1 }, { scale: 1, duration: 2.8, ease: "power2.out" });
      gsap.fromTo(
        ".landing-glow",
        { opacity: 0.35, scale: 0.92 },
        { opacity: 1, scale: 1, duration: 2.2, ease: "power2.out" },
      );
      gsap.from(
        ".landing-kana, .landing-brand, .landing-rule, .landing-lead, .landing-beats, .landing-actions, .landing-credit",
        {
          y: 28,
          opacity: 0,
          duration: 0.85,
          stagger: 0.1,
          ease: "power3.out",
          delay: 0.12,
        },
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
  }, []);

  return (
    <main ref={root} className="landing">
      <div className={`landing-media ${hero.focus}`} aria-hidden="true">
        <img src={hero.src} alt="" />
      </div>
      <div className="landing-scrim" aria-hidden="true" />
      <div className="landing-glow" aria-hidden="true" />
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
      <p className="landing-credit">
        Art by{" "}
        <a href={hero.href} target="_blank" rel="noreferrer">
          @{hero.artist}
        </a>
      </p>
    </main>
  );
}
