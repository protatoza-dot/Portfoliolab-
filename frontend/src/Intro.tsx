import { useEffect, useState } from "react";
import { DonutRing } from "./components/Donut";
import { IconCheck, IconChevron, IconClock, IconClose, IconHelp, IconLogo, IconMoon, IconSearch, IconSun } from "./components/Icons";
import { CONTACT_URL } from "./lib/contact";
import { IntroVideo } from "./components/intro/IntroVideo";
import { SplitDemo } from "./components/intro/SplitDemo";
import { useI18n } from "./lib/i18n";
import { apportion, money } from "./lib/money";
import { drained } from "./lib/palette";
import { appHref } from "./lib/route";
import { SAMPLE } from "./lib/sample";
import type { Lang, PortfolioKey, Theme } from "./lib/types";
import { useAssetColors } from "./lib/useLogoColors";
import "./intro.css";

function readTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** "/": what PortfolioLab does, who it suits (and does not), how it works, and the way into the app. */
export default function Intro() {
  const { t, html, lang, setLang } = useI18n();
  const [theme, setTheme] = useState<Theme>(readTheme);
  const colors = useAssetColors(SAMPLE.tickers);
  const start = appHref(lang);

  useEffect(() => {
    document.title = t("intro_doc_title");
  }, [t]);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("pl-theme", next);
    } catch {
      /* storage blocked */
    }
    setTheme(next);
  };

  return (
    <>
      <a className="skip" href="#main">{t("skip_link")}</a>
      <header className="topbar">
        <div className="topbar__inner">
          <a className="brand" href="/" aria-label="PortfolioLab">
            <IconLogo />
            <span className="brand__name">PortfolioLab</span>
          </a>
          <nav className="intro-nav" aria-label={t("intro_nav_label")}>
            <a href="#what">{t("intro_nav_what")}</a>
            <a href="#who">{t("intro_nav_who")}</a>
            <a href="#how">{t("intro_nav_how")}</a>
            <a href="#faq">{t("intro_nav_faq")}</a>
          </nav>
          <div className="topbar__tools">
            <a className="icon-btn icon-btn--band icon-btn--label" href={CONTACT_URL} target="_blank" rel="noopener noreferrer" aria-label={t("cta_contact_aria")} title={t("cta_contact")}>
              <IconHelp size={18} />
              <span>{t("cta_contact_short")}</span>
            </a>
            <div className="seg seg--top" role="radiogroup" aria-label={t("lang_label")}>
              {(["en", "th"] as Lang[]).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={lang === l} className={`seg__btn${lang === l ? " is-on" : ""}`} onClick={() => setLang(l)}>
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
            <button type="button" className="icon-btn icon-btn--band" onClick={toggleTheme} aria-label={t("theme_label")} title={theme === "dark" ? t("theme_light") : t("theme_dark")}>
              {theme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero: the claim on the left, the product proving it on the right. */}
        <section className="hero" aria-labelledby="hero-h">
          <div className="hero__inner">
            <div className="hero__copy">
              <h1 id="hero-h" className="hero__title">{t("intro_hero_title")}</h1>
              <p className="hero__lead hero__lead--full">{t("intro_hero_lead")}</p>
              {/* Phones: one short sentence, so the split itself reaches the first screen. */}
              <p className="hero__lead hero__lead--short">{t("intro_hero_lead_short")}</p>
              {/* One way in (owner decision): every button led to the same app page. */}
              <div className="hero__actions">
                <a className="btn btn--white btn--lg" href={start}>{t("intro_cta_start")}</a>
              </div>
              <ul className="hero__facts">
                <li><IconCheck size={15} /> {t("intro_fact_free")}</li>
                <li><IconCheck size={15} /> {t("intro_fact_nosignup")}</li>
                <li><IconCheck size={15} /> {t("intro_fact_lang")}</li>
              </ul>
            </div>
            {/* Owner decision 2026-12-11: the promo clip plays here on arrival; the live split moved to "What it does". */}
            <IntroVideo />
          </div>
        </section>

        <section id="what" className="isec" aria-labelledby="what-h">
          <div className="isec__inner">
            <h2 id="what-h" className="isec__title">{t("intro_what_title")}</h2>
            <p className="isec__lead">{t("intro_what_lead")}</p>
            <div className="what-demo">
              <SplitDemo colors={colors} />
            </div>

            <div className="feat">
              <div className="feat__text">
                <h3 className="feat__title">{t("intro_f1_title")}</h3>
                <p>{t("intro_f1_body")}</p>
              </div>
              <div className="feat__show feat__rings">
                {(["max", "min"] as PortfolioKey[]).map((k) => (
                  <figure key={k} className="ring-fig">
                    <figcaption className="ring-fig__name">
                      <span className={`dot dot--${k}`} aria-hidden /> {k === "max" ? t("pf_max_main") : t("pf_min_main")}
                    </figcaption>
                    <DonutRing
                      portfolio={k}
                      label={k === "max" ? t("pf_max_main") : t("pf_min_main")}
                      tickers={SAMPLE.tickers}
                      weights={SAMPLE.weights[k]}
                      expected={SAMPLE.perf[k].ret}
                      colors={colors}
                      revealId={0}
                      maxLegend={4}
                    />
                    <p className="ring-fig__desc">{k === "max" ? t("pf_max_desc") : t("pf_min_desc")}</p>
                  </figure>
                ))}
              </div>
            </div>

            <div className="feat feat--flip">
              <div className="feat__text">
                <h3 className="feat__title">{t("intro_f2_title")}</h3>
                <p>{t("intro_f2_body")}</p>
              </div>
              <div className="feat__show">
                <AmountsTable colors={colors} />
              </div>
            </div>

            <div className="feat">
              <div className="feat__text">
                <h3 className="feat__title">{t("intro_f3_title")}</h3>
                <p>{t("intro_f3_body")}</p>
              </div>
              <div className="feat__show">
                <HonestyFragment colors={colors} />
              </div>
            </div>

            {/* A plain sentence-list (not chips): these are features inside the app, not buttons here. */}
            <p className="deeper">
              <strong className="deeper__title">{t("intro_f4_title")}</strong>{" "}
              {["intro_f4_a", "intro_f4_b", "intro_f4_c", "intro_f4_d", "intro_f4_e"].map((k) => t(k)).join(" · ")}.
            </p>
          </div>
        </section>

        <section id="who" className="isec isec--tint" aria-labelledby="who-h">
          <div className="isec__inner">
            <h2 id="who-h" className="isec__title">{t("intro_who_title")}</h2>
            <div className="who">
              <div className="who__col who__col--for">
                <h3 className="who__head">{t("intro_for_head")}</h3>
                <ul>
                  {[1, 2, 3].map((n) => (
                    <li key={n}>
                      <span className="who__mark who__mark--yes"><IconCheck size={14} /></span>
                      <span>
                        <strong>{t(`intro_for_${n}_t`)}</strong>
                        <span className="who__sub">{t(`intro_for_${n}_b`)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="who__col who__col--not">
                <h3 className="who__head">{t("intro_not_head")}</h3>
                <ul>
                  {[1, 2, 3, 4].map((n) => (
                    <li key={n}>
                      <span className="who__mark who__mark--no"><IconClose size={14} /></span>
                      <span>
                        <strong>{t(`intro_not_${n}_t`)}</strong>
                        <span className="who__sub">{t(`intro_not_${n}_b`)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="isec" aria-labelledby="how-h">
          <div className="isec__inner">
            <h2 id="how-h" className="isec__title">{t("intro_how_title")}</h2>
            {/* One connected strip on the band: each step shows the piece of the app you touch at that step. */}
            <ol className="flow">
              <li className="flow__step">
                <span className="flow__n num" aria-hidden>1</span>
                <h3 className="flow__title">{t("intro_step_1_t")}</h3>
                <p className="flow__body">{t("intro_step_1_b")}</p>
                <span className="flow__ui" aria-hidden>
                  {["AAPL", "NVDA", "PTT.BK"].map((s) => (
                    <span key={s} className="chip"><span className="chip__sym">{s}</span></span>
                  ))}
                  <span className="flow__search"><IconSearch size={15} /> {t("intro_flow_search")}</span>
                </span>
              </li>
              <li className="flow__step">
                <span className="flow__n num" aria-hidden>2</span>
                <h3 className="flow__title">{t("intro_step_2_t")}</h3>
                <p className="flow__body">{t("intro_step_2_b")}</p>
                <span className="flow__ui" aria-hidden>
                  <span className="flow__money num">฿ 1,000,000.00</span>
                  <span className="seg seg--sm"><span className="seg__btn is-on">THB</span><span className="seg__btn">USD</span></span>
                </span>
              </li>
              <li className="flow__step">
                <span className="flow__n num" aria-hidden>3</span>
                <h3 className="flow__title">{t("intro_step_3_t")}</h3>
                <p className="flow__body">{t("intro_step_3_b")}</p>
                <span className="flow__ui" aria-hidden>
                  {(["max", "min"] as PortfolioKey[]).map((k) => (
                    <span key={k} className={`flow__pick flow__pick--${k}`}>
                      <span className={`dot dot--${k}`} /> {k === "max" ? t("pf_max_short") : t("pf_min_short")}
                    </span>
                  ))}
                </span>
              </li>
            </ol>
            <details className="markowitz">
              <summary>
                {t("intro_mk_q")}
                <IconChevron size={18} className="disclose__chev" />
              </summary>
              <div className="markowitz__body" dangerouslySetInnerHTML={html("intro_mk_a")} />
            </details>

            <ul className="trust" aria-label={t("intro_trust_label")}>
              {[1, 2, 3, 4].map((n) => (
                <li key={n}>
                  <span className="trust__k">{t(`intro_trust_${n}_k`)}</span>
                  <span className="trust__v">{t(`intro_trust_${n}_v`)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="isec isec--tint" aria-labelledby="faq-h">
          <div className="isec__inner isec__inner--narrow">
            <h2 id="faq-h" className="isec__title">{t("intro_faq_title")}</h2>
            <div className="faq">
              {[1, 2, 3, 4, 5].map((n) => (
                <details key={n} className="faq__item">
                  <summary>
                    {t(`intro_faq_${n}_q`)}
                    <IconChevron size={18} className="disclose__chev" />
                  </summary>
                  <p>{t(`intro_faq_${n}_a`)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="closing" aria-labelledby="close-h">
          <div className="closing__inner">
            <h2 id="close-h" className="closing__title">{t("intro_close_title")}</h2>
            <p className="closing__lead">{t("intro_close_lead")}</p>
            <div className="hero__actions">
              <a className="btn btn--white btn--lg" href={start}>{t("intro_cta_start")}</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="intro-footer">
        <p className="intro-footer__disclaimer">{t("footer")}</p>
        <p className="footer__credit">{t("footer_credit")}</p>
      </footer>
    </>
  );
}

/** Exact amounts at ฿1,000,000 for the Max Sharpe example: baht, dollars, and totals that equal the capital. */
function AmountsTable({ colors }: { colors: Record<string, string> }) {
  const { t } = useI18n();
  const capital = 1_000_000;
  const w = SAMPLE.weights.max;
  const pct = apportion(w, 100);
  const thb = apportion(w, capital);
  const usd = apportion(w, Math.round((capital / SAMPLE.fx) * 100) / 100);
  const rows = SAMPLE.tickers.map((tk, i) => ({ tk, i })).filter((r) => pct[r.i] >= 0.005).sort((a, b) => pct[b.i] - pct[a.i]);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return (
    <div className="card mini-table">
      <div className="table-scroll">
      <table className="tbl">
        <caption className="mini-table__cap">{t("intro_f2_caption", { name: t("pf_max_short") })}</caption>
        <thead>
          <tr>
            <th scope="col" className="tbl__first">{t("th_asset")}</th>
            <th scope="col" className="col-pct">%</th>
            <th scope="col">THB</th>
            <th scope="col">USD</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.tk}>
              <th scope="row" className="tbl__first"><span className="swatch" style={{ background: colors[r.tk] }} aria-hidden /> {r.tk}</th>
              <td className="num col-pct">{pct[r.i].toFixed(2)}%</td>
              <td className="num">{money(thb[r.i], "THB")}</td>
              <td className="num">{money(usd[r.i], "USD")}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="tbl__first">{t("total")}</th>
            <td className="num col-pct">{sum(pct).toFixed(2)}%</td>
            <td className="num">{money(sum(thb), "THB")}</td>
            <td className="num">{money(sum(usd), "USD")}</td>
          </tr>
        </tfoot>
      </table>
      </div>
    </div>
  );
}

/**
 * How the app marks numbers that no longer match the settings, shown as the change itself: the live split first,
 * then the same split after a setting changed (drained to grey, dashed, tagged, with the band's status line).
 */
function HonestyFragment({ colors }: { colors: Record<string, string> }) {
  const { t } = useI18n();
  const pct = apportion(SAMPLE.weights.max, 100);
  const segs = SAMPLE.tickers.map((tk, i) => ({ tk, p: pct[i] })).filter((s) => s.p >= 0.005).sort((a, b) => b.p - a.p);
  const capsule = (stale: boolean) => (
    <div className={`honest__capsule${stale ? " is-stale" : ""}`} aria-hidden>
      {segs.map((s) => (
        <span key={s.tk} style={{ flexGrow: s.p, background: stale ? drained(colors[s.tk] ?? "#888888") : colors[s.tk] }} />
      ))}
    </div>
  );
  return (
    <div className="honest">
      <div className="honest__band">
        <p className="honest__status">{t("band_split", { n: segs.length })}</p>
        {capsule(false)}
        <p className="honest__arrow">{t("intro_f3_change")}</p>
        <p className="honest__status">{t("band_previous")}</p>
        {capsule(true)}
      </div>
      <p className="prev-tag honest__tag">
        <IconClock size={14} /> {t("stale_tag")}
      </p>
      <p className="honest__caveat">{t("donut_caveat")}</p>
    </div>
  );
}
