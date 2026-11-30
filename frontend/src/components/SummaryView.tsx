import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "../lib/i18n";
import type { PortfolioKey, Result } from "../lib/types";
import { money, type Ccy } from "../lib/money";
import { AnimatedNumber } from "./AnimatedNumber";
import { IconCheck, IconChevron } from "./Icons";
import { PrevTag } from "./Banners";
import { Tip } from "./Tip";

interface Props {
  result: Result;
  revealId: number;
  /** The figures are from an earlier calculation (settings changed, run failed or in flight). */
  previous: boolean;
  /** Capital in both currencies and the display currency, to say the expected return in money. */
  capital: { thb: number; usd: number };
  ccy: Ccy;
}

const pctFmt = (v: number) => `${(v * 100).toFixed(2)}%`; // exact table
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`; // cards: same precision as the chooser and donuts
const sharpeFmt = (v: number) => v.toFixed(2);
const KEYS: PortfolioKey[] = ["max", "min"];

/**
 * Head to head: one card per metric, both portfolios stacked inside it in their identity colours, so the comparison
 * is the first thing read. The exact table stays underneath.
 */
export function SummaryView({ result, revealId, previous, capital, ccy }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const rf = `${(result.rf * 100).toFixed(2)}%`;
  const short: Record<PortfolioKey, string> = { max: t("pf_max_short"), min: t("pf_min_short") };
  const rows: { k: PortfolioKey; title: string }[] = [
    { k: "max", title: t("pf_max_main") },
    { k: "min", title: t("pf_min_main") },
  ];
  const a = result.perf.max;
  const b = result.perf.min;
  const cap = ccy === "THB" ? capital.thb : capital.usd;
  // Display only: the expected return said as money on the user's own capital (return × capital).
  const retMoney = t("kpi_ret_baht", {
    a: short.max, va: money(a.ret * cap, ccy, 0), b: short.min, vb: money(b.ret * cap, ccy, 0), cap: money(cap, ccy, 0),
  });
  const sign = (v: number, digits: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)}`;

  const metrics = [
    { id: "ret", label: t("kpi_ret"), sub: t("kpi_ret_sub"), tip: t("kpi_ret_tip"), higher: true, f: pct1, v: (k: PortfolioKey) => result.perf[k].ret },
    { id: "vol", label: t("kpi_vol"), sub: t("kpi_vol_sub"), tip: t("kpi_vol_tip"), higher: false, f: pct1, v: (k: PortfolioKey) => result.perf[k].vol },
    { id: "sharpe", label: t("kpi_sharpe"), sub: t("kpi_sharpe_sub", { rf }), tip: t("kpi_sharpe_tip", { rf }), higher: true, f: sharpeFmt, v: (k: PortfolioKey) => result.perf[k].sharpe ?? 0 },
  ];

  return (
    <div className={`view${previous ? " is-previous" : ""}`}>
      {previous && <PrevTag />}
      <section aria-labelledby="h2h-h">
        <div className="section-head">
          <h2 id="h2h-h" className="section-title">
            {t("h2h_title")}
            {previous && <span className="sr-only"> ({t("stale_tag")})</span>}
          </h2>
          <p className="section-sub">{t("h2h_sub")}</p>
        </div>
        <motion.div
          key={`h2h-${revealId}`}
          className="h2h-grid"
          initial={reduce ? false : "hidden"}
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}
        >
          {metrics.map((m) => {
            const va = m.v("max");
            const vb = m.v("min");
            const best: PortfolioKey | null = va === vb ? null : (va > vb) === m.higher ? "max" : "min";
            const scale = Math.max(Math.abs(va), Math.abs(vb)) || 1;
            return (
              <motion.article
                key={m.id}
                className="card h2h"
                variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.35 } } }}
              >
                <header className="h2h__head">
                  <h3 className="h2h__label">{m.label}</h3>
                  <span className="h2h__rule">{m.higher ? t("h2h_higher") : t("h2h_lower")}</span>
                </header>
                <ul className="h2h__rows">
                  {KEYS.map((k, i) => {
                    const v = m.v(k);
                    return (
                      <li key={k} className={`h2h__row h2h__row--${k}`}>
                        <span className="h2h__who">
                          <span className={`dot dot--${k}`} aria-hidden /> {short[k]}
                          {best === k && (
                            <span className="h2h__best" title={t("h2h_better")}>
                              <IconCheck size={12} />
                              <span className="sr-only">{t("h2h_better")}</span>
                            </span>
                          )}
                        </span>
                        <span className="h2h__val num">
                          <AnimatedNumber key={`v-${revealId}`} value={v} format={m.f} from={reduce ? undefined : 0} delay={i * 0.08} />
                        </span>
                        <span className="h2h__track" aria-hidden>
                          <motion.span
                            key={`b-${revealId}`}
                            className="h2h__bar"
                            initial={reduce ? false : { scaleX: 0 }}
                            animate={{ scaleX: Math.max(0.02, Math.abs(v) / scale) }}
                            transition={{ duration: reduce ? 0 : 0.6, delay: reduce ? 0 : 0.1 + i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="h2h__sub">{m.sub}</p>
                {m.id === "ret" && cap > 0 && <p className="h2h__money">{retMoney}</p>}
                <Tip text={m.tip} />
              </motion.article>
            );
          })}
        </motion.div>
      </section>

      {/* The cards above already carry these numbers; the exact table is one tap away for anyone checking figures. */}
      <details className="exact">
        <summary className="exact__summary">
          <h2 id="sum-h" className="exact__title">{t("sec_summary")}</h2>
          <span className="exact__hint">{t("exact_show")}</span>
          <IconChevron size={18} className="exact__chev" />
        </summary>
        <div className="card table-card">
          <div className="table-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col" className="tbl__first">{t("th_portfolio")}</th>
                  <th scope="col">{t("th_exp_ret")}</th>
                  <th scope="col">{t("th_vol")}</th>
                  <th scope="col">{t("th_sharpe")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ k, title }) => (
                  <tr key={k}>
                    <th scope="row" className="tbl__first"><span className={`dot dot--${k}`} aria-hidden /> {title}</th>
                    <td className="num">{pctFmt(result.perf[k].ret)}</td>
                    <td className="num">{pctFmt(result.perf[k].vol)}</td>
                    <td className="num">{(result.perf[k].sharpe ?? 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="tbl__first">{t("sum_diff", { a: t("pf_max_short"), b: t("pf_min_short") })}</th>
                  <td className="num">{sign((a.ret - b.ret) * 100, 2)} {t("pp_unit")}</td>
                  <td className="num">{sign((a.vol - b.vol) * 100, 2)} {t("pp_unit")}</td>
                  <td className="num">{sign((a.sharpe ?? 0) - (b.sharpe ?? 0), 2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        <p className="caption">{t("sum_caption")}</p>
        <Tip text={t("terms_text")} label={t("terms_label")} />
      </details>
    </div>
  );
}
