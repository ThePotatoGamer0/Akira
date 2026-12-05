import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";

const DOCS_URL = "https://docs.akira.potatogamer.uk";
const GITHUB_URL = "https://github.com/thepotatogamer0/Akira";

export function LandingPage(props: { onSignIn: () => void }) {
  const root = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const previousTheme = document.documentElement.getAttribute("data-theme");
    const previousMode = document.documentElement.getAttribute("data-mode");
    document.documentElement.setAttribute("data-theme", "akira");
    document.documentElement.setAttribute("data-mode", "dark");
    document.documentElement.classList.add("landing-lock");

    const ctx = gsap.context(() => {
      gsap.fromTo(".landing-media img", { scale: 1.08 }, { scale: 1, duration: 2.4, ease: "power2.out" });
      gsap.from(".landing-kana, .landing-brand, .landing-lead, .landing-actions", {
        y: 28,
        opacity: 0,
        duration: 0.85,
        stagger: 0.12,
        ease: "power3.out",
        delay: 0.15,
      });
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
      <div className="landing-media" aria-hidden="true">
        <img src="/landing/hero.jpg" alt="" />
      </div>
      <div className="landing-scrim" aria-hidden="true" />
      <div className="landing-copy">
        <p className="landing-kana">ア キ ラ</p>
        <h1 className="landing-brand">
          <span className="gradient-text">Akira</span>
        </h1>
        <p className="landing-lead">Collect anime cards with friends on Discord. Drop, grab, trade, and keep score on the WebUI.</p>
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
        </div>
      </div>
    </main>
  );
}
