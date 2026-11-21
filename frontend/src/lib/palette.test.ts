import { describe, expect, it } from "vitest";
import { toHsl } from "./logos";
import { ASSET_COLORS, colorMap, deltaE } from "./palette";

const minPair = (m: Record<string, string>) => {
  const v = Object.values(m);
  let min = Infinity;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) min = Math.min(min, deltaE(v[i], v[j]));
  return min;
};

describe("colorMap", () => {
  it("keeps two logo-less tickers apart (AAPL vs TSLA fallbacks)", () => {
    const m = colorMap(["AAPL", "TSLA"], { AAPL: null, TSLA: null });
    expect(deltaE(m.AAPL, m.TSLA)).toBeGreaterThanOrEqual(0.18);
  });

  it("keeps a fallback apart from a brand colour", () => {
    const m = colorMap(["AAPL", "TSLA", "MSFT", "JPM", "NVDA"], {
      AAPL: null,
      TSLA: "#e82127",
      MSFT: "#f44e24",
      JPM: "#005cbe",
      NVDA: "#78ba00",
    });
    expect(minPair(m)).toBeGreaterThanOrEqual(0.18);
    // The brand that would move least keeps its colour: Tesla stays its own red, Microsoft shifts toward orange.
    expect(m.TSLA).toBe("#e82127");
  });

  it("gives a colourless logo a calm fallback, not a loud pink", () => {
    const m = colorMap(["AAPL", "JPM", "NVDA"], { AAPL: null, JPM: "#005cbe", NVDA: "#78ba00" });
    const [hue] = toHsl(m.AAPL);
    expect(hue >= 280 && hue <= 345).toBe(false); // not in the pink/fuchsia/magenta range
  });

  it("is stable per ticker and covers every symbol", () => {
    const tk = ["KO", "MCD", "HD", "WMT", "SPY", "QQQ"];
    const a = colorMap(tk);
    const b = colorMap(tk);
    expect(a).toEqual(b);
    expect(Object.keys(a)).toEqual(tk);
  });

  it("the fallback set itself is distinct enough to fill a 7-asset result", () => {
    const tk = ASSET_COLORS.map((_, i) => `T${i}`);
    expect(minPair(colorMap(tk))).toBeGreaterThan(0.08);
  });
});
