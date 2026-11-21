import { fromHsl, toHsl } from "./logos";
import type { PortfolioKey } from "./types";

// Portfolio identities (DESIGN: indigo = Max Sharpe, teal = Min Variance). Asset colours never sit near them.
export const PORTFOLIO_COLOR: Record<PortfolioKey, string> = { max: "var(--max)", min: "var(--min)" };

// Fallback hues for tickers whose logo is missing or black-and-white. A ticker always gets the same one (hashed by
// symbol), so its colour is stable across runs.
export const ASSET_COLORS = [
  "#f59e0b", // amber
  "#0ea5e9", // sky
  "#ec4899", // pink
  "#84cc16", // lime
  "#dc2626", // red
  "#d946ef", // fuchsia
  "#92400e", // brown
];
const CALM = ["#0ea5e9", "#f59e0b", "#84cc16"]; // sky, amber, lime
const LOUD = ["#92400e", "#dc2626", "#ec4899", "#d946ef"]; // brown, red, pink, fuchsia
export const LINE_DASHES = ["solid", "dash", "dot"] as const;

// Hue bands reserved for the two portfolio identities (indigo ~243°, teal ~175°). Identity colours win over brand
// colours: a brand blue like JPM's is pushed out to sky/azure rather than read as "Max Sharpe".
const RESERVED = [
  { c: 243, half: 35 },
  { c: 175, half: 22 },
];
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Keep a hue out of the identity bands by pushing it to the nearest band edge. */
function clearOfIdentities(h: number): number {
  for (const r of RESERVED) {
    const d = hueDist(h, r.c);
    if (d < r.half) {
      const signed = ((h - r.c + 540) % 360) - 180;
      h = r.c + (signed >= 0 ? r.half : -r.half);
    }
  }
  return (h + 360) % 360;
}

const hash = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);

/**
 * Colour per ticker: the logo's brand colour first, normalised so it reads on both themes, moved off the identity
 * hues, and nudged apart from tickers already coloured in the same result. Logo-less tickers use a stable fallback.
 */
export function colorMap(tickers: string[], logo: Record<string, string | null | undefined> = {}): Record<string, string> {
  let placed: string[] = []; // final colours already on screen, logo-derived and fallback alike
  const out: Record<string, string> = {};
  // Every pair is checked by perceived difference (OKLab), not by hue alone: fuchsia vs pink, or orange-red vs red,
  // sit far enough apart on the hue wheel yet read as one colour in a chart line.
  const nearest = (hex: string) => placed.reduce((m, p) => Math.min(m, deltaE(hex, p)), Infinity);
  const ok = (hex: string) => nearest(hex) >= MIN_DELTA_E;
  // Normalise into a calm, readable band on both themes (no neon, no near-black).
  const tame = (hex: string): [number, number, number] => {
    const [h, s, l] = toHsl(hex);
    return [clearOfIdentities(h), Math.min(Math.max(s, 0.5), 0.82), Math.min(Math.max(l, 0.4), 0.56)];
  };
  // Real brand colours claim their hue first; logo-less tickers then take whatever fallback is still distinct.
  const withLogo = tickers.filter((tk) => logo[tk]);
  const without = tickers.filter((tk) => !logo[tk]);
  // Same-family brands: hue steps outward first (lightness is clamped to a narrow band), then a lightness step.
  // Returns the colours and how far brands were pushed from their own hue (degrees, summed).
  const placeLogos = (order: string[]) => {
    placed = [];
    const res: Record<string, string> = {};
    let cost = 0;
    for (const tk of order) {
      const [h0, s, l0] = tame(logo[tk] as string);
      const tries: [number, number][] = [[0, l0]];
      for (const step of [18, -18, 34, -34, 50, -50, 70, -70]) tries.push([step, l0]);
      tries.push([0, l0 <= 0.48 ? 0.56 : 0.4]);
      const cands = tries.map(([step, l]) => ({ hex: fromHsl(clearOfIdentities(h0 + step), s, l), step }));
      const pick = cands.find((c) => ok(c.hex)) ?? cands.reduce((a, b) => (nearest(b.hex) > nearest(a.hex) ? b : a));
      cost += Math.abs(pick.step) + (pick.step === 0 && pick.hex !== cands[0].hex ? 10 : 0);
      placed.push(pick.hex);
      res[tk] = pick.hex;
    }
    return { res, cost };
  };
  // Whichever brand is placed first keeps its colour. When a brand had to move, try letting it go first instead and
  // keep the order that moves brands least (Tesla stays red; Microsoft's orange-red shifts to orange).
  let best = placeLogos(withLogo);
  for (const tk of withLogo) {
    if (best.res[tk] === fromHsl(...tame(logo[tk] as string))) continue;
    const alt = placeLogos([tk, ...withLogo.filter((x) => x !== tk)]);
    if (alt.cost < best.cost) best = alt;
  }
  placed = withLogo.map((tk) => best.res[tk]);
  Object.assign(out, best.res);
  for (const tk of without) {
    // A logo with no colour (Apple's grey) says nothing about a hue, so it gets a calm one first (sky, amber,
    // lime; rotated by symbol for stability), and the loud pinks only when the calm ones are taken.
    const h = hash(tk);
    const calm = CALM.map((_, k) => CALM[(h + k) % CALM.length]);
    const cands = [...calm, ...LOUD].map((c) => fromHsl(...tame(c))); // loud ones in a fixed order, pinks last
    // The symbol's own fallback when it is distinct, else the next distinct one, else the most distinct available.
    const pick = cands.find(ok) ?? cands.reduce((a, b) => (nearest(b) > nearest(a) ? b : a));
    placed.push(pick);
    out[tk] = pick;
  }
  return out;
}

/** Below this OKLab distance two asset colours are hard to tell apart as chart lines or small dots. */
// 0.13 still let a magenta-pink TSLA sit next to a fuchsia AAPL (0.134) and read as one line; 0.18 separates them.
const MIN_DELTA_E = 0.18;

function oklab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = lin((n >> 16) & 255);
  const g = lin((n >> 8) & 255);
  const b = lin(n & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Perceived difference between two colours (Euclidean distance in OKLab). */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = oklab(a);
  const [l2, a2, b2] = oklab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** A muted, near-grey version of an asset colour, for figures from an earlier calculation (keeps relative lightness). */
export function drained(hex: string): string {
  const [h, , l] = toHsl(hex);
  return fromHsl(h, 0.03, Math.min(Math.max(l, 0.42), 0.7)); // near-neutral grey, not a tinted colour
}

/** Text colour for a label painted on an asset colour: whichever of near-black or white contrasts more. */
export function inkOn(hexColor: string): string {
  const n = parseInt(hexColor.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (L + 0.05) / 0.063 >= 1.05 / (L + 0.05) ? "#111827" : "#ffffff";
}
