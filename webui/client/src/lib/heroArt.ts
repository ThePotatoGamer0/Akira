export type HeroArt = {
  src: string;
  /** How the settings list names the piece. */
  label: string;
  /**
   * The crop point for this piece, at every breakpoint. One class covers the
   * landing plate and the home plate alike: they are both full-bleed cover
   * images, so the same focal point is right in both places.
   */
  crop: string;
  artist: string;
  href: string;
  /** Portrait crops that only work on thin screens. */
  mobileOnly?: boolean;
  /**
   * 0 on a dark plate, rising to 1 for plates bright right where the greeting
   * sits. The page turns it into a `plate-glow-*` class, so the copy widens its
   * halo on busy plates and flips to the palette's ink on pale ones.
   */
  glow?: number;
};

/** The halo level for a measured plate brightness. */
export function plateGlowClass(glow: number | undefined): string {
  if ((glow ?? 0) >= 0.7) return "plate-glow-2";
  if ((glow ?? 0) >= 0.4) return "plate-glow-1";
  return "";
}

/**
 * The art rotation shared by the signed-out landing and the signed-in home.
 * One pool, one credit line, so a piece never appears without its artist.
 */
export const HEROES: HeroArt[] = [
  {
    src: "/landing/hero-makima.jpg",
    label: "Makima",
    crop: "hero-crop--makima",
    artist: "cherrymaru8",
    href: "https://x.com/cherrymaru8",
    glow: 0.7,
  },
  {
    src: "/landing/hero-reze.jpg",
    label: "Reze",
    crop: "hero-crop--reze",
    artist: "Kumolin33",
    href: "https://x.com/Kumolin33",
    glow: 0.25,
  },
  {
    src: "/landing/hero-aki.jpg",
    label: "Aki",
    crop: "hero-crop--aki",
    artist: "Kumolin33",
    href: "https://x.com/Kumolin33",
    glow: 0.3,
  },
  {
    src: "/landing/hero-talia.jpg",
    label: "Talia",
    crop: "hero-crop--talia",
    artist: "Kumolin33",
    href: "https://x.com/Kumolin33",
    glow: 0.6,
  },
  {
    src: "/landing/hero-frieren.jpg",
    label: "Frieren",
    crop: "hero-crop--frieren",
    artist: "Hamitsu_SanDayo",
    href: "https://x.com/Hamitsu_SanDayo",
    glow: 0.9,
  },
  {
    src: "/landing/hero-lucy.jpg",
    label: "Lucy",
    crop: "hero-crop--lucy",
    artist: "NR_doujin",
    href: "https://x.com/NR_doujin",
    glow: 0.35,
  },
  {
    src: "/landing/hero-sungjinwoo.jpg",
    label: "Sung Jin-Woo",
    crop: "hero-crop--sungjinwoo",
    artist: "Crain1Art",
    href: "https://x.com/Crain1Art",
    glow: 0.0,
  },
  {
    src: "/landing/hero-yor.jpg",
    label: "Yor",
    crop: "hero-crop--yor",
    artist: "syokolee",
    href: "https://x.com/syokolee",
    mobileOnly: true,
    glow: 0.75,
  },
];

function matches(query: string): boolean {
  return typeof window !== "undefined" && window.matchMedia(query).matches;
}

/** The pieces that suit the current screen. Yor's crop is portrait-only. */
export function heroPool(): HeroArt[] {
  return HEROES.filter((hero) => !(hero.mobileOnly && !matches("(max-width: 700px)")));
}

/** Every piece, whatever the screen, for the settings list. */
export function heroById(src: string): HeroArt | undefined {
  return HEROES.find((hero) => hero.src === src);
}

/** A random piece from the current screen's pool. */
export function pickHero(random: () => number = Math.random): HeroArt {
  const pool = heroPool();
  return pool[Math.floor(random() * pool.length)] ?? HEROES[0]!;
}

/**
 * The piece the player chose, if they chose one and it still suits this screen.
 * A portrait-only crop on a wide window is not an option, so that falls back to
 * the rotation rather than squashing the art to fit.
 */
export function pickChosenHero(chosen: string | null): HeroArt | null {
  if (!chosen) return null;
  return heroPool().find((hero) => hero.src === chosen) ?? null;
}

/**
 * Cache the plate before it is shown. On the landing it covers the whole screen,
 * so a half-loaded image reads as a broken page rather than a slow one.
 */
export function preloadHero(hero: HeroArt): Promise<void> {
  if (typeof Image === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = hero.src;
  });
}
