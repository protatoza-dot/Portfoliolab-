import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import { apportion, money, type Ccy } from "../lib/money";
import { applyPreset, checkAmount, checkPct, moneyFit, niceRange, niceSpan, type FieldCheck } from "../lib/planInputs";
import { PLAN_MAX_AMOUNT } from "../lib/planUrl";
import { project, planStats, type Assumption, type Contributions, type Projection, type Stats } from "../lib/projection";
import type { Plan, PortfolioKey, Result } from "../lib/types";
import { PrevTag } from "./Banners";
import { IconChevron, IconInfo } from "./Icons";
import { Tip } from "./Tip";

/** Width of an element in CSS px, so charts are drawn at real size (text stays 12px on phones too). */
function useWidth<T extends HTMLElement>(fallback = 640) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

interface Props {
  result: Result;
  plan: Plan;
  onPlan: (patch: Partial<Plan>) => void;
  /** Settings capital in the plan's currency: used by the "start from" shortcuts only while the plan is empty. */
  capital: number;
  colors: Record<string, string>;
  previous: boolean;
  /** The plan's headline (cautious view) for the band; null while the plan is empty. */
  onHead: (h: PlanHead | null) => void;
}

export interface PlanHead {
  mid: number;
  lo: number;
  hi: number;
  paid: number;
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
 * cautious range with the "as history went" range drawn over it, compares it with the two formula portfolios
 * (flagged as fitted on the same data), and places all three on a return-versus-risk map. Illustrative only.
 */
export function PlanView({ result, plan, onPlan, capital, colors, previous, onHead }: Props) {
  const { t, lang } = useI18n();
  const uid = useId();
  const ccy = plan.ccy;
  const sym = ccy === "THB" ? "฿" : "$";
  const tickers = result.tickers;
  // One view at a time (owner decision): the chart and the comparison table always show the same assumption.
  const [view, setView] = useState<Assumption>("cautious");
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
    const run = (w: number[], a: Assumption) => project(w, stats, a, plan.years, total, contrib);
    return {
      mine: { hist: run(weights, "hist"), cautious: run(weights, "cautious") },
      max: { hist: run(result.weights.max, "hist"), cautious: run(result.weights.max, "cautious") },
      min: { hist: run(result.weights.min, "hist"), cautious: run(result.weights.min, "cautious") },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stats]);

  const end = (p: Projection) => p.bands[p.bands.length - 1];
  const m = (v: number) => moneyFit(v, ccy, lang);

