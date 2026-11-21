import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useMemo } from "react";
import { downloadCsv } from "../lib/csv";
import { useI18n } from "../lib/i18n";
import { apportion, money, type Ccy } from "../lib/money";
import { AssetLogo } from "./AssetLogo";
import type { PortfolioKey, Result } from "../lib/types";
import { AnimatedNumber } from "./AnimatedNumber";
import { Donut, DonutRing } from "./Donut";
import { IconDownload, IconInfo } from "./Icons";
import { PrevTag } from "./Banners";

interface Props {
  result: Result;
  /** null until the user picks one: both portfolios are then offered side by side, neither pre-selected. */
  portfolio: PortfolioKey | null;
  onPortfolio: (p: PortfolioKey) => void;
  capital: { thb: number; usd: number };
  ccy: Ccy;
  colors: Record<string, string>;
  revealId: number;
  /** The settings changed, or the last run failed: the figures are from an earlier calculation. */
  previous: boolean;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Displayed figures for one portfolio, apportioned so every column adds up to its total exactly. */
function figures(weights: number[], capital: { thb: number; usd: number }) {
  return {
    pct: apportion(weights, 100),
    thb: apportion(weights, round2(capital.thb)),
    usd: apportion(weights, round2(capital.usd)),
  };
}

export function AllocationView({ result, portfolio, onPortfolio, capital, ccy, colors, revealId, previous }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const other: Ccy = ccy === "THB" ? "USD" : "THB";
  const key = (c: Ccy) => (c === "THB" ? "thb" : "usd") as "thb" | "usd";
  const figs = useMemo(
    () => ({ max: figures(result.weights.max, capital), min: figures(result.weights.min, capital) }),
    [result, capital],
  );
  const f = figs[portfolio ?? "max"]; // only read when a portfolio is picked
  const order = result.tickers.map((tk, i) => ({ tk, i })).sort((a, b) => f.pct[b.i] - f.pct[a.i]);
  const funded = order.filter((o) => f.pct[o.i] >= 0.005);
  const zero = order.filter((o) => f.pct[o.i] < 0.005).map((o) => o.tk);
  const name = (k: PortfolioKey) => (k === "max" ? t("pf_max_short") : t("pf_min_short"));
  const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;
  const fmtMain = useCallback((v: number) => money(v, ccy), [ccy]);
  const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

  function exportCsv() {
    const rows: (string | number)[][] = [
      ["Asset", "Name", "Max Sharpe weight %", "Max Sharpe THB", "Max Sharpe USD", "Min Variance weight %", "Min Variance THB", "Min Variance USD"],
      ...result.tickers.map((tk, i) => [
        tk, result.names[tk] ?? "",
        figs.max.pct[i].toFixed(2), figs.max.thb[i].toFixed(2), figs.max.usd[i].toFixed(2),
        figs.min.pct[i].toFixed(2), figs.min.thb[i].toFixed(2), figs.min.usd[i].toFixed(2),
      ]),
      ["Total", "", sum(figs.max.pct).toFixed(2), sum(figs.max.thb).toFixed(2), sum(figs.max.usd).toFixed(2), sum(figs.min.pct).toFixed(2), sum(figs.min.thb).toFixed(2), sum(figs.min.usd).toFixed(2)],
    ];
    downloadCsv(`portfoliolab-allocation-${result.lastDay}.csv`, rows);
  }

  return (
    <div className={`view${previous ? " is-previous" : ""}`}>
      <section aria-labelledby="alloc-h">
        {/* The stock cards rise onto the balance band; the portfolio's name and description live in the band. */}
        <h2 id="alloc-h" className="sr-only">
          {portfolio === "max" ? t("pf_max_main") : portfolio === "min" ? t("pf_min_main") : t("choose_title")}
          {previous && ` (${t("stale_tag")})`}
        </h2>
        {previous && <PrevTag />}

        {!portfolio ? (
          // Two equal choices: same size, same weight, no default. The figures are past averages, said in the label.
          <div className="choose">
            <div className="choose__grid">
              {(["max", "min"] as PortfolioKey[]).map((k, idx) => {
                return (
                  <motion.button
                    key={k}
                    type="button"
                    className={`card choose__card choose__card--${k}`}
                    onClick={() => onPortfolio(k)}
                    initial={reduce ? false : { opacity: 0, y: -40, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 26, delay: 0.1 + idx * 0.08 }}
                  >
                    <span className="choose__name">
                      <span className={`dot dot--${k}`} aria-hidden /> {k === "max" ? t("pf_max_main") : t("pf_min_main")}
                    </span>
                    <span className="choose__desc">{k === "max" ? t("pf_max_desc") : t("pf_min_desc")}</span>
                    {/* The ring is this portfolio's split (expected return in its centre), so the choice is made on what
                        you would actually get, and the donuts are not repeated below until a pick. */}
                    <DonutRing
                      portfolio={k}
                      label={k === "max" ? t("pf_max_main") : t("pf_min_main")}
                      tickers={result.tickers}
                      weights={result.weights[k]}
                      expected={result.perf[k].ret}
                      colors={colors}
                      revealId={revealId}
                      maxLegend={4}
                    />
                    <span className="choose__stats">
                      <span>
                        <span className="choose__k">{t("kpi_vol")}</span>
                        <span className="choose__v num">{pct1(result.perf[k].vol)}</span>
                      </span>
                      <span>
                        <span className="choose__k">{t("kpi_sharpe")}</span>
                        <span className="choose__v num">{(result.perf[k].sharpe ?? 0).toFixed(2)}</span>
                      </span>
                    </span>
                    <span className="choose__cta">{t("choose_cta")} →</span>
                  </motion.button>
                );
              })}
            </div>
            <p className="donut__caveat">
              <IconInfo size={15} /> {t("donut_caveat")}
            </p>
            <p className="caption">{t("choose_note")}</p>
          </div>
        ) : (
        <>
        <motion.ul
          key={`grid-${revealId}`}
          className="stock-grid"
          initial={reduce ? false : "hidden"}
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } } }}
        >
          <AnimatePresence mode="popLayout">
            {funded.map(({ tk, i }) => (
              <motion.li
                key={tk}
                layout={!reduce}
                className="card stock"
                variants={{
                  hidden: { opacity: 0, y: -56, scale: 0.94 },
                  show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 260, damping: 26 } },
                }}
                exit={reduce ? undefined : { opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
              >
                <div className="stock__head">
                  <AssetLogo symbol={tk} color={colors[tk]} />
                  <span className="stock__id">
                    <span className="stock__tk">{tk}</span>
                    <span className="stock__name">{result.names[tk] || " "}</span>
                  </span>
                  <span className={`stock__pct num pct--${portfolio}`}>{f.pct[i].toFixed(2)}%</span>
                </div>
                <p className="stock__amt num">
                  <AnimatedNumber key={`a-${revealId}`} value={f[key(ccy)][i]} format={fmtMain} from={reduce ? undefined : 0} />
                </p>
                <p className="stock__other num">≈ {money(f[key(other)][i], other)}</p>
                <div className="bar" aria-hidden>
                  <motion.span
                    className="bar__fill"
                    style={{ background: colors[tk] }}
                    initial={reduce ? false : { width: 0 }}
                    animate={{ width: `${f.pct[i]}%` }}
                    transition={{ duration: reduce ? 0 : 0.8, delay: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>

        <div className="totals">
          <p className="totals__sum">
            <span>{t("total")}</span>
            <strong className="num">{money(sum(f[key(ccy)]), ccy)}</strong>
            <span className="num muted">≈ {money(sum(f[key(other)]), other)} · {sum(f.pct).toFixed(2)}%</span>
          </p>
          {zero.length > 0 && <p className="muted">{t("am_zero", { items: zero.join(", "), name: name(portfolio) })}</p>}
        </div>
        </>
        )}
      </section>

      {/* Before a pick the rings are inside the choice cards; the side-by-side donut cards return after it. */}
      {portfolio && (
      <section aria-labelledby="donut-h">
        <h2 id="donut-h" className="section-title">{t("donuts_title")}</h2>
        <div className="donut-pair">
          {(["max", "min"] as PortfolioKey[]).map((k) => (
            <Donut
              key={k}
              portfolio={k}
              title={k === "max" ? t("pf_max_main") : t("pf_min_main")}
              subtitle={k === "max" ? t("pf_max_sub") : t("pf_min_sub")}
              tickers={result.tickers}
              weights={result.weights[k]}
              expected={result.perf[k].ret}
              colors={colors}
              revealId={revealId}
            />
          ))}
        </div>
        {/* One caveat for both rings, right under them, at reading size. */}
        <p className="donut__caveat">
          <IconInfo size={15} /> {t("donut_caveat")}
        </p>
      </section>
      )}

      <section aria-labelledby="cmp-h">
        <div className="section-head section-head--row">
          <h2 id="cmp-h" className="section-title">
            {/* Phones show one portfolio at a time, so the heading says which, with its own switch beside it. */}
            {portfolio ? (
              <>
                <span className="hide-phone">{t("compare_title")}</span>
                <span className="only-phone">{t("cmp_phone_title", { name: name(portfolio) })}</span>
              </>
            ) : (
              t("compare_title")
            )}
          </h2>
          {portfolio && (
            <span className="seg seg--sm only-phone-flex cmp-switch" role="radiogroup" aria-label={t("portfolio_label")}>
              {(["max", "min"] as PortfolioKey[]).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={portfolio === k} className={`seg__btn${portfolio === k ? " is-on" : ""}`} onClick={() => onPortfolio(k)}>
                  <span className={`dot dot--${k}`} aria-hidden /> {name(k)}
                </button>
              ))}
            </span>
          )}
          <button type="button" className="btn btn--ghost btn--sm" onClick={exportCsv}>
            <IconDownload size={16} /> {t("export_alloc")}
          </button>
        </div>
        <div className="card table-card">
          <div className="table-scroll">
            {/* Phones show the portfolio picked in the band (the full table needs a wide screen). */}
            <table className={`tbl tbl--cmp${portfolio ? ` tbl--show-${portfolio}` : ""}`}>
              <thead>
                <tr>
                  <th scope="col" className="tbl__first">{t("th_asset")}</th>
                  <th scope="col" className="col-max"><span className="dot dot--max" aria-hidden /> {t("pf_max_short")} %</th>
                  <th scope="col" className="col-max">{t("amount_col")} ({ccy})</th>
                  <th scope="col" className="col-min"><span className="dot dot--min" aria-hidden /> {t("pf_min_short")} %</th>
                  <th scope="col" className="col-min">{t("amount_col")} ({ccy})</th>
                  {/* Short header (one line, like its neighbours); the subtraction order is spelled out in the caption. */}
                  <th scope="col" className="col-delta" title={t("th_delta_order", { a: t("pf_max_short"), b: t("pf_min_short") })}>
                    {t("th_delta_short")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.tickers.map((tk, i) => {
                  const d = figs.max.pct[i] - figs.min.pct[i];
                  const z = figs.max.pct[i] < 0.005 && figs.min.pct[i] < 0.005;
                  return (
                    <tr key={tk} className={z ? "is-zero" : ""}>
                      <th scope="row" className="tbl__first">
                        <span className="swatch" style={{ background: colors[tk] }} aria-hidden /> {tk}
                      </th>
                      <td className="num col-max">{figs.max.pct[i].toFixed(2)}%</td>
                      <td className="num col-max">{money(figs.max[key(ccy)][i], ccy)}</td>
                      <td className="num col-min">{figs.min.pct[i].toFixed(2)}%</td>
                      <td className="num col-min">{money(figs.min[key(ccy)][i], ccy)}</td>
                      <td className="num muted col-delta">
                        {Math.abs(d) < 0.05 ? "–" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="tbl__first">{t("total")}</th>
                  <td className="num col-max">{sum(figs.max.pct).toFixed(2)}%</td>
                  <td className="num col-max">{money(sum(figs.max[key(ccy)]), ccy)}</td>
                  <td className="num col-min">{sum(figs.min.pct).toFixed(2)}%</td>
                  <td className="num col-min">{money(sum(figs.min[key(ccy)]), ccy)}</td>
                  <td className="col-delta" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        <p className="caption">
          <span className="hide-phone">{t("cmp_delta_note", { a: t("pf_max_short"), b: t("pf_min_short") })} </span>
          {t("alloc_caption")}
        </p>
      </section>
    </div>
  );
}
