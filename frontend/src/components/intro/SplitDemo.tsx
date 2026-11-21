import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { apportion, money } from "../../lib/money";
import { inkOn } from "../../lib/palette";
import { SAMPLE } from "../../lib/sample";
import type { PortfolioKey } from "../../lib/types";
import { AnimatedNumber } from "../AnimatedNumber";
import { AssetLogo } from "../AssetLogo";
import { IconCheck } from "../Icons";

const CAPITALS = [100_000, 1_000_000, 5_000_000];
const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * The app's signature moment, running on a recorded real result: one balance splits into stock cards. Tapping a
 * capital or a portfolio re-splits every amount in place with the app's own apportion, so the parts always add up to
 * the balance exactly. No network: the weights are fixed (see lib/sample.ts), and the card says so.
 */
export function SplitDemo({ colors }: { colors: Record<string, string> }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const [capital, setCapital] = useState(1_000_000);
  const [pf, setPf] = useState<PortfolioKey>("max");
  const w = SAMPLE.weights[pf];
  const pct = apportion(w, 100);
  const thb = apportion(w, capital);
  const rows = SAMPLE.tickers.map((tk, i) => ({ tk, i })).filter((r) => pct[r.i] >= 0.005).sort((a, b) => pct[b.i] - pct[a.i]);
  const zero = SAMPLE.tickers.filter((_, i) => pct[i] < 0.005);
  const total = thb.reduce((a, b) => a + b, 0);
  const fmt = useCallback((v: number) => money(v, "THB"), []);
  const name = (k: PortfolioKey) => (k === "max" ? t("pf_max_short") : t("pf_min_short"));

  return (
    // A figure whose caption is the dated sample note: every number in it is structurally tied to "example".
    <figure className="card demo" aria-label={t("intro_demo_label")}>
      <div className="demo__top">
        <span className="demo__if">{t("intro_demo_if")}</span>
        <span className="seg seg--sm" role="radiogroup" aria-label={t("intro_demo_capital")}>
          {CAPITALS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={capital === c} className={`seg__btn num${capital === c ? " is-on" : ""}`} onClick={() => setCapital(c)}>
              {money(c, "THB", 0)}
            </button>
          ))}
        </span>
      </div>

      {/* The example's input, so the split below can be read against it (which of these got money, which got 0%). */}
      <p className="demo__picked">
        <span className="demo__picked-k">{t("intro_demo_picked", { n: SAMPLE.tickers.length })}</span>{" "}
        {SAMPLE.tickers.map((tk, i) => (
          <span key={tk}>
            <strong title={SAMPLE.names[tk]}>{tk}</strong>
            {i < SAMPLE.tickers.length - 1 ? ", " : ""}
          </span>
        ))}
      </p>

      {/* Said right at the figure, not only in the footnote: these numbers are an example from past prices. */}
      <span className="demo__tag" id="demo-tag">{t("intro_demo_tag")}</span>
      <p className="demo__balance num" aria-describedby="demo-tag" data-sample="true">
        <AnimatedNumber value={capital} format={fmt} duration={0.5} />
      </p>

      <div className="demo__capsule" role="img" aria-label={rows.map((r) => `${r.tk} ${pct[r.i].toFixed(2)}%`).join(", ")}>
        {rows.map((r, n) => (
          <motion.span
            key={r.tk}
            className="demo__seg"
            style={{ background: colors[r.tk] }}
            initial={reduce ? false : { flexGrow: 0, opacity: 0 }}
            whileInView={{ flexGrow: pct[r.i], opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: reduce ? 0 : 0.6, delay: reduce ? 0 : 0.2 + n * 0.09, ease: EASE }}
          >
            {pct[r.i] >= 12 && <span className="demo__seglbl" style={{ color: inkOn(colors[r.tk]) }}>{r.tk}</span>}
          </motion.span>
        ))}
      </div>

      <span className="seg seg--sm demo__pf" role="radiogroup" aria-label={t("portfolio_label")}>
        {(["max", "min"] as PortfolioKey[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={pf === k} className={`seg__btn${pf === k ? " is-on" : ""}`} onClick={() => setPf(k)}>
            <span className={`dot dot--${k}`} aria-hidden /> {name(k)}
          </button>
        ))}
      </span>

      <ul className="demo__rows">
        {rows.map((r, n) => (
          // The app's own entrance (drop from the balance, spring 260/26), played when the rows are actually in view,
          // so on phones the split is seen rather than finished below the fold.
          <motion.li
            key={r.tk}
            className="demo__row"
            layout={!reduce}
            initial={reduce ? false : { opacity: 0, y: -56, scale: 0.94 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 26, delay: 0.15 + n * 0.07 }}
          >
            <AssetLogo symbol={r.tk} color={colors[r.tk]} size={34} />
            <span className="demo__id">
              <span className="demo__tk">{r.tk}</span>
              <span className={`demo__pct num pct--${pf}`}>{pct[r.i].toFixed(2)}%</span>
            </span>
            <span className="demo__amt num">
              <AnimatedNumber value={thb[r.i]} format={fmt} duration={0.5} />
            </span>
          </motion.li>
        ))}
      </ul>

      <p className="demo__total">
        <IconCheck size={16} />
        <span>
          {t("intro_demo_total")} <strong className="num">{money(total, "THB")}</strong>
        </span>
      </p>
      {zero.length > 0 && <p className="demo__zero">{t("intro_demo_zero", { items: zero.join(", "), name: name(pf) })}</p>}
      {/* The period is two dates, not figures: marked up as <time> so they read as dates. */}
      <figcaption className="demo__note">
        {t("intro_demo_note", { start: "\u0001", end: "\u0002" })
          .split(/([\u0001\u0002])/)
          .map((part, k) =>
            part === "\u0001" ? (
              <time key={k} dateTime={SAMPLE.start}>{SAMPLE.start}</time>
            ) : part === "\u0002" ? (
              <time key={k} dateTime={SAMPLE.asOf}>{SAMPLE.asOf}</time>
            ) : (
              part
            ),
          )}
      </figcaption>
    </figure>
  );
}
