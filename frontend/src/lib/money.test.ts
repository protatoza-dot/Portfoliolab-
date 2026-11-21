import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apportion, capitalInBoth, convertCapital, parseAmount, roundHalfEven } from "./money";

// The backend's parity fixture: weights and apportioned figures produced by Python (portfolio_core / app.py).
const fixture = JSON.parse(
  readFileSync(new URL("../../../backend/tests/fixtures/parity_app.json", import.meta.url), "utf-8"),
);

describe("money parity with Python", () => {
  it("apportions exactly like portfolio_core.apportion", () => {
    expect(apportion(fixture.w_sharpe, 1_000_000)).toEqual(fixture.apportion_thb);
    expect(apportion(fixture.w_sharpe, 100)).toEqual(fixture.apportion_pct);
  });

  it("parts always add up to the displayed total", () => {
    const w = [0.421337, 0.257163, 0, 0.11, 0.2115];
    for (const total of [100, 28571.43, 1_000_000, 1_234_567_890.55]) {
      const parts = apportion(w, total);
      const cents = Math.round(parts.reduce((a, b) => a + b, 0) * 100);
      expect(cents).toBe(Math.round(total * 100));
    }
  });

  it("rounds half to even like Python's round()", () => {
    expect(roundHalfEven(2.5)).toBe(2);
    expect(roundHalfEven(3.5)).toBe(4);
    expect(roundHalfEven(2.4)).toBe(2);
  });

  it("keeps the typed capital as the truth across currency switches", () => {
    const thb = 1_000_000;
    const usdShown = Math.round(convertCapital(thb, "THB", "USD", 35) * 100) / 100;
    expect(usdShown).toBe(28571.43);
    // Derived from the typed value (not the rounded display), THB stays exact.
    expect(capitalInBoth(thb, "THB", 35).thb).toBe(1_000_000);
  });
});

describe("parseAmount", () => {
  it("accepts plain and grouped amounts", () => {
    for (const [txt, v] of [["1000000", 1e6], ["1,000,000", 1e6], ["1,000,000.50", 1000000.5], ["50 000", 50000], ["฿ 2,500", 2500], ["$12.5", 12.5], ["36.50", 36.5]] as const)
      expect(parseAmount(txt)).toBe(v);
  });
  it("rejects anything it would have to guess", () => {
    for (const txt of ["1e6", "-500", "1,5", "abc", "", "1.2.3", "12abc", "1,00,000", "50 000 baht"]) expect(parseAmount(txt)).toBeNull();
  });
});
