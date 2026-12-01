import { useEffect, useId, useMemo, useState } from "react";
import { useI18n } from "../lib/i18n";
import { apportion, money } from "../lib/money";
import { applyPreset, checkAmount, checkPct, moneyFit, type FieldCheck } from "../lib/planInputs";
import { PLAN_MAX_AMOUNT } from "../lib/planUrl";
import { project, type Contributions, type Projection, type Stats } from "../lib/projection";
import type { Plan, PortfolioKey, Result } from "../lib/types";
import { PrevTag } from "./Banners";
import { IconChevron, IconInfo } from "./Icons";
import { Tip } from "./Tip";

interface Props {
  result: Result;
  plan: Plan;
  onPlan: (patch: Partial<Plan>) => void;
  /** Settings capital in the plan's currency: used by the "start from" shortcuts only while the plan is empty. */
  capital: number;
  colors: Record<string, string>;
  previous: boolean;
  /** The plan's headline for the band; null while the plan is empty. */
  onHead: (h: PlanHead | null) => void;
}

export interface PlanHead {
  mid: number;
  paid: number;
  /** Share of simulations ending below the money put in (0–1). */
  loss: number;
  years: number;
}

const fmtField = (v: number) => (v ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(v) : "");
/** Resting (unfocused) text: very long amounts shown compact so the narrow field never clips them. */
const fmtRest = (v: number) =>
  v >= 1e8 ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v) : fmtField(v);
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;

/**
 * A field that commits on blur/Enter. Anything it cannot accept is explained right under it (and announced), and the
 * last accepted value keeps driving the numbers until it is fixed.
 */
