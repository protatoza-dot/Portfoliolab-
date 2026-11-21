import { describe, expect, it } from "vitest";
import { applyPreset, checkAmount, checkPct, moneyFit, niceRange, niceSpan, niceTicks } from "./planInputs";

describe("checkAmount", () => {
  it("treats a blank field as 0, not as a pre-filled amount", () => {
    expect(checkAmount("  ")).toEqual({ ok: true, value: 0 });
  });
  it("accepts plain and comma-grouped numbers", () => {
    expect(checkAmount("50000")).toEqual({ ok: true, value: 50000 });
    expect(checkAmount("1,250,000")).toEqual({ ok: true, value: 1250000 });
  });
  it("rejects text, negatives and absurd amounts with a reason", () => {
    expect(checkAmount("abc")).toEqual({ ok: false, reason: "number" });
    expect(checkAmount("-5")).toEqual({ ok: false, reason: "number" });
    expect(checkAmount("999,999,999,999")).toEqual({ ok: false, reason: "max" });
  });
});

describe("checkPct", () => {
  it("accepts 0–100 (with or without %), rejects the rest", () => {
    expect(checkPct("5")).toEqual({ ok: true, value: 5 });
    expect(checkPct("7.5%")).toEqual({ ok: true, value: 7.5 });
    expect(checkPct("1000")).toEqual({ ok: false, reason: "max" });
    expect(checkPct("x")).toEqual({ ok: false, reason: "number" });
  });
});

describe("applyPreset", () => {
  it("keeps the plan's own capital and splits it in whole units that add up exactly", () => {
    const out = applyPreset([0.2675, 0, 0.2161, 0, 0.5164], 1_800_000, 1_000_000);
    expect(out.reduce((a, b) => a + b, 0)).toBe(1_800_000);
    expect(out.every((v) => Number.isInteger(v))).toBe(true);
  });
  it("falls back to the settings capital only when the plan is empty", () => {
    expect(applyPreset([0.5, 0.5], 0, 1_000_000)).toEqual([500_000, 500_000]);
  });
});

describe("niceTicks", () => {
  it("uses round steps", () => {
    expect(niceTicks(5_300_000)).toEqual([0, 2_000_000, 4_000_000, 6_000_000]);
    expect(niceTicks(1_000)).toEqual([0, 250, 500, 750, 1000]);
  });
});

describe("niceRange", () => {
  it("fits the data instead of always starting at 0", () => {
    const t = niceRange(720_000, 4_500_000);
    expect(t[0]).toBe(0);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(4_500_000);
    const u = niceRange(2_100_000, 2_900_000);
    expect(u[0]).toBeGreaterThan(1_000_000);
    expect(u[u.length - 1]).toBeGreaterThanOrEqual(2_900_000);
  });
});

describe("niceSpan", () => {
  it("uses round steps across zero and covers the data", () => {
    const t = niceSpan(-0.06, 0.34);
    expect(t[0]).toBeLessThanOrEqual(-0.06);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(0.34);
    expect(t).toContain(0);
    expect(t.every((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6)).toBe(true);
  });
});

describe("moneyFit", () => {
  it("prints exact amounts, and compact ones only when very long", () => {
    expect(moneyFit(2_391_359.4, "THB", "en")).toBe("฿2,391,359");
    expect(moneyFit(1_760_376_025_480, "THB", "en")).toMatch(/^฿1\.76T$/);
  });
});