  // The band shows this plan's answer while the tab is open (and drops it when the tab closes).
  const head = sims ? end(sims.mine.cautious) : null;
  const headKey = head ? [head.p50, head.p10, head.p90, head.paid, plan.years].join() : "";
  useEffect(() => {
    onHead(head ? { mid: head.p50, lo: head.p10, hi: head.p90, paid: head.paid, years: plan.years } : null);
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
                <strong className="num">{m(end(sims.mine.cautious).p50)}</strong>
                <span className="plan-live__tag">{t("plan_cautious_short")}</span>
                <span className="num plan-live__hist">{m(end(sims.mine.hist).p50)}</span>
                <span className="plan-live__tag">{t("plan_hist_short")}</span>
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
                <div className="card plan-chart">
                  <div className="plan-chart__head">
                    <p className="plan-chart__title">{t("plan_chart_title", { span: span(plan.years) })}</p>
                    <span className="seg seg--sm" role="radiogroup" aria-label={t("plan_assumption")}>
                      {(["cautious", "hist"] as Assumption[]).map((a) => (
                        <button key={a} type="button" role="radio" aria-checked={view === a} className={`seg__btn${view === a ? " is-on" : ""}`} onClick={() => setView(a)}>
                          <span className={`plan-key plan-key--${a} plan-key--sm`} aria-hidden />
                          {a === "cautious" ? t("plan_cautious") : t("plan_hist")}
                        </button>
                      ))}
                    </span>
                  </div>
                  {/* What the shown view assumes, and how to read the chart, before the numbers. */}
                  <p className="plan-howto">
                    <strong>{view === "cautious" ? t("plan_cautious_note") : t("plan_hist_note")}</strong>{" "}
                    {t("plan_howto")} <a href="#plan-as-h" className="link-btn">{t("plan_howto_link")}</a>
                  </p>
                  <FanChart p={view === "cautious" ? sims.mine.cautious : sims.mine.hist} kind={view} ccy={ccy} />
                  <p className="hint plan-chart__note">{t("plan_lines_note")}</p>
                </div>

                {/* One horizon line for all three cards; short labels; cautious leads (accent), history follows (quiet). */}
                <p className="plan-kpis__head">{t("plan_kpis_head", { span: span(plan.years) })}</p>
                <div className="plan-kpis">
                  {[
                    { k: "plan_kpi_mid", f: (p: Projection) => m(end(p).p50) },
                    { k: "plan_kpi_bad", f: (p: Projection) => m(end(p).p10) },
                    { k: "plan_kpi_loss", f: (p: Projection) => `${Math.round(p.lossChance * 100)}%` },
                  ].map((row) => (
                    <div key={row.k} className="card plan-kpi">
                      <span className="plan-kpi__label">{t(row.k)}</span>
                      <span className="plan-kpi__pair">
                        <span className="plan-kpi__v plan-kpi__v--cautious num">{row.f(sims.mine.cautious)}</span>
                        <span className="plan-kpi__tag"><span className="plan-key plan-key--cautious plan-key--sm" aria-hidden /> {t("plan_cautious_short")}</span>
                      </span>
                      <span className="plan-kpi__pair">
                        <span className="plan-kpi__v plan-kpi__v--hist num">{row.f(sims.mine.hist)}</span>
                        <span className="plan-kpi__tag"><span className="plan-key plan-key--hist plan-key--sm" aria-hidden /> {t("plan_hist_short")}</span>
                      </span>
                    </div>
                  ))}
                </div>
                <p className="plan-paidline">
                  {t("plan_paid_total", { span: span(plan.years) })} <strong className="num">{m(end(sims.mine.hist).paid)}</strong>
                  <span className="plan-foot">{t("plan_loss_foot")}</span>
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {sims && (
        // Folded by default: the map below carries the same point; the table is there for those who want the figures.
        <details className="plan-fold plan-cmp">
          <summary className="plan-fold__summary">
            <h2 id="plan-cmp-h" className="section-title">{t("plan_cmp_title")}</h2>
            <span className="plan-fold__hint">{t("plan_cmp_hint")}</span>
            <IconChevron size={20} className="plan-fold__chev" />
          </summary>
          <div className="plan-fold__body">
          <p className="plan-cmp__view">
            <span className={`plan-key plan-key--${view} plan-key--sm`} aria-hidden /> {t("plan_cmp_view", { v: view === "cautious" ? t("plan_cautious") : t("plan_hist") })}
          </p>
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
                      <span className="th-sub">{view === "cautious" ? t("plan_cautious_short") : t("plan_hist_short")}</span>
                    </th>
                    <th scope="col" className="col-rv">{t("th_s_vol")}</th>
                    <th scope="col">{t("plan_col_mid")}</th>
                    <th scope="col">{t("plan_col_bad")}</th>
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
                    const p = sims[k][view];
                    return (
                      <tr key={k} className={k === "mine" ? "plan-tr--mine" : ""}>
                        <th scope="row" className="tbl__first">
                          {k === "mine" ? <span className="plan-dot" aria-hidden /> : <span className={`dot dot--${k}`} aria-hidden />} {name}
                        </th>
                        <td className="num col-rv">{pct1(p.mu)}</td>
                        <td className="num col-rv">{pct1(p.vol)}</td>
                        <td className="num">{m(end(p).p50)}</td>
                        <td className="num">{m(end(p).p10)}</td>
                        <td className="num">{Math.round(p.lossChance * 100)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="caption">{t("plan_cmp_caption", { span: span(plan.years) })}</p>
          <Tip text={t("terms_text")} label={t("terms_label")} />
          </div>
        </details>
      )}

      {sims && (
        <section aria-labelledby="plan-map-h">
          <h2 id="plan-map-h" className="section-title">{t("plan_map_title")}</h2>
          <div className="card plan-map">
            <RiskMap result={result} stats={stats} weights={weights} colors={colors} />
          </div>
          <p className="caption">{t("plan_map_caption")}</p>
        </section>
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
 * One view at a time, drawn as four lines: good case (p90) and bad case (p10) thin, middle case (p50) thick, money put
 * in dashed. The end of each line carries its own label and figure, so there is no legend to decode.
 */
function FanChart({ p, kind, ccy }: { p: Projection; kind: Assumption; ccy: Ccy }) {
  const { t, lang } = useI18n();
  const [box, W] = useWidth<HTMLDivElement>();
  const H = W < 520 ? 260 : 310;
  const short = W < 420;
  const pad = { l: 52, r: W < 520 ? 108 : 136, t: 14, b: 44 };
  const years = p.bands[p.bands.length - 1].year;
  // The y-axis fits the shown fan (with the starting money inside it) instead of always starting at 0.
  const lo = Math.min(...p.bands.map((b) => b.p10), p.bands[0].paid);
  const hi = Math.max(...p.bands.map((b) => b.p90));
  const ticks = niceRange(lo * 0.95, hi);
  const bottom = ticks[0];
  const top = ticks[ticks.length - 1];
  const x = (y: number) => pad.l + (y / years) * (W - pad.l - pad.r);
  const yv = (v: number) => pad.t + (1 - (v - bottom) / (top - bottom)) * (H - pad.t - pad.b);
  const yearTicks = Array.from({ length: years + 1 }, (_, i) => i);
  const line = (k: "p10" | "p50" | "p90" | "paid") => `M${p.bands.map((b) => `${x(b.year)},${yv(b[k])}`).join("L")}`;
  // Two decimals so a 0.25M step never prints two different ticks as the same rounded value (1.25M ≠ "1.3M").
  const compact = new Intl.NumberFormat(lang === "th" ? "th-TH" : "en-US", { notation: "compact", maximumFractionDigits: 2 });
  const sym = ccy === "THB" ? "฿" : "$";
  const last = p.bands[p.bands.length - 1];
  // Labels and the text alternative read best at 3 significant digits (฿2.07M, ฿857K), not at tick precision.
  const sig = new Intl.NumberFormat(lang === "th" ? "th-TH" : "en-US", { notation: "compact", maximumSignificantDigits: 3 });
  const fmt = (v: number) => `${sym}${sig.format(v)}`;

  // End labels: placed at their line's final value, then pushed apart (min 18px: Thai glyphs stand tall) inside the
  // plot, never dropped.
  const GAP = 18;
  const ends = [
    { k: "good", v: last.p90, text: t(short ? "plan_lbl_good_s" : "plan_lbl_good") },
    { k: "mid", v: last.p50, text: t(short ? "plan_lbl_mid_s" : "plan_lbl_mid") },
    { k: "paid", v: last.paid, text: t(short ? "plan_lbl_paid_s" : "plan_lbl_paid") },
    { k: "bad", v: last.p10, text: t(short ? "plan_lbl_bad_s" : "plan_lbl_bad") },
  ]
    .map((e) => ({ ...e, y0: yv(e.v), y: yv(e.v) }))
    .sort((a, b) => a.y0 - b.y0);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + GAP);
  const floor = H - pad.b + 4;
  const over = ends[ends.length - 1].y - floor;
  if (over > 0) for (const e of ends) e.y -= over;
  for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - GAP);
  const xEnd = W - pad.r;

  return (
    <div ref={box} className="chart-box">
      <svg
        className={`fan fan--${kind}`}
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t(kind === "cautious" ? "plan_chart_aria" : "plan_chart_aria_hist", { n: years, mid: fmt(last.p50), lo: fmt(last.p10), hi: fmt(last.p90), paid: fmt(last.paid) })}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={yv(v)} y2={yv(v)} className="fan__grid" />
            <text x={pad.l - 8} y={yv(v) + 4} textAnchor="end" className="fan__tick num">{sym}{compact.format(v)}</text>
          </g>
        ))}
        {yearTicks.map((yr) => (
          <text key={yr} x={x(yr)} y={H - 24} textAnchor="middle" className="fan__tick num">{yr}</text>
        ))}
        <text x={(pad.l + xEnd) / 2} y={H - 6} textAnchor="middle" className="rmap__axis">{t("plan_axis_years")}</text>
        {/* Lines only (owner decision): good and bad case thin, money put in dashed, middle case thick on top. */}
        <path d={line("p90")} className="fan__line fan__line--edge fan__good" />
        <path d={line("p10")} className="fan__line fan__line--edge fan__bad" />
        <path d={line("paid")} className="fan__line fan__paid" />
        <path d={line("p50")} className="fan__line fan__mid" />
        {ends.map((e) => (
          <g key={e.k} className={`fan__end fan__end--${e.k}`}>
            <path d={`M${xEnd + 2},${e.y0}L${xEnd + 7},${e.y0}L${xEnd + 11},${e.y}L${xEnd + 14},${e.y}`} className="fan__end-tick" />
            <text x={xEnd + 17} y={e.y + 4} className="fan__end-text num">
              <tspan className="fan__end-k">{e.text}</tspan> {fmt(e.v)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Return (as history went) against risk: each stock, the two formula portfolios, and the user's plan. */
function RiskMap({ result, stats, weights, colors }: { result: Result; stats: Stats; weights: number[]; colors: Record<string, string> }) {
  const { t } = useI18n();
  const [box, W] = useWidth<HTMLDivElement>();
  const H = W < 520 ? 280 : 340;
  const pad = { l: 46, r: 14, t: 28, b: 40 };
  const mine = planStats(weights, stats, "hist");
  const pts = [
    ...result.assets.map((a) => ({ kind: "asset" as const, label: a.ticker, vol: a.vol, ret: a.ret })),
    { kind: "max" as const, label: t("pf_max_short"), vol: result.perf.max.vol, ret: result.perf.max.ret },
    { kind: "min" as const, label: t("pf_min_short"), vol: result.perf.min.vol, ret: result.perf.min.ret },
    { kind: "mine" as const, label: t("plan_mine"), vol: mine.vol, ret: mine.mu },
  ];
  // Round ticks (same 1/2/2.5/5 steps as the fan), and the axes zoomed to the data so close points spread out.
  const vols = pts.map((p) => p.vol);
  const rets = pts.map((p) => p.ret);
  const xt = niceSpan(Math.max(0, Math.min(...vols) * 0.85), Math.max(...vols) * 1.04);
  const yt = niceSpan(Math.min(...rets) - 0.01, Math.max(...rets) + 0.015);
  const minV = xt[0];
  const maxV = xt[xt.length - 1];
  const minR = yt[0];
  const maxR = yt[yt.length - 1];
  const x = (v: number) => pad.l + ((v - minV) / (maxV - minV)) * (W - pad.l - pad.r);
  const y = (r: number) => pad.t + (1 - (r - minR) / (maxR - minR)) * (H - pad.t - pad.b);

  // Labels never overlap: place the important ones first (my plan, then the two portfolios, then stocks); each tries
  // right of its point, then left, then below/above, stepping outward. A stock label with no free spot is dropped
  // (its dot keeps a tooltip); a label pushed away from its point gets a thin leader line.
  const rank = ["mine", "max", "min", "asset"];
  const order = [...pts].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind));
  const boxes: { x1: number; x2: number; y1: number; y2: number }[] = pts.map((p) => {
    const r = p.kind === "asset" ? 5 : 9;
    return { x1: x(p.vol) - r, x2: x(p.vol) + r, y1: y(p.ret) - r, y2: y(p.ret) + r };
  });
  const hit = (b: { x1: number; x2: number; y1: number; y2: number }) => boxes.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1);
  type Spot = { tx: number; ty: number; anchor: "start" | "end" | "middle"; lead?: { x1: number; y1: number; x2: number; y2: number } };
  const placed = new Map<string, Spot | null>();
  for (const p of order) {
    const px = x(p.vol);
    const py = y(p.ret);
    const w = p.label.length * (p.kind === "asset" ? 7.5 : 9) + 6;
    const gap = p.kind === "asset" ? 9 : 13;
    const reach = p.kind === "asset" ? [0, 14, 26] : [0, 14, 26, 40, 56, 72];
    const cands: Spot[] = [];
    for (const d of reach) {
      for (const dy of d ? [-d, d] : [0]) {
        cands.push({ tx: px + gap, ty: py + dy + 4, anchor: "start" }, { tx: px - gap, ty: py + dy + 4, anchor: "end" });
      }
      cands.push({ tx: px, ty: py + gap + 16 + d, anchor: "middle" }, { tx: px, ty: py - gap - 4 - d, anchor: "middle" });
    }
    let chosen: Spot | null = null;
    for (const c of cands) {
      const x1 = c.anchor === "start" ? c.tx : c.anchor === "end" ? c.tx - w : c.tx - w / 2;
      const b = { x1, x2: x1 + w, y1: c.ty - 13, y2: c.ty + 1 };
      if (b.x2 > W - 2 || b.x1 < pad.l + 2 || b.y1 < pad.t - 6 || b.y2 > H - pad.b || hit(b)) continue;
      const cx = (b.x1 + b.x2) / 2;
      const cy = (b.y1 + b.y2) / 2;
      const far = Math.abs(cy - py) > 22 && Math.abs(cx - px) < w;
      // Stock labels stay next to their dot (no leader lines crossing other marks); the dot keeps its tooltip.
      if (far && p.kind === "asset") continue;
      const ey = cy > py ? b.y1 - 2 : b.y2 + 2;
      chosen = far ? { ...c, lead: { x1: px, y1: py, x2: Math.min(Math.max(px, b.x1), b.x2), y2: ey } } : c;
      boxes.push(b);
      break;
    }
    placed.set(p.kind + p.label, chosen ?? (p.kind === "asset" ? null : { tx: px + gap, ty: py + 4, anchor: "start" }));
  }
  const lbl = (p: (typeof pts)[number]) => placed.get(p.kind + p.label) ?? null;

  return (
    <div ref={box} className="chart-box">
      <svg className="rmap" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={pts.map((p) => `${p.label}: ${(p.ret * 100).toFixed(1)}% / ${(p.vol * 100).toFixed(1)}%`).join(", ")}>
        {yt.map((r) => (
          <g key={r}>
            <line x1={pad.l} x2={W - pad.r} y1={y(r)} y2={y(r)} className="fan__grid" />
            <text x={pad.l - 8} y={y(r) + 4} textAnchor="end" className="fan__tick num">{+(r * 100).toFixed(1)}%</text>
          </g>
        ))}
        {xt.map((v) => (
          <text key={v} x={x(v)} y={H - 20} textAnchor="middle" className="fan__tick num">{+(v * 100).toFixed(1)}%</text>
        ))}
        <text x={(W + pad.l) / 2} y={H - 4} textAnchor="middle" className="rmap__axis">{t("plan_map_x")}</text>
        <text x={pad.l + 4} y={14} className="rmap__axis">{t("plan_map_y")}</text>
        {/* Stocks first (underneath), then the portfolios, then my plan on top as a hollow diamond (never hides a dot). */}
        {[...order].reverse().map((p) => {
          const l = lbl(p);
          return p.kind === "mine" ? (
            <g key="mine">
              {l?.lead && <line {...l.lead} className="rmap__lead" />}
              <rect x={x(p.vol) - 7} y={y(p.ret) - 7} width={14} height={14} transform={`rotate(45 ${x(p.vol)} ${y(p.ret)})`} className="rmap__mine" />
              {l && <text x={l.tx} y={l.ty} textAnchor={l.anchor} className="rmap__label rmap__label--strong">{p.label}</text>}
            </g>
          ) : (
            <g key={p.kind + p.label}>
              {l?.lead && <line {...l.lead} className="rmap__lead" />}
              <circle cx={x(p.vol)} cy={y(p.ret)} r={p.kind === "asset" ? 5 : 8} className={`rmap__pt rmap__pt--${p.kind}`} style={p.kind === "asset" ? { fill: colors[p.label] } : undefined}>
                <title>{p.label}</title>
              </circle>
              {l && <text x={l.tx} y={l.ty} textAnchor={l.anchor} className={`rmap__label${p.kind === "asset" ? "" : " rmap__label--strong"}`}>{p.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