function PlanField({
  id,
  value,
  onCommit,
  label,
  check,
  prefix,
  suffix,
  errorText,
  using,
}: {
  id: string;
  value: number;
  onCommit: (v: number) => void;
  label: string;
  check: (s: string) => FieldCheck;
  prefix?: string;
  suffix?: string;
  errorText: (r: "number" | "max") => string;
  /** "Still using …" line shown with an error, so the user knows which value the numbers below are built on. */
  using: string;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(fmtRest(value));
  const [focused, setFocused] = useState(false);
  const [err, setErr] = useState<"number" | "max" | null>(null);
  useEffect(() => {
    if (!focused) setText(fmtRest(value));
    setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // Typed but not yet applied: marked, and said, so it never looks like it already counts.
  const dirty = focused && !err && text.trim() !== fmtField(value) && text.trim() !== fmtRest(value);
  const commit = (s: string) => {
    const r = check(s);
    if (!r.ok) return setErr(r.reason);
    setErr(null);
    if (r.value !== value) onCommit(r.value);
    else setText(focused ? fmtField(value) : fmtRest(value));
  };
  const describedBy = err ? `${id}-err` : dirty ? `${id}-dirty` : undefined;
  return (
    <span className={`plan-field${suffix ? " plan-field--suffix" : ""}`}>
      <span className="money-field">
        {prefix && <span className="money-field__sym">{prefix}</span>}
        <input
          id={id}
          className={`field field--sm num${err ? " field--error" : ""}${dirty ? " field--dirty" : ""}`}
          inputMode="decimal"
          value={text}
          aria-label={label}
          aria-invalid={!!err}
          aria-describedby={describedBy}
          placeholder="0"
          onFocus={(e) => {
            setFocused(true);
            if (!err) setText(fmtField(value));
            const el = e.target;
            requestAnimationFrame(() => el.select());
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => {
            setFocused(false);
            const r = check(e.target.value);
            commit(e.target.value);
            if (r.ok && r.value === value) setText(fmtRest(value));
          }}
          onKeyDown={(e) => e.key === "Enter" && commit((e.target as HTMLInputElement).value)}
        />
        {suffix && <span className="money-field__suffix">{suffix}</span>}
      </span>
      {err && (
        <span id={`${id}-err`} className="field-error" role="alert">
          {errorText(err)} {using}
        </span>
      )}
      {dirty && (
        <span id={`${id}-dirty`} className="field-pending">
          {t("plan_pending")}
        </span>
      )}
    </span>
  );
}

/**
 * My plan: the user types how much goes into each stock; the tab shows where such a mix could go in 1–10 years as a
 * range computed from each stock's past average return (one view, owner decision 2026-12-01: the cautious view was
 * removed), compares it with the two formula portfolios
 * (flagged as fitted on the same data), and places all three on a return-versus-risk map. Illustrative only.
 */
export function PlanView({ result, plan, onPlan, capital, colors, previous, onHead }: Props) {
  const { t, lang } = useI18n();
  const uid = useId();
  const ccy = plan.ccy;
  const sym = ccy === "THB" ? "฿" : "$";
  const tickers = result.tickers;
  const [undo, setUndo] = useState<Record<string, number> | null>(null);

  // The plan holds exactly what the user typed: a blank field is 0, nothing is pre-filled.
  const amounts = tickers.map((tk) => plan.amounts[tk] ?? 0);
  const total = amounts.reduce((a, b) => a + b, 0);
  const weights = total > 0 ? amounts.map((a) => a / total) : tickers.map(() => 0);
  const shares = total > 0 ? apportion(weights, 100) : tickers.map(() => 0);
  // Stocks in the plan that the latest run no longer has (removed in the settings): said, not silently dropped.
  const dropped = Object.entries(plan.amounts).filter(([tk, v]) => v > 0 && !tickers.includes(tk));

  const span = (n: number) => (n === 1 ? t("plan_span_one") : t("plan_span_many", { n }));
  const setAmounts = (vals: number[]) =>
    onPlan({ amounts: { ...Object.fromEntries(dropped), ...Object.fromEntries(tickers.map((tk, i) => [tk, vals[i]])) } });
  const startFrom = (w: number[]) => {
    setUndo(plan.amounts);
    setAmounts(applyPreset(w, total, capital));
  };
  const amountError = (r: "number" | "max") =>
    r === "number" ? t("plan_err_number") : t("plan_err_max", { max: money(PLAN_MAX_AMOUNT, ccy, 0) });
  const usingAmount = (v: number) => (v > 0 ? t("plan_err_using", { v: money(v, ccy, 0) }) : t("plan_err_using_zero"));
  const clearPlan = () => {
    setUndo(plan.amounts);
    onPlan({ amounts: {} });
  };

  const stats: Stats = useMemo(
    () => ({ ret: result.assets.map((a) => a.ret), vol: result.assets.map((a) => a.vol), corr: result.corr }),
    [result],
  );
  const contrib: Contributions = {
    monthly: plan.dca ? plan.monthly : 0,
    stepUp: plan.dca && plan.stepUpOn ? (plan.stepUnit === "amount" ? plan.stepAmount : plan.stepPct) : 0,
    stepUnit: plan.stepUnit,
  };
  const key = JSON.stringify([weights, total, plan.years, contrib, result.lastDay]);
  const sims = useMemo(() => {
    if (total <= 0) return null;
    const run = (w: number[]) => project(w, stats, "hist", plan.years, total, contrib);
    return { mine: run(weights), max: run(result.weights.max), min: run(result.weights.min) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stats]);

  const end = (p: Projection) => p.bands[p.bands.length - 1];
  const m = (v: number) => moneyFit(v, ccy, lang);

  // The band shows this plan's answer while the tab is open (and drops it when the tab closes).
  const head = sims ? end(sims.mine) : null;
  const loss = sims ? sims.mine.lossChance : 0;
  const headKey = head ? [head.p50, head.paid, loss, plan.years].join() : "";
  useEffect(() => {
    onHead(head ? { mid: head.p50, paid: head.paid, loss, years: plan.years } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headKey]);
  useEffect(() => () => onHead(null), [onHead]);

  return (
    <div className={`view plan${previous ? " is-previous" : ""}`}>
      {previous && <PrevTag />}
      <section aria-labelledby="plan-h">
        <div className="section-head">
          <h2 id="plan-h" className="section-title">{t("plan_title")}</h2>
          <p className="section-sub">{t("plan_sub")}</p>
        </div>

        <div className="plan-grid">
          {/* Inputs */}
          <div className="card plan-inputs">
            <div className="plan-presets">
              <span className="hint plan-presets__k">{total > 0 ? t("plan_start_from_total") : t("plan_start_from")}</span>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => startFrom(tickers.map(() => 1 / tickers.length))}>{t("plan_preset_even")}</button>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => startFrom(result.weights.max)}>{t("pf_max_short")}</button>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => startFrom(result.weights.min)}>{t("pf_min_short")}</button>
              {total > 0 && !undo && (
                <button type="button" className="link-btn plan-undo" onClick={clearPlan}>
                  {t("plan_clear")}
                </button>
              )}
              {undo && (
                <button
                  type="button"
                  className="link-btn plan-undo"
                  onClick={() => {
                    onPlan({ amounts: undo });
                    setUndo(null);
                  }}
                >
                  {t("plan_undo")}
                </button>
              )}
            </div>
            <ul className="plan-rows">
              {tickers.map((tk, i) => (
                <li key={tk} className="plan-row">
                  <label htmlFor={`${uid}-pa-${tk}`} className="plan-row__tk">
                    <span className="swatch" style={{ background: colors[tk] }} aria-hidden /> {tk}
                  </label>
                  <PlanField
                    id={`${uid}-pa-${tk}`}
                    value={amounts[i]}
                    prefix={sym}
                    label={t("plan_amount_for", { tk })}
                    check={(s) => checkAmount(s)}
                    errorText={amountError}
                    using={usingAmount(amounts[i])}
                    onCommit={(v) => {
                      setUndo(null);
                      setAmounts(amounts.map((a, j) => (j === i ? v : a)));
                    }}
                  />
                  <span className="plan-row__pct num">{total > 0 ? `${shares[i].toFixed(1)}%` : "–"}</span>
                </li>
              ))}
            </ul>
            {dropped.length > 0 && (
              <p className="notice notice--warn">
                {t("plan_dropped", { items: dropped.map(([tk]) => tk).join(", ") })}{" "}
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onPlan({ amounts: Object.fromEntries(tickers.map((tk, i) => [tk, amounts[i]])) })}
                >
                  {t("plan_dropped_clear")}
                </button>
              </p>
            )}
            <p className="plan-total">
              <span>{t("plan_total")}</span>
              <strong className="num">{m(total)}</strong>
            </p>
            <p className="hint plan-total__hint">{t("plan_total_hint")}</p>

            <label className="lbl plan-years">
              <span className="lbl__row">
                {t("plan_years")}
                <output className="num">{span(plan.years)}</output>
              </span>
              <input
                type="range"
                className="range"
                min={1}
                max={10}
                step={1}
                value={plan.years}
                onChange={(e) => onPlan({ years: Number(e.target.value) })}
                style={{ ["--p" as string]: `${((plan.years - 1) / 9) * 100}%` }}
              />
            </label>

            <div className="plan-dca">
              <label className="check">
                <input type="checkbox" checked={plan.dca} onChange={(e) => onPlan({ dca: e.target.checked })} />
                <span>{t("plan_dca")}</span>
              </label>
              {plan.dca && (
                <div className="plan-dca__body">
                  <label className="lbl" htmlFor={`${uid}-monthly`}>{t("plan_monthly")}</label>
                  <PlanField
                    id={`${uid}-monthly`}
                    value={plan.monthly}
                    prefix={sym}
                    label={t("plan_monthly")}
                    check={(s) => checkAmount(s)}
                    errorText={amountError}
                    using={usingAmount(plan.monthly)}
                    onCommit={(v) => onPlan({ monthly: v })}
                  />
                  {/* A yearly increase only means something on top of a monthly amount. */}
                  <label className={`check${plan.monthly > 0 ? "" : " is-disabled"}`}>
                    <input
                      type="checkbox"
                      checked={plan.stepUpOn && plan.monthly > 0}
                      disabled={!(plan.monthly > 0)}
                      aria-describedby={plan.monthly > 0 ? undefined : `${uid}-step-need`}
                      onChange={(e) => onPlan({ stepUpOn: e.target.checked })}
                    />
                    <span>{t("plan_stepup")}</span>
                  </label>
                  {!(plan.monthly > 0) && (
                    <span id={`${uid}-step-need`} className="hint">{t("plan_stepup_need")}</span>
                  )}
                  {plan.stepUpOn && plan.monthly > 0 && (
                    <div className="plan-step">
                      <span className="seg seg--sm" role="radiogroup" aria-label={t("plan_stepup_unit")}>
                        {(["amount", "pct"] as const).map((u) => (
                          <button key={u} type="button" role="radio" aria-checked={plan.stepUnit === u} className={`seg__btn${plan.stepUnit === u ? " is-on" : ""}`} onClick={() => onPlan({ stepUnit: u })}>
                            {u === "amount" ? (ccy === "THB" ? t("plan_unit_baht") : t("plan_unit_dollar")) : "%"}
                          </button>
                        ))}
                      </span>
                      {/* Each unit has its own field and value: switching never turns 1,000 baht into 1,000%. */}
                      {plan.stepUnit === "amount" ? (
                        <PlanField
                          key="amount"
                          id={`${uid}-step-amount`}
                          value={plan.stepAmount}
                          prefix={sym}
                          label={t("plan_stepup_value")}
                          check={(s) => checkAmount(s)}
                          errorText={amountError}
                          using={usingAmount(plan.stepAmount)}
                          onCommit={(v) => onPlan({ stepAmount: v })}
                        />
                      ) : (
                        <PlanField
                          key="pct"
                          id={`${uid}-step-pct`}
                          value={plan.stepPct}
                          suffix="%"
                          label={t("plan_stepup_value")}
                          check={checkPct}
                          errorText={(r) => (r === "max" ? t("plan_err_pct_max") : t("plan_err_pct_number"))}
                          using={t("plan_err_using", { v: `${plan.stepPct}%` })}
                          onCommit={(v) => onPlan({ stepPct: v })}
                        />
                      )}
                      <span className="hint plan-step__hint">{t("plan_stepup_hint")}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Phones: the result rides along under the inputs while you edit (the chart is further down). */}
            {sims && (
              <p className="plan-live" aria-live="polite">
                <span className="plan-live__k">{t("plan_live", { span: span(plan.years) })}</span>
                <strong className="num">{m(end(sims.mine).p50)}</strong>
              </p>
            )}
          </div>

          {/* Results */}
          <div className="plan-results">
            {!sims ? (
              <div className="card plan-empty">
                <p className="plan-empty__title">{t("plan_empty_title")}</p>
                <p>{t("plan_empty")}</p>
              </div>
            ) : (
              <>
                <PlanResult p={sims.mine} years={plan.years} money={m} span={span} />
              </>
            )}
          </div>
        </div>
      </section>

      {sims && (
        // Folded by default: the answer is above; the table is there for those who want to compare.
        <details className="plan-fold plan-cmp">
          <summary className="plan-fold__summary">
            <h2 id="plan-cmp-h" className="section-title">{t("plan_cmp_title")}</h2>
            <span className="plan-fold__hint">{t("plan_cmp_hint")}</span>
            <IconChevron size={20} className="plan-fold__chev" />
          </summary>
          <div className="plan-fold__body">
          <p className="plan-fitted">
            <IconInfo size={15} /> {t("plan_fitted")}
          </p>
          <div className="card table-card">
            <div className="table-scroll">
              <table className="tbl tbl--wrap-head">
                <thead>
                  <tr>
                    <th scope="col" className="tbl__first">{t("plan_col_plan")}</th>
                    <th scope="col" className="col-rv">
                      {t("th_s_ret")}
                    </th>
                    <th scope="col" className="col-rv">{t("th_s_vol")}</th>
                    <th scope="col">{t("plan_col_mid")}</th>
                    <th scope="col">{t("plan_col_loss")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["mine", t("plan_mine")],
                      ["max", t("pf_max_short")],
                      ["min", t("pf_min_short")],
                    ] as ["mine" | PortfolioKey, string][]
                  ).map(([k, name]) => {
                    const p = sims[k];
                    return (
                      <tr key={k} className={k === "mine" ? "plan-tr--mine" : ""}>
                        <th scope="row" className="tbl__first">
                          {k === "mine" ? <span className="plan-dot" aria-hidden /> : <span className={`dot dot--${k}`} aria-hidden />} {name}
                        </th>
                        <td className="num col-rv">{pct1(p.mu)}</td>
                        <td className="num col-rv">{pct1(p.vol)}</td>
                        <td className="num">{m(end(p).p50)}</td>
                        <td className="num">{Math.round(p.lossChance * 100)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="caption">{t("plan_cmp_caption", { span: span(plan.years) })}</p>
          <Tip text={t("plan_terms_text")} label={t("terms_label")} />
          </div>
        </details>
      )}

      <aside className="plan-assume" aria-labelledby="plan-as-h">
        <h2 id="plan-as-h" className="plan-assume__title">
          <IconInfo size={18} /> {t("plan_as_title")}
        </h2>
        {/* The two that matter most stay open; the rest is one tap away (the fitted-data point lives by the table). */}
        <ul>
          {[1, 2].map((n) => (
            <li key={n}>{t(`plan_as_${n}`)}</li>
          ))}
        </ul>
        <details className="plan-assume__more">
          <summary>{t("plan_as_more", { n: 3 })}</summary>
          <ul>
            {[3, 4, 7].map((n) => (
              <li key={n}>{t(`plan_as_${n}`)}</li>
            ))}
          </ul>
        </details>
      </aside>
    </div>
  );
}

/**
 * The answer, said plainly: one bar splitting the money put in from the growth (the simulated median), then the same
 * median year by year. One figure, no range (owner decision 2026-12-01); the loss chance is in the band above.
 */
function PlanResult({ p, years, money: m, span }: { p: Projection; years: number; money: (v: number) => string; span: (n: number) => string }) {
  const { t } = useI18n();
  const last = p.bands[p.bands.length - 1];
  const mid = last.p50;
  const paid = last.paid;
  const up = mid >= paid;
  // Bar shares: growth case splits the median; shortfall case shows the median against the money put in.
  const paidShare = up ? (mid > 0 ? paid / mid : 1) : paid > 0 ? mid / paid : 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  // Whole years; a 1-year horizon (monthly bands) is shown every 3 months instead.
  const rows = p.bands.filter((b) =>
    years === 1 ? [0.25, 0.5, 0.75, 1].some((q) => near(b.year, q)) : b.year > 0 && near(b.year, Math.round(b.year)),
  );
  const label = (y: number) => (y < 1 ? t("plan_months_n", { n: Math.round(y * 12) }) : span(Math.round(y)));

  return (
    <div className="card plan-result">
      <p className="plan-result__title">{t("plan_result_title")}</p>
      <div className={`plan-bar${up ? "" : " plan-bar--short"}`} aria-hidden>
        <span className="plan-bar__paid" style={{ width: `${paidShare * 100}%` }} />
        <span className="plan-bar__rest" />
      </div>
      <p className="plan-bar__legend">
        <span><span className="plan-bar__key plan-bar__key--paid" aria-hidden /> {t("plan_bar_paid", { v: m(paid) })}</span>
        {up ? (
          <span><span className="plan-bar__key plan-bar__key--growth" aria-hidden /> {t("plan_bar_growth", { v: m(mid - paid) })}</span>
        ) : (
          <span className="plan-bar__short"><span className="plan-bar__key plan-bar__key--short" aria-hidden /> {t("plan_bar_short", { v: m(paid - mid) })}</span>
        )}
      </p>
      <div className="table-scroll">
        <table className="tbl tbl--wrap-head plan-years-tbl">
          <thead>
            <tr>
              <th scope="col" className="tbl__first">{t("plan_yr_col_t")}</th>
              <th scope="col">{t("plan_yr_col_paid")}</th>
              <th scope="col">{t("plan_yr_col_mid")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b, i) => (
              <tr key={b.year} className={i === rows.length - 1 ? "plan-years-tbl__last" : ""}>
                <th scope="row" className="tbl__first">{label(b.year)}</th>
                <td className="num">{m(b.paid)}</td>
                <td className="num">{m(b.p50)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint plan-result__note">
        {t("plan_yr_note")} <a href="#plan-as-h" className="link-btn">{t("plan_howto_link")}</a>
      </p>
    </div>
  );
}
