import type { PortfolioKey } from "./types";

/**
 * One real result of the app's default example, recorded from the running API on 2026-11-21 (prices to 2026-11-20).
 * The intro page's demo re-splits these fixed weights on the client, so it needs no network and never changes under
 * the visitor. It is labelled as a past-prices example on the page; refresh it by re-running the recorder script.
 */
export const SAMPLE = {
  asOf: "2026-11-20",
  start: "2021-11-22",
  end: "2026-11-21",
  riskFreePct: 4,
  fx: 35,
  tickers: ["AAPL", "MSFT", "NVDA", "TSLA", "JPM"],
  names: { AAPL: "Apple", MSFT: "Microsoft", NVDA: "NVIDIA", TSLA: "Tesla", JPM: "JPMorgan Chase" } as Record<string, string>,
  weights: {
    max: [0.2675313389199406, 1.0446287931897835e-16, 0.216089041283991, 5.25512793003724e-16, 0.5163796197960678],
    min: [0.2374531586814947, 0.25633276395107607, 0.0, 0.0, 0.5062140773674294],
  } as Record<PortfolioKey, number[]>,
  perf: {
    max: { ret: 0.18039488089428138, vol: 0.24183772113213767, sharpe: 0.5805334264524062 },
    min: { ret: 0.1349229802092568, vol: 0.20480563703864454, sharpe: 0.46347835724534225 },
  } as Record<PortfolioKey, { ret: number; vol: number; sharpe: number }>,
};
