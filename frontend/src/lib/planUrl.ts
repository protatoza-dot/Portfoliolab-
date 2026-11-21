import type { Ccy } from "./money";
import type { Plan } from "./types";

/** Largest amount accepted per stock (and per monthly addition): anything above is almost surely a typo. */
export const PLAN_MAX_AMOUNT = 10_000_000_000;
export const PLAN_MAX_PCT = 100;

/** Sensible starting values per currency for the optional monthly additions and their yearly increase. */
export const planDefaults = (ccy: Ccy) =>
  ccy === "USD" ? { monthly: 150, stepAmount: 30, stepPct: 5 } : { monthly: 5000, stepAmount: 1000, stepPct: 5 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * My plan in the share link, next to the app's settings:
 * pa=AAPL:125000,NVDA:500000  pc=THB  py=5  pm=5000 (monthly; absent = off)
 * yearly increase (absent = off): pu=a|p, psa=<amount>, psp=<percent>. Older links carried one ps value read by pu.
 */
export function readPlan(search: string, fallbackCcy: Ccy): Plan {
  const q = new URLSearchParams(search);
  const ccy: Ccy = q.get("pc") === "USD" ? "USD" : q.get("pc") === "THB" ? "THB" : fallbackCcy;
  const d = planDefaults(ccy);
  const amounts: Record<string, number> = {};
  for (const part of (q.get("pa") ?? "").split(",")) {
    const [tk, v] = part.split(":");
    const n = Number(v);
    if (tk && Number.isFinite(n) && n > 0) amounts[tk.trim().toUpperCase()] = Math.min(n, PLAN_MAX_AMOUNT);
  }
  const num = (k: string) => {
    const n = Number(q.get(k));
    return q.has(k) && Number.isFinite(n) && n > 0 ? n : 0;
  };
  const monthly = Math.min(num("pm"), PLAN_MAX_AMOUNT);
  const unit = q.get("pu") === "a" ? "amount" : "pct";
  const legacy = num("ps");
  const stepAmount = Math.min(num("psa") || (unit === "amount" ? legacy : 0), PLAN_MAX_AMOUNT);
  const stepPct = clamp(num("psp") || (unit === "pct" ? legacy : 0), 0, PLAN_MAX_PCT);
  const stepOn = monthly > 0 && (unit === "amount" ? stepAmount > 0 : stepPct > 0);
  return {
    amounts,
    ccy,
    years: clamp(Math.round(num("py") || 5), 1, 10),
    dca: monthly > 0,
    monthly: monthly || d.monthly,
    stepUpOn: stepOn,
    stepAmount: stepAmount || d.stepAmount,
    stepPct: stepPct || d.stepPct,
    stepUnit: unit,
  };
}

/** True when the link carries a plan (used to open the My plan tab after the first run). */
export const linkHasPlan = (search: string) => new URLSearchParams(search).has("pa");

export function planQuery(p: Plan): string {
  const parts: string[] = [];
  const entries = Object.entries(p.amounts).filter(([, v]) => v > 0);
  if (entries.length) parts.push(`pa=${entries.map(([tk, v]) => `${tk}:${Math.round(v * 100) / 100}`).join(",")}`);
  parts.push(`pc=${p.ccy}`, `py=${p.years}`);
  if (p.dca && p.monthly > 0) {
    parts.push(`pm=${p.monthly}`);
    if (p.stepUpOn) parts.push(`pu=${p.stepUnit === "amount" ? "a" : "p"}`, `psa=${p.stepAmount}`, `psp=${p.stepPct}`);
  }
  return parts.join("&");
}
