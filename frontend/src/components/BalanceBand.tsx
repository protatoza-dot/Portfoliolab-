import { motion, useReducedMotion } from "framer-motion";
import { useCallback } from "react";
import { useI18n } from "../lib/i18n";
import { apportion, money, type Ccy } from "../lib/money";
import { drained, inkOn } from "../lib/palette";
import type { PortfolioKey, Result } from "../lib/types";
import { AnimatedNumber } from "./AnimatedNumber";
import { IconPencil } from "./Icons";

interface Props {
  capital: { thb: number; usd: number };
  ccy: Ccy;
  result: Result | null;
  /** null until the user picks one: the capsule then stays an empty track and the band asks for a choice. */
  portfolio: PortfolioKey | null;
  onPortfolio: (p: PortfolioKey) => void;
  colors: Record<string, string>;
  revealId: number;
  /** The portfolio switch only drives the Allocation view; other views hide it. */
  showSwitch: boolean;
  /** The balance is also the shortcut to change it: focuses the capital field (opening the sheet on phones). */
  onEditCapital: () => void;
  /** Whether the split shown still matches the settings. Anything but "fresh" dims the capsule and says so. */
  resultState: "fresh" | "stale" | "failed" | "running";
  /** Text-first views (Summary, History): on phones the band shrinks to a single line so the content leads. */
  compact: boolean;
  /**
   * My plan: the band leads with the answer (the cautious middle case) instead of the capital. `value` null = the plan
   * is still empty, shown as a prompt rather than ฿0. The capsule is hidden (it describes the formula portfolios).
   */
  headline?: { label: string; value: number | null; format: (v: number) => string; sub: string; empty: string; editTitle: string };
}

/**
 * The signature surface: the capital as one big balance, and under it a capsule that splits into one segment per
 * stock. On a new result the segments fill in order (the "split"); capital changes tween the number in place.
 */
export function BalanceBand({ capital, ccy, result, portfolio, onPortfolio, colors, revealId, showSwitch, onEditCapital, resultState, compact, headline }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const main = ccy === "THB" ? capital.thb : capital.usd;
  const other: Ccy = ccy === "THB" ? "USD" : "THB";
  const fmtMain = useCallback((v: number) => money(v, ccy), [ccy]);

  const weights = result && portfolio ? result.weights[portfolio] : [];
  const pcts = weights.length ? apportion(weights, 100) : [];
  const segs = result && portfolio
    ? result.tickers.map((tk, i) => ({ tk, p: pcts[i] })).filter((s) => s.p >= 0.005).sort((a, b) => b.p - a.p)
    : [];
  // An earlier split drains to grey (computed, so each label's ink is picked against the colour actually painted).
  const prev = resultState !== "fresh";
  const segColor = (tk: string) => (prev ? drained(colors[tk]) : colors[tk]);

  return (
    <section
      className={`band${compact ? " band--compact" : ""}${headline ? " band--own" : ""}${result && !portfolio ? " band--choosing" : ""}`}
      aria-label={headline ? headline.label : t("band_capital")}
    >
      <div className="band__inner">
        {headline ? (
          <div className="band__money">
            <p className="band__label">{headline.label}</p>
            <p className={`band__figure num${headline.value === null ? " band__figure--ghost" : ""}`}>
              <button type="button" className="band__edit" onClick={onEditCapital} title={headline.editTitle}>
                {headline.value === null ? (
                  <span>{headline.empty}</span>
                ) : (
                  <AnimatedNumber value={headline.value} format={headline.format} duration={0.5} />
                )}
                <IconPencil size={20} className="band__pencil" />
                <span className="sr-only">{headline.editTitle}</span>
              </button>
            </p>
            <p className="band__sub">{headline.sub}</p>
          </div>
        ) : (
        <div className="band__money">
          <p className="band__label">{t("band_capital")}</p>
          <p className="band__figure num">
            <button type="button" className="band__edit" onClick={onEditCapital} title={t("band_edit")}>
              <AnimatedNumber value={main} format={fmtMain} duration={0.5} />
              <IconPencil size={20} className="band__pencil" />
              <span className="sr-only">{t("band_edit")}</span>
            </button>
          </p>
          <p className="band__sub">
            <span className="num">≈ {money(other === "USD" ? capital.usd : capital.thb, other)}</span>
            <span aria-hidden> · </span>
            {resultState === "running"
              ? t("band_computing")
              : !result
                ? resultState === "failed"
                  ? t("band_failed_none")
                  : t("band_ready")
                : resultState === "failed"
                  ? t("band_failed")
                  : resultState === "stale"
                    ? t("band_previous")
                    : !portfolio
                      ? t("band_pick")
                      : t("band_split", { n: segs.length })}
          </p>
        </div>
        )}

        {/* Views without the switch still say which portfolio the capsule is showing. */}
        {result && portfolio && !showSwitch && !headline && resultState !== "running" && (
          <div className="band__side">
            <p className="band__desc band__which">
              <span className={`dot dot--${portfolio}`} aria-hidden />
              {t("capsule_shows", { name: portfolio === "max" ? t("pf_max_short") : t("pf_min_short") })}
            </p>
          </div>
        )}
        {result && showSwitch && resultState !== "running" && (
          <div className="band__side">
            <p className="band__desc">
              {portfolio === "max" ? t("pf_max_desc") : portfolio === "min" ? t("pf_min_desc") : t("pf_pick_desc")}
            </p>
            <div className="seg seg--band" role="radiogroup" aria-label={t("portfolio_label")}>
              {(["max", "min"] as PortfolioKey[]).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={portfolio === k} className={`seg__btn${portfolio === k ? " is-on" : ""}`} onClick={() => onPortfolio(k)}>
                  <span className={`dot dot--${k}`} aria-hidden />
                  {k === "max" ? t("pf_max_short") : t("pf_min_short")}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {result && !headline && (
        <div
          className={`capsule${prev ? " is-previous" : ""}${portfolio ? "" : " capsule--empty"}`}
          role="img"
          aria-label={portfolio ? segs.map((s) => `${s.tk} ${s.p.toFixed(2)}%`).join(", ") : t("band_pick")}
        >
          {segs.map((s, i) => (
            <motion.span
              key={`${revealId}-${s.tk}`}
              className="capsule__seg"
              style={{ background: segColor(s.tk) }}
              initial={reduce ? false : { flexGrow: 0, opacity: 0 }}
              animate={{ flexGrow: s.p, opacity: 1 }}
              transition={{ duration: reduce ? 0 : 0.55, delay: reduce ? 0 : 0.15 + i * 0.09, ease: [0.16, 1, 0.3, 1] }}
              title={`${s.tk} ${s.p.toFixed(2)}%`}
            >
              {s.p >= 9 && <span className="capsule__lbl" style={{ color: inkOn(segColor(s.tk)) }}>{s.tk}</span>}
            </motion.span>
          ))}
        </div>
      )}
    </section>
  );
}
