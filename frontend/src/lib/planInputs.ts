import { apportion, money, parseAmount, type Ccy } from "./money";
import { PLAN_MAX_AMOUNT, PLAN_MAX_PCT } from "./planUrl";

export type FieldCheck = { ok: true; value: number } | { ok: false; reason: "number" | "max" };

/** A typed amount: blank means 0 (an empty field counts as nothing), otherwise strict digits up to the cap. */
export function checkAmount(text: string, max = PLAN_MAX_AMOUNT): FieldCheck {
  const t = text.trim();
  if (t === "") return { ok: true, value: 0 };
  const v = parseAmount(t);
  if (v === null || v < 0) return { ok: false, reason: "number" };
  if (v > max) return { ok: false, reason: "max" };
  return { ok: true, value: v };
}

export function checkPct(text: string): FieldCheck {
  const t = text.trim();
  if (t === "") return { ok: true, value: 0 };
  const v = parseAmount(t.replace(/%$/, ""));
  if (v === null || v < 0) return { ok: false, reason: "number" };
  if (v > PLAN_MAX_PCT) return { ok: false, reason: "max" };
  return { ok: true, value: v };
}

/**
 * "Start from" shortcuts: the preset's weights applied to the plan's own capital (its current total), falling back to
 * the settings capital only when the plan is still empty. Whole currency units, and the parts add up exactly.
 */
export function applyPreset(weights: number[], currentTotal: number, fallbackCapital: number): number[] {
  const base = Math.round(currentTotal > 0 ? currentTotal : fallbackCapital);
  return apportion(weights, base, 1);
}

/** Round axis ticks (1, 2, 2.5 or 5 × 10ⁿ) from 0 to at least `max`. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** Round ticks covering [lo, hi] (the fan's own range, not always from 0), 4–6 of them. */
export function niceRange(lo: number, hi: number, count = 4): number[] {
  if (!(hi > lo)) return niceTicks(Math.max(hi, 1), count);
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  const first = Math.max(0, Math.floor(lo / step) * step);
  const ticks: number[] = [];
  for (let v = first; v < hi + step - 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/** Round ticks covering [lo, hi], negatives allowed (the map's return axis can dip below 0). */
export function niceSpan(lo: number, hi: number, count = 4): number[] {
  if (!(hi > lo)) return [lo, lo + 1];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step - 1e-12; v += step) ticks.push(Math.round(v * 1e9) / 1e9 + 0);
  return ticks;
}

/** Money for a result card: exact whole units, switching to compact notation once the figure gets very long. */
export function moneyFit(v: number, ccy: Ccy, lang: string): string {
  if (Math.abs(v) < 1e9) return money(v, ccy, 0);
  const c = new Intl.NumberFormat(lang === "th" ? "th-TH" : "en-US", { notation: "compact", maximumFractionDigits: 2 });
  return `${ccy === "THB" ? "฿" : "$"}${c.format(v)}`;
}
