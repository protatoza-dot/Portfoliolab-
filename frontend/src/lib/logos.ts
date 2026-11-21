// Company logos come from FinancialModelingPrep's public image endpoint (no key, CORS-enabled). Every visitor's
// browser asks it for the logos of the tickers on screen. When a logo is missing (404) the UI falls back to initials.
export const logoUrl = (symbol: string) => `https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png`;

const STORE = "pl-logo-colors-v1";
const memory = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, string | null>)) memory.set(k, v);
  } catch {
    /* storage blocked: colours are recomputed */
  }
}
function saveStore() {
  try {
    localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(memory)));
  } catch {
    /* ignore */
  }
}
loadStore();

export function cachedLogoColor(symbol: string): string | null | undefined {
  return memory.get(symbol);
}

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/**
 * The logo's dominant brand colour: the most common saturated hue among opaque pixels, averaged within that hue.
 * Black, white and grey pixels are ignored, so a black-and-white logo returns null (the caller falls back).
 */
export function logoColor(symbol: string): Promise<string | null> {
  if (memory.has(symbol)) return Promise.resolve(memory.get(symbol) ?? null);
  const running = inflight.get(symbol);
  if (running) return running;
  const p = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        const n = 40;
        const c = document.createElement("canvas");
        c.width = n;
        c.height = n;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, n, n);
        const d = ctx.getImageData(0, 0, n, n).data;
        const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < d.length; i += 4) {
          const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
          if (a < 200) continue;
          const max = Math.max(r, g, b) / 255;
          const min = Math.min(r, g, b) / 255;
          const l = (max + min) / 2;
          const s = max === min ? 0 : l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
          if (s < 0.28 || l < 0.12 || l > 0.92) continue; // neutral pixel
          const [h] = toHsl(hex(r, g, b));
          const bin = bins[Math.floor(h / 15) % 24];
          bin.w += 1;
          bin.r += r;
          bin.g += g;
          bin.b += b;
        }
        const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
        const opaque = d.length / 4;
        resolve(best.w >= opaque * 0.03 ? hex(best.r / best.w, best.g / best.w, best.b / best.w) : null);
      } catch {
        resolve(null); // tainted canvas or decode failure
      }
    };
    img.onerror = () => resolve(null);
    img.src = logoUrl(symbol);
  }).then((v) => {
    memory.set(symbol, v);
    inflight.delete(symbol);
    saveStore();
    return v;
  });
  inflight.set(symbol, p);
  return p;
}

// ---- colour maths ----
export function toHsl(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, s, l];
}

export function fromHsl(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return hex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
