import { lazy, Suspense, useState } from "react";
import { downloadCsv } from "../lib/csv";
import { useI18n } from "../lib/i18n";
import { yahooHistoryUrl } from "../lib/source";
import type { Result } from "../lib/types";
import { IconDownload, IconInfo, IconLink } from "./Icons";
import { PrevTag } from "./Banners";
import { Tip } from "./Tip";

const PriceChart = lazy(() => import("./Charts").then((m) => ({ default: m.PriceChart })));
const CorrHeatmap = lazy(() => import("./Charts").then((m) => ({ default: m.CorrHeatmap })));

interface Props {
  result: Result;
  colors: Record<string, string>;
  dark: boolean;
  /** The figures are from an earlier calculation (settings changed, run failed or in flight). */
  previous: boolean;
}

const PREVIEW_ROWS = 30;
const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function HistoryView({ result, colors, dark, previous }: Props) {
  const { t } = useI18n();
  const labels = { y: t("perf_y"), value: t("perf_value"), corr: t("corr_hover") };
  // The newest 30 days first; the full history (often 1,000+ rows) renders only on request, so the tab opens at once.
  // The CSV download always carries every row.
  const [allRows, setAllRows] = useState(false);
  const total = result.prices.dates.length;
  const shownIdx = Array.from({ length: allRows ? total : Math.min(PREVIEW_ROWS, total) }, (_, k) => total - 1 - k);
  const rows = shownIdx.map((i) => ({ d: result.prices.dates[i], v: result.tickers.map((tk) => result.prices.series[tk][i]) }));
  const chartFallback = <div className="skeleton skeleton--chart" aria-hidden />;

  function exportPrices() {
    downloadCsv(`portfoliolab-prices-${result.lastDay}.csv`, [
      ["Date", ...result.tickers],
      ...result.prices.dates.map((d, i) => [d, ...result.tickers.map((tk) => result.prices.series[tk][i])]),
    ]);
  }

  return (
    <div className={`view${previous ? " is-previous" : ""}`}>
      {previous && <PrevTag />}
      <section aria-labelledby="perf-h">
        <h2 id="perf-h" className="section-title">
          {t("perf_title")}
          {previous && <span className="sr-only"> ({t("stale_tag")})</span>}
        </h2>
        <div className="card chart-card">
          <Suspense fallback={chartFallback}>
            <PriceChart result={result} colors={colors} dark={dark} labels={labels} />
          </Suspense>
        </div>
        <p className="caption">{t("perf_caption")}</p>
      </section>

      <div className="two-col">
        <section aria-labelledby="corr-h">
          <h2 id="corr-h" className="section-title">{t("corr_title")}</h2>
          <div className="card chart-card">
            <Suspense fallback={chartFallback}>
              <CorrHeatmap result={result} colors={colors} dark={dark} labels={labels} />
            </Suspense>
          </div>
          <p className="caption">{t("corr_caption")}</p>
        </section>

        <section aria-labelledby="stats-h">
          <h2 id="stats-h" className="section-title">{t("stats_title")}</h2>
          <div className="card table-card">
            <div className="table-scroll">
              <table className="tbl tbl--wrap-head">
                <thead>
                  <tr>
                    <th scope="col" className="tbl__first">{t("th_asset")}</th>
                    <th scope="col">{t("th_s_ret")}</th>
                    <th scope="col">{t("th_s_vol")}</th>
                    <th scope="col">{t("th_s_sharpe")}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.assets.map((a) => (
                    <tr key={a.ticker}>
                      <th scope="row" className="tbl__first"><span className="swatch" style={{ background: colors[a.ticker] }} aria-hidden /> {a.ticker}</th>
                      <td className="num">{(a.ret * 100).toFixed(2)}%</td>
                      <td className="num">{(a.vol * 100).toFixed(2)}%</td>
                      <td className="num">{a.sharpe == null ? "—" : a.sharpe.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="caption">{t("stats_rf_note", { rf: `${(result.rf * 100).toFixed(2)}%` })}</p>
          <Tip text={t("terms_text")} label={t("terms_label")} />
        </section>
      </div>

      <section aria-labelledby="prices-h">
        <div className="section-head section-head--row">
          <h2 id="prices-h" className="section-title">{t("prices_title")}</h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={exportPrices}>
            <IconDownload size={16} /> {t("prices_dl")}
          </button>
        </div>
        <div className="card table-card">
          <div className="table-scroll table-scroll--tall">
            <table className="tbl tbl--dense">
              <thead>
                <tr>
                  <th scope="col" className="tbl__first">{t("col_date")}</th>
                  {result.tickers.map((tk) => <th key={tk} scope="col">{tk}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.d}>
                    <th scope="row" className="tbl__first num">{r.d}</th>
                    {r.v.map((v, i) => <td key={i} className="num">{fmt.format(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {total > PREVIEW_ROWS && (
          <button type="button" className="btn btn--ghost btn--sm rows-toggle" onClick={() => setAllRows((v) => !v)} aria-expanded={allRows}>
            {allRows ? t("rows_less", { n: PREVIEW_ROWS }) : t("rows_all", { n: total })}
          </button>
        )}
        {result.tickers.length > 2 && <p className="caption only-phone">→ {t("table_scroll_hint")}</p>}
        <p className="caption">{t("prices_caption_plain")}</p>

        {/* Where the numbers come from, with one link per symbol to check them on Yahoo itself. */}
        <aside className="card source-box" aria-labelledby="src-h">
          <h3 id="src-h" className="source-box__title">
            <IconInfo size={18} /> {t("src_title")}
          </h3>
          <p>{t("src_body", { from: result.firstDay, to: result.lastDay })}</p>
          <p className="source-box__note">{t("src_note")}</p>
          <p className="source-box__lead">{t("src_links")}</p>
          <div className="source-box__links">
            {result.tickers.map((tk) => (
              <a
                key={tk}
                className="btn btn--ghost btn--sm source-box__link"
                href={yahooHistoryUrl(tk, result.firstDay, result.lastDay)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("src_link_aria", { tk })}
              >
                {tk} <IconLink size={14} />
              </a>
            ))}
          </div>
        </aside>
      </section>
    </div>
  );
}
