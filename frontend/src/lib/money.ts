// Display-only money maths, ported from portfolio_core.py so the browser can re-split amounts instantly
// (no server round-trip) when capital, currency or FX change. FX never touches the optimisation.
// Parity with Python is tested in money.test.ts against the backend's fixture.

export type Ccy = "THB" | "USD";

/** Python's round(): round half to even. */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff > 0.5) return f + 1;
  if (diff < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** numpy's pairwise summation for a contiguous float64 array (n <= 128), so sums match to the last bit. */
export function npSum(a: number[]): number {
  const n = a.length;
  if (n < 8) {
    let s = 0;
    for (let i = 0; i < n; i++) s += a[i];
    return s;
  }
  if (n <= 128) {
    const r = a.slice(0, 8);
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j++) r[j] += a[i + j];
    let res = (r[0] + r[1] + (r[2] + r[3])) + (r[4] + r[5] + (r[6] + r[7]));
    for (; i < n; i++) res += a[i];
    return res;
  }
  const n2 = Math.floor(n / 2);
  const half = n2 - (n2 % 8);
  return npSum(a.slice(0, half)) + npSum(a.slice(half));
}

/**
 * DISPLAY ONLY. Split `total` into multiples of `unit` in proportion to `weights` (largest-remainder method)
 * so the displayed parts add up to the displayed total exactly. Mirrors portfolio_core.apportion.
 */
export function apportion(weights: number[], total: number, unit = 0.01): number[] {
  const w = weights.map((x) => (x > 0 ? x : 0));
  const nUnits = total > 0 ? roundHalfEven(total / unit) : 0;
  const s = npSum(w);
  if (s <= 0 || nUnits <= 0) return w.map(() => 0);
  const raw = w.map((x) => (x / s) * nUnits);
  const base = raw.map((x) => Math.floor(x));
  const remainder = nUnits - base.reduce((a, b) => a + b, 0);
  const order = raw
    .map((x, i) => ({ i, frac: -(x - base[i]) }))
    .sort((p, q) => p.frac - q.frac || p.i - q.i) // stable, like numpy argsort(kind="stable")
    .map((o) => o.i);
  for (let k = 0; k < remainder; k++) base[order[k]] += 1;
  return base.map((b) => b * unit);
}

export function convertCapital(amount: number, src: Ccy, dst: Ccy, fx: number): number {
  if (src === dst || fx <= 0) return amount;
  return dst === "USD" ? amount / fx : amount * fx;
}

/**
 * Strict amount parser for typed money: digits with optional thousands separators (comma or space, in groups of
 * three) and at most one decimal point; a leading ฿ or $ is allowed. Anything else (1e6, -500, 1,5, "abc") is
 * rejected rather than guessed at, so a typo never silently becomes a different amount.
 */
export function parseAmount(text: string): number | null {
  const s = text.trim().replace(/^[฿$]\s*/, "");
  if (!/^(\d{1,3}([, ]\d{3})+|\d+)(\.\d+)?$/.test(s)) return null;
  const v = Number(s.replace(/[, ]/g, ""));
  return Number.isFinite(v) ? v : null;
}

/** (USD, THB) from an amount in a given currency. Mirrors portfolio_core.capital_in_both. */
export function capitalInBoth(amount: number, ccy: Ccy, fx: number): { usd: number; thb: number } {
  if (ccy === "USD") return { usd: amount, thb: amount * fx };
  return { usd: fx > 0 ? amount / fx : 0, thb: amount };
}

const fmt2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const money = (v: number, ccy: Ccy, decimals = 2) =>
  (ccy === "THB" ? "฿" : "$") + (decimals === 0 ? fmt0.format(v) : fmt2.format(v));

export const pct = (v: number, decimals = 2) => `${v.toFixed(decimals)}%`;
export const signedPct = (fraction: number, decimals = 1) =>
  `${fraction >= 0 ? "+" : "−"}${Math.abs(fraction * 100).toFixed(decimals)}%`;
