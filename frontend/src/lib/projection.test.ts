import { describe, expect, it } from "vitest";
import { MARKET_RETURN, planStats, project, totalPaid, type Stats } from "./projection";

const S: Stats = {
  ret: [0.15, 0.08, 0.27],
  vol: [0.28, 0.2, 0.5],
  corr: [
    [1, 0.5, 0.6],
    [0.5, 1, 0.4],
    [0.6, 0.4, 1],
  ],
};
const none = { monthly: 0, stepUp: 0, stepUnit: "amount" as const };

describe("planStats", () => {
  it("matches w·μ and √(wᵀΣw) (the core's portfolio_performance)", () => {
    const w = [0.5, 0.3, 0.2];
    const { mu, vol } = planStats(w, S, "hist");
    expect(mu).toBeCloseTo(0.5 * 0.15 + 0.3 * 0.08 + 0.2 * 0.27, 12);
    let v = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v += w[i] * w[j] * S.vol[i] * S.vol[j] * (S.corr[i][j] as number);
    expect(vol).toBeCloseTo(Math.sqrt(v), 12);
  });

  it("cautious pulls returns halfway toward the market, keeps volatility", () => {
    const w = [0, 0, 1];
    const h = planStats(w, S, "hist");
    const c = planStats(w, S, "cautious");
    expect(c.mu).toBeCloseTo(0.5 * 0.27 + 0.5 * MARKET_RETURN, 12);
    expect(c.vol).toBeCloseTo(h.vol, 12);
  });
});

describe("project", () => {
  it("with zero volatility is deterministic compound growth", () => {
    const flat: Stats = { ret: [0.12], vol: [0], corr: [[1]] };
    const p = project([1], flat, "hist", 3, 1000, none, 50);
    const last = p.bands[3];
    expect(last.p10).toBeCloseTo(1000 * Math.exp(0.12 * 3), 6);
    expect(last.p90).toBeCloseTo(last.p10, 6);
    expect(p.lossChance).toBe(0);
  });

  it("bands are ordered, start at the capital and one per year", () => {
    const p = project([0.4, 0.3, 0.3], S, "hist", 5, 1_000_000, none);
    expect(p.bands).toHaveLength(6);
    expect(p.bands[0].p50).toBe(1_000_000);
    for (const b of p.bands.slice(1)) {
      expect(b.p10).toBeLessThan(b.p25);
      expect(b.p25).toBeLessThan(b.p50);
      expect(b.p50).toBeLessThan(b.p75);
      expect(b.p75).toBeLessThan(b.p90);
    }
  });

  it("draws a point every month for horizons of up to 2 years", () => {
    const p = project([0.4, 0.3, 0.3], S, "hist", 1, 100_000, none, 200);
    expect(p.bands).toHaveLength(13);
    expect(p.bands[12].year).toBe(1);
  });

  it("is reproducible for the same inputs", () => {
    const a = project([0.4, 0.3, 0.3], S, "cautious", 4, 500_000, none);
    const b = project([0.4, 0.3, 0.3], S, "cautious", 4, 500_000, none);
    expect(a.bands[4].p50).toBe(b.bands[4].p50);
  });

  it("cautious sits below historical when history beat the market", () => {
    const h = project([0, 0, 1], S, "hist", 5, 1_000_000, none);
    const c = project([0, 0, 1], S, "cautious", 5, 1_000_000, none);
    expect(c.bands[5].p50).toBeLessThan(h.bands[5].p50);
  });

  it("counts contributions and step-ups in the amount paid", () => {
    const amt = { monthly: 5000, stepUp: 1000, stepUnit: "amount" as const };
    const pct = { monthly: 5000, stepUp: 10, stepUnit: "pct" as const };
    // year1 60k, year2 72k, year3 84k
    expect(totalPaid(100_000, 3, amt)).toBe(100_000 + 60_000 + 72_000 + 84_000);
    expect(totalPaid(100_000, 2, pct)).toBeCloseTo(100_000 + 60_000 + 66_000, 6);
    const p = project([1, 0, 0], S, "hist", 3, 100_000, amt, 100);
    expect(p.bands[3].paid).toBe(totalPaid(100_000, 3, amt));
  });
});
