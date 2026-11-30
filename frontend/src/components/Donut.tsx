import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "../lib/i18n";
import { apportion, signedPct } from "../lib/money";
import type { PortfolioKey } from "../lib/types";

interface RingProps {
  portfolio: PortfolioKey;
  /** Accessible name of the ring (the portfolio's title). */
  label: string;
  tickers: string[];
  weights: number[];
  /** Centre figure; omitted on the Allocation tab, where whole-portfolio metrics live on Summary instead. */
  expected?: number;
  colors: Record<string, string>;
  revealId: number;
  /** Legend rows to show before folding the rest into "+N" (the choice cards keep it short). */
  maxLegend?: number;
}

const R = 70;
const C = 2 * Math.PI * R;
const GAP = 2.2; // px of ring left empty between slices

/**
 * The ring plus its legend, in phrasing elements only (spans), so it can sit inside the choice-card buttons as well
 * as in the donut cards. Slices sweep in on a new result; the centre shows the expected return.
 */
export function DonutRing({ portfolio, label, tickers, weights, expected, colors, revealId, maxLegend }: RingProps) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const pct = apportion(weights, 100); // the same figures as the amount table
  const slices = tickers
    .map((tk, i) => ({ tk, p: pct[i] }))
    .filter((s) => s.p >= 0.5)
    .sort((a, b) => b.p - a.p);
  const total = slices.reduce((a, s) => a + s.p, 0) || 1;
  const shown = maxLegend && slices.length > maxLegend ? slices.slice(0, maxLegend - 1) : slices;
  const more = slices.length - shown.length;
  let offset = 0;

  return (
    <span className={`donut__body donut--${portfolio}`}>
      <svg
        className="donut__svg"
        viewBox="0 0 180 180"
        role="img"
        aria-label={`${label}: ${slices.map((s) => `${s.tk} ${s.p.toFixed(1)}%`).join(", ")}`}
      >
        <circle cx="90" cy="90" r={R} className="donut__track" />
        {slices.map((s, i) => {
          const len = Math.max((s.p / total) * C - GAP, 0.5);
          const dashOffset = -offset;
          offset += (s.p / total) * C;
          return (
            <motion.circle
              key={`${revealId}-${s.tk}`}
              cx="90"
              cy="90"
              r={R}
              fill="none"
              stroke={colors[s.tk]}
              strokeWidth="22"
              strokeLinecap="butt"
              transform="rotate(-90 90 90)"
              strokeDashoffset={dashOffset}
              initial={reduce ? false : { strokeDasharray: `0 ${C}` }}
              animate={{ strokeDasharray: `${len} ${C}` }}
              transition={{ duration: reduce ? 0 : 0.7, delay: reduce ? 0 : 0.25 + i * 0.12, ease: [0.16, 1, 0.3, 1] }}
            />
          );
        })}
        {expected !== undefined && (
        <text x="90" y="86" textAnchor="middle" className="donut__center num">
          {signedPct(expected)}
        </text>
        )}
        {expected === undefined ? null : maxLegend ? (
          // Small ring (choice card): one short line, drawn larger so it still reads at ~110–136px.
          <text x="90" y="112" textAnchor="middle" className="donut__center-sub donut__center-sub--lg">
            {t("donut_center_short")}
          </text>
        ) : (
          <>
            <text x="90" y="106" textAnchor="middle" className="donut__center-sub">
              {t("donut_center_l1")}
            </text>
            <text x="90" y="121" textAnchor="middle" className="donut__center-sub">
              {t("donut_center_l2")}
            </text>
          </>
        )}
      </svg>
      <span className="legend" role="list">
        {shown.map((s) => (
          <span key={s.tk} className="legend__row" role="listitem">
            <span className="swatch" style={{ background: colors[s.tk] }} aria-hidden />
            <span className="legend__tk">{s.tk}</span>
            <span className="num legend__p">{s.p.toFixed(1)}%</span>
          </span>
        ))}
        {more > 0 && (
          <span className="legend__row legend__more" role="listitem">
            {t("legend_more", { n: more })}
          </span>
        )}
      </span>
    </span>
  );
}

interface Props extends Omit<RingProps, "label" | "maxLegend"> {
  title: string;
  subtitle: string;
}

/** The original app's per-portfolio donut card (shown after a pick; before it, the rings live in the choice cards). */
export function Donut({ portfolio, title, subtitle, tickers, weights, expected, colors, revealId }: Props) {
  const { t } = useI18n();
  const pct = apportion(weights, 100);
  // Only tiny but real holdings are "not drawn"; exact 0% holdings are named by the not-invested line instead.
  const hidden = pct.filter((p) => p > 0 && p < 0.5).length;
  return (
    <article className={`card donut donut--${portfolio}`}>
      <header className="donut__head">
        <h3 className="donut__title">
          <span className={`dot dot--${portfolio}`} aria-hidden /> {title}
        </h3>
        <p className="donut__sub">{subtitle}</p>
      </header>
      <DonutRing portfolio={portfolio} label={title} tickers={tickers} weights={weights} expected={expected} colors={colors} revealId={revealId} />
      {hidden > 0 && <p className="donut__note">{t("donut_hidden", { n: hidden })}</p>}
    </article>
  );
}
