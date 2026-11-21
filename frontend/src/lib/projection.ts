/**
 * My plan projections: an ILLUSTRATIVE range of outcomes for a fixed mix of assets, built from the statistics the app
 * already computed on past prices. This module is new logic and deliberately separate from the optimiser
 * (portfolio_core.py is untouched); it never feeds back into the two Markowitz portfolios.
 *
 * Method (stated on screen as assumptions):
 * - Annualised mean log returns and the covariance (vol ⊗ vol ⊙ corr) come straight from the API result, the same
 *   numbers portfolio_performance uses, so a plan's expected return / volatility match the app's own figures.
 * - "Historical" uses those means as they are. "Cautious" pulls each asset's mean halfway toward a long-run market
 *   return (MARKET_RETURN); volatility and correlation stay historical.
 * - Monthly steps; the portfolio is treated as a constant mix (rebalanced back to its weights), so its monthly log
 *   return is normal with mean μp/12 and sd σp/√12. Normal returns understate crash risk; the page says so.
 * - Optional monthly contributions at each month end, optionally stepped up once a year (by an amount or a percent).
 * - Seeded random numbers, so the same inputs always draw the same picture.
 */

export const MARKET_RETURN = 0.07;
export const CAUTION_BLEND = 0.5;

export type Assumption = "hist" | "cautious";

export interface Contributions {
  /** Added at the end of every month (0 = none). */
  monthly: number;
  /** Once a year the monthly amount grows by this (0 = never). */
  stepUp: number;
  stepUnit: "amount" | "pct";
}

export interface Stats {
  /** Annualised mean log return per asset. */
  ret: number[];
  /** Annualised volatility per asset. */
  vol: number[];
  /** Correlation matrix (nulls treated as 0 off the diagonal, 1 on it). */
  corr: (number | null)[][];
}

export interface Band {
  year: number;
  paid: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface Projection {
  mu: number;
  vol: number;
  bands: Band[]; // year 0 … years
  /** Share of paths below the total paid in at the horizon. */
  lossChance: number;
}

/** Small, fast, seedable PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normals(next: () => number) {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    let u = 0;
    while (u === 0) u = next();
    const v = next();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

/** Expected (log) return and volatility of a weight vector under the chosen assumption. */
export function planStats(weights: number[], s: Stats, assumption: Assumption): { mu: number; vol: number } {
  const n = weights.length;
  const mu = s.ret.map((r) => (assumption === "cautious" ? (1 - CAUTION_BLEND) * r + CAUTION_BLEND * MARKET_RETURN : r));
  let m = 0;
  let v = 0;
  for (let i = 0; i < n; i++) {
    m += weights[i] * mu[i];
    for (let j = 0; j < n; j++) {
      const c = i === j ? 1 : (s.corr[i]?.[j] ?? 0);
      v += weights[i] * weights[j] * s.vol[i] * s.vol[j] * c;
    }
  }
  return { mu: m, vol: Math.sqrt(Math.max(v, 0)) };
}

function percentile(sorted: Float64Array, p: number): number {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Simulate `paths` monthly paths over `years` and return yearly percentile bands. `start` is the plan's capital
 * (in whatever currency the caller uses), `weights` sum to 1.
 */
export function project(
  weights: number[],
  s: Stats,
  assumption: Assumption,
  years: number,
  start: number,
  contrib: Contributions,
  paths = 4000,
  seed = 20261121,
): Projection {
  const { mu, vol } = planStats(weights, s, assumption);
  const months = Math.round(years * 12);
  const mMean = mu / 12;
  const mSd = vol / Math.sqrt(12);
  const draw = normals(rng(seed));
  const value = new Float64Array(paths).fill(start);
  const bands: Band[] = [{ year: 0, paid: start, p10: start, p25: start, p50: start, p75: start, p90: start }];
  let monthly = Math.max(0, contrib.monthly);
  let paid = start;
  // Short horizons get a point every month (so a 1-year range is a curve, not a wedge); longer ones one per year.
  const every = years <= 2 ? 1 : 12;
  for (let k = 1; k <= months; k++) {
    for (let p = 0; p < paths; p++) value[p] = value[p] * Math.exp(mMean + mSd * draw()) + monthly;
    paid += monthly;
    if (k % every === 0) {
      const sorted = Float64Array.from(value).sort();
      bands.push({
        year: k / 12,
        paid,
        p10: percentile(sorted, 0.1),
        p25: percentile(sorted, 0.25),
        p50: percentile(sorted, 0.5),
        p75: percentile(sorted, 0.75),
        p90: percentile(sorted, 0.9),
      });
    }
    if (k % 12 === 0) {
      // The step-up applies from the next year on.
      if (monthly > 0 && contrib.stepUp > 0)
        monthly = contrib.stepUnit === "pct" ? monthly * (1 + contrib.stepUp / 100) : monthly + contrib.stepUp;
    }
  }
  let below = 0;
  for (let p = 0; p < paths; p++) if (value[p] < paid) below++;
  return { mu, vol, bands, lossChance: below / paths };
}

/** Total paid in by the end of `years` (start plus contributions with step-ups), without simulating. */
export function totalPaid(start: number, years: number, c: Contributions): number {
  let paid = start;
  let monthly = Math.max(0, c.monthly);
  for (let y = 1; y <= years; y++) {
    paid += monthly * 12;
    if (monthly > 0 && c.stepUp > 0) monthly = c.stepUnit === "pct" ? monthly * (1 + c.stepUp / 100) : monthly + c.stepUp;
  }
  return paid;
}
