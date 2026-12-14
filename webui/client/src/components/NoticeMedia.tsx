import { useEffect, useRef, useState } from "react";
import type { AnimationItem } from "lottie-web";

export const DEFAULT_NOTICE_VIDEO = "/notice/akira-activity-preview.mp4";

function isVideo(url: string): boolean {
  return /\.(mp4|webm|mov)(?:\?|$)/i.test(url);
}

function isLottie(url: string): boolean {
  return /\.json(?:\?|$)/i.test(url);
}

function LottieMedia(props: { url: string; onFailure: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const failure = useRef(props.onFailure);
  failure.current = props.onFailure;
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const tick = () => setClock(new Date());
    tick();
    const id = window.setInterval(tick, 20_000);
    return () => window.clearInterval(id);
  }, []);

  const time = `${String(clock.getHours()).padStart(2, "0")}:${String(clock.getMinutes()).padStart(2, "0")}`;

  useEffect(() => {
    let cancelled = false;
    let animation: AnimationItem | null = null;
    let reduced = false;
    try {
      reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      reduced = false;
    }
    void import("lottie-web")
      .then(({ default: lottie }) => {
        if (cancelled || !host.current) return;
        animation = lottie.loadAnimation({
          container: host.current,
          renderer: "svg",
          loop: true,
          autoplay: !reduced,
          path: props.url,
          rendererSettings: { preserveAspectRatio: "xMidYMid slice" },
        });
        animation.addEventListener("data_failed", () => failure.current());
      })
      .catch(() => failure.current());
    return () => {
      cancelled = true;
      animation?.destroy();
    };
  }, [props.url]);

  return (
    <div className="notice-modal__phone" aria-hidden="true">
      <div className="notice-modal__phone-screen">
        <span className="notice-modal__phone-time">{time}</span>
        <svg
          className="notice-modal__phone-battery"
          viewBox="0 0 1024 1024"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M792 288H128c-52.8 0-96 43.2-96 96v256c0 52.8 43.2 96 96 96h664c52.8 0 96-43.2 96-96V384c0-52.8-43.2-96-96-96z m40 352c0 22-18 40-40 40H128c-22 0-40-18-40-40V384c0-22 18-40 40-40h664c22 0 40 18 40 40v256z m96-230.8v205.6c32 0 64-55.4 64-102.8s-32-102.8-64-102.8z" />
          <path d="M768 384H152c-13.2 0-24 10.8-24 24v208c0 13.2 10.8 24 24 24h616c13.2 0 24-10.8 24-24V408c0-13.2-10.8-24-24-24z" />
        </svg>
        <div className="notice-modal__lottie" ref={host} />
      </div>
    </div>
  );
}

export function NoticeMedia(props: { url: string; alt: string | null; onFailure: () => void }) {
  const [loaded, setLoaded] = useState(false);

  if (isLottie(props.url)) {
    return <LottieMedia url={props.url} onFailure={props.onFailure} />;
  }

  if (isVideo(props.url)) {
    return (
      <div className="notice-modal__video">
        <video
          src={props.url}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          onError={props.onFailure}
        />
      </div>
    );
  }

  return (
    <div className="notice-modal__media">
      <img
        src={props.url}
        alt={props.alt ?? ""}
        loading="eager"
        onLoad={() => setLoaded(true)}
        onError={props.onFailure}
        style={{ opacity: loaded ? 1 : 0 }}
      />
    </div>
  );
}
