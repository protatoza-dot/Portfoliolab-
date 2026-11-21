import { describe, expect, it } from "vitest";
import { PLAN_MAX_AMOUNT, linkHasPlan, planQuery, readPlan } from "./planUrl";
import type { Plan } from "./types";

const base: Plan = {
  amounts: { AAPL: 125000, NVDA: 500000, JPM: 0 },
  ccy: "THB",
  years: 7,
  dca: true,
  monthly: 5000,
  stepUpOn: true,
  stepAmount: 1000,
  stepPct: 10,
  stepUnit: "pct",
};

describe("plan in the share link", () => {
  it("round-trips amounts, horizon, monthly additions and both step-up values", () => {
    const back = readPlan(`?${planQuery(base)}`, "USD");
    expect(back.amounts).toEqual({ AAPL: 125000, NVDA: 500000 });
    expect(back).toMatchObject({ ccy: "THB", years: 7, dca: true, monthly: 5000, stepUpOn: true, stepAmount: 1000, stepPct: 10, stepUnit: "pct" });
  });

  it("starts empty (no amounts) when nothing is in the link, with currency-aware defaults", () => {
    expect(readPlan("", "THB")).toMatchObject({ amounts: {}, years: 5, dca: false, stepUpOn: false, monthly: 5000 });
    expect(readPlan("", "USD")).toMatchObject({ monthly: 150, stepAmount: 30 });
  });

  it("never lets a percent above 100 or an absurd amount in through the link", () => {
    const p = readPlan("?pa=AAPL:999999999999999&pm=5000&pu=p&psp=1000", "THB");
    expect(p.amounts.AAPL).toBe(PLAN_MAX_AMOUNT);
    expect(p.stepPct).toBe(100);
  });

  it("reads older links that carried a single ps value", () => {
    expect(readPlan("?pm=5000&ps=2000&pu=a", "THB")).toMatchObject({ stepUpOn: true, stepUnit: "amount", stepAmount: 2000, stepPct: 5 });
    expect(readPlan("?pm=5000&ps=8&pu=p", "THB")).toMatchObject({ stepUpOn: true, stepUnit: "pct", stepPct: 8, stepAmount: 1000 });
  });

  it("drops the step-up when monthly additions are off", () => {
    const q = planQuery({ ...base, dca: false });
    expect(q).not.toContain("pm=");
    expect(q).not.toContain("psa=");
  });

  it("detects a plan in the link", () => {
    expect(linkHasPlan("?t=AAPL&pa=AAPL:1")).toBe(true);
    expect(linkHasPlan("?t=AAPL")).toBe(false);
  });
});
