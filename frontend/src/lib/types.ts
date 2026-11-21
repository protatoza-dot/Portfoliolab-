import type { Ccy } from "./money";

export type PortfolioKey = "max" | "min";
export type Lang = "en" | "th";
export type Theme = "light" | "dark";
export type View = "alloc" | "summary" | "history" | "plan";

/** My plan: the user's own mix, typed as amounts per stock (their total is the plan's capital). */
export interface Plan {
  amounts: Record<string, number>;
  ccy: Ccy;
  years: number;
  dca: boolean;
  monthly: number;
  stepUpOn: boolean;
  /** Each unit keeps its own value, so switching baht ↔ % never reinterprets a number (1,000 baht ≠ 1,000%). */
  stepAmount: number;
  stepPct: number;
  stepUnit: "amount" | "pct";
}
export type Step = "validate" | "download" | "returns" | "solve";

/** Messages from the ticker picker: rejected input, alias swaps, and symbols with too little history to run. */
export interface Notices {
  rejected: string[];
  mapped: [string, string][];
  limited: string[];
}

export interface TickerInfo {
  symbol: string;
  name: string;
  limited: boolean;
}

export interface Meta {
  tickers: TickerInfo[];
  aliases: Record<string, string>;
  defaults: {
    tickers: string[];
    start: string;
    end: string;
    riskFreePct: number;
    capital: number;
    currency: Ccy;
    fx: number;
  };
  limits: { maxTickers: number; minObservations: number };
}

export interface Perf {
  ret: number;
  vol: number;
  sharpe: number | null;
}

export interface Result {
  tickers: string[];
  names: Record<string, string>;
  weights: Record<PortfolioKey, number[]>;
  perf: Record<PortfolioKey, Perf>;
  assets: { ticker: string; ret: number; vol: number; sharpe: number | null }[];
  corr: (number | null)[][];
  rebased: { dates: string[]; series: Record<string, (number | null)[]> };
  prices: { dates: string[]; series: Record<string, number[]> };
  rf: number;
  tradingDays: number;
  firstDay: string;
  lastDay: string;
  windowNote: { ticker: string; date: string } | null;
  inputs: { tickers: string[]; start: string; end: string; riskFreePct: number };
}

export interface Failure {
  kind: "input" | "optim" | "other";
  key: string;
  values: Record<string, string | number>;
  culprits: string[];
  detail?: string;
}

/** The capital the user typed (amount + its currency) is the source of truth; see money.ts. */
export interface Settings {
  tickers: string[];
  start: string;
  end: string;
  riskFreePct: number;
  capital: { amount: number; ccy: Ccy };
  displayCcy: Ccy;
  fx: number;
}
