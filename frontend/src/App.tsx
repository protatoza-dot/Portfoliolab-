import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AllocationView } from "./components/AllocationView";
import { BalanceBand } from "./components/BalanceBand";
import { CoachMark, FailureBanner, StaleBanner } from "./components/Banners";
import { Guide } from "./components/Guide";
import { HistoryView } from "./components/HistoryView";
import { IconClose, IconSliders } from "./components/Icons";
import { Landing } from "./components/Landing";
import { RunProgress } from "./components/RunProgress";
import { SettingsPanel } from "./components/SettingsPanel";
import { SummaryView } from "./components/SummaryView";
import { TopBar } from "./components/TopBar";
import { fetchMeta, optimize } from "./lib/api";
import { useI18n } from "./lib/i18n";
import { capitalInBoth, money } from "./lib/money";
import { cachedLogoColor, logoColor } from "./lib/logos";
import { colorMap } from "./lib/palette";
import type { Failure, Meta, Notices, Plan, PortfolioKey, Result, Settings, Step, Theme, View } from "./lib/types";
import { readSettings, writeSettings } from "./lib/url";
import { linkHasPlan, planQuery, readPlan } from "./lib/planUrl";
import { PlanView, type PlanHead } from "./components/PlanView";
import { moneyFit } from "./lib/planInputs";

function readTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

const sameInputs = (r: Result, s: Settings) =>
  r.inputs.tickers.join(",") === s.tickers.join(",") &&
  r.inputs.start === s.start &&
  r.inputs.end === s.end &&
  Math.abs(r.inputs.riskFreePct - s.riskFreePct) < 1e-9;

export default function App() {
  const { t, lang } = useI18n();
  const reduce = useReducedMotion();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [revealId, setRevealId] = useState(0);
  // No portfolio is pre-selected: picking one is the user's choice, made after both are shown side by side.
  const [portfolio, setPortfolio] = useState<PortfolioKey | null>(null);
  const [view, setView] = useState<View>("alloc");
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [guideOpen, setGuideOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notices, setNotices] = useState<Notices>({ rejected: [], mapped: [], limited: [] });
  // My plan (4th tab): read from the share link once the settings are known; written back with them.
  const [plan, setPlan] = useState<Plan | null>(null);
  // My plan's headline numbers (computed in PlanView), shown in the band while that tab is open.
  const [planHead, setPlanHead] = useState<PlanHead | null>(null);
  // A shared link that carries a plan opens on the My plan tab after its first run.
  const openPlanRef = useRef(linkHasPlan(location.search));
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const ready = !!meta && !!settings;
  // My plan hides the settings panel; the effect below re-attaches when it comes back.
  const settingsShown = !(view === "plan" && !!plan && !!result && !running);

  // Desktop: the settings card starts below the band, so its scroll area must end at the bottom of the window from
  // wherever the card currently sits (otherwise Run hangs below the fold until the page scrolls).
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      el.style.setProperty("--sheet-top", `${Math.max(16, Math.round(el.getBoundingClientRect().top))}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // The card also moves without any scroll: the capsule appears under the balance when a result arrives.
    const ro = new ResizeObserver(schedule);
    const band = document.querySelector(".band");
    if (band) ro.observe(band);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ready, settingsShown]);

  const editCapital = () => {
    if (window.matchMedia("(max-width: 999px)").matches) setSheetOpen(true);
    requestAnimationFrame(() => document.getElementById("cap-amount")?.focus());
  };

  // Load the ticker universe and defaults, then the settings (URL query wins over defaults).
  useEffect(() => {
    fetchMeta()
      .then((m) => {
        setMeta(m);
        const d = m.defaults;
        setSettings(
          readSettings({
            tickers: d.tickers,
            start: d.start,
            end: d.end,
            riskFreePct: d.riskFreePct,
            capital: { amount: d.capital, ccy: d.currency },
            displayCcy: d.currency,
            fx: d.fx,
          }),
        );
      })
      .catch(() => setMetaError(true));
  }, []);

  // The welcome guide opens once for a first-time visitor (a per-browser convenience; works without storage).
  useEffect(() => {
    if (!meta) return;
    let seen = false;
    try {
      seen = localStorage.getItem("pl-guided") === "1";
    } catch {
      /* storage blocked */
    }
    if (!seen) setGuideOpen(true);
  }, [meta]);

  useEffect(() => {
    if (settings && !plan) setPlan(readPlan(location.search, settings.displayCcy));
  }, [settings, plan]);

  useEffect(() => {
    if (settings) writeSettings(settings, lang, plan ? planQuery(plan) : "");
  }, [settings, lang, plan]);

  useEffect(() => {
    document.title = t("page_title");
  }, [t]);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("pl-theme", next);
    } catch {
      /* ignore */
    }
    setTheme(next);
  };

  // After the first guide, a one-time pointer at Run ("this is the button"); it goes on the first run or dismissal.
  const [coach, setCoach] = useState(false);
  const endCoach = () => {
    setCoach(false);
    try {
      localStorage.setItem("pl-coached", "1");
    } catch {
      /* ignore */
    }
  };
  const closeGuide = () => {
    setGuideOpen(false);
    try {
      localStorage.setItem("pl-guided", "1");
      if (localStorage.getItem("pl-coached") !== "1" && !result) setCoach(true);
    } catch {
      /* storage blocked: skip the pointer rather than show it on every visit */
    }
  };

  const run = useCallback(
    async (override?: Partial<Settings>) => {
      if (!settings) return;
      const s = { ...settings, ...override };
      if (override) setSettings(s);
      if (s.tickers.length < 2) return;
      if (coach) endCoach();
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setRunning(true);
      setFailure(null);
      setStep(null);
      setSheetOpen(false);
      try {
        const res = await optimize(
          { tickers: s.tickers, start: s.start, end: s.end, riskFreePct: s.riskFreePct },
          setStep,
          ctrl.signal,
        );
        if (res.ok) {
          setResult(res.result);
          setRevealId((n) => n + 1);
          // A run started from My plan (e.g. after the stale banner) stays on My plan; otherwise show the split.
          // Read the flag now: the updater runs later, after the ref has been reset.
          const openPlan = openPlanRef.current;
          openPlanRef.current = false;
          setView((v) => (openPlan || v === "plan" ? "plan" : "alloc"));
          // Bring the result into view only when it starts low on the screen (phones). On desktop the band, its
          // split capsule and the cards are already visible, and scrolling would hide the signature moment.
          requestAnimationFrame(() => {
            const top = resultsRef.current?.getBoundingClientRect().top ?? 0;
            if (top > window.innerHeight * 0.6)
              resultsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
          });
        } else {
          setFailure(res.failure); // the previous result (if any) stays on screen
        }
      } catch {
        /* aborted by a newer run */
      } finally {
        if (abortRef.current === ctrl) setRunning(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings, reduce, coach],
  );

  // Cancelling aborts the request; the previous result (if any) stays, marked as previous.
  const cancel = () => abortRef.current?.abort();

  // Recovery from a failed run: drop the culprits and run again, or, if fewer than two assets would remain,
  // drop them and take the user to the search box to pick another (never a silent no-op).
  const removeCulprits = (culprits: string[]) => {
    if (!settings) return;
    const next = settings.tickers.filter((x) => !culprits.includes(x));
    if (next.length >= 2) {
      void run({ tickers: next });
      return;
    }
    setSettings((prev) => (prev ? { ...prev, tickers: next } : prev));
    setFailure(null);
    if (window.matchMedia("(max-width: 999px)").matches) setSheetOpen(true);
    requestAnimationFrame(() => (document.querySelector(".combo__input") as HTMLInputElement | null)?.focus());
  };

  // Ctrl+Enter / Cmd+Enter runs from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void run();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run]);

  const capital = useMemo(
    () => (settings ? capitalInBoth(settings.capital.amount, settings.capital.ccy, settings.fx) : { usd: 0, thb: 0 }),
    [settings],
  );
  // Brand colours read from each logo. Loading starts as soon as tickers are picked, so they are ready by the reveal.
  const [logoColors, setLogoColors] = useState<Record<string, string | null>>({});
  const tickerKey = [...(settings?.tickers ?? []), ...(result?.tickers ?? [])].join(",");
  useEffect(() => {
    let alive = true;
    const symbols = [...new Set(tickerKey.split(",").filter(Boolean))];
    symbols.forEach((sym) => {
      const cached = cachedLogoColor(sym);
      if (cached !== undefined) {
        setLogoColors((m) => (sym in m ? m : { ...m, [sym]: cached }));
        return;
      }
      void logoColor(sym).then((c) => alive && setLogoColors((m) => ({ ...m, [sym]: c })));
    });
    return () => {
      alive = false;
    };
  }, [tickerKey]);
  const colors = useMemo(() => colorMap(result?.tickers ?? [], logoColors), [result, logoColors]);

  // Fetch the (large) chart bundle in the background once there is a result, so History opens without a blank pause.
  const hasResult = !!result;
  useEffect(() => {
    if (hasResult) void import("./components/Charts");
  }, [hasResult]);

  // A failure about tickers that are no longer selected is over.
  useEffect(() => {
    if (failure?.culprits.length && settings && failure.culprits.every((c) => !settings.tickers.includes(c))) setFailure(null);
  }, [failure, settings]);

  if (metaError) {
    return (
      <div className="fatal">
        <p>{t("err_generic")}</p>
      </div>
    );
  }
  if (!meta || !settings) return <div className="boot" aria-busy="true" />;

  const stale = !!result && !sameInputs(result, settings);
  // Numbers on screen that no longer match the settings (or a failed / in-flight run) must not look current.
  const resultState: "fresh" | "stale" | "failed" | "running" = running ? "running" : failure ? "failed" : stale ? "stale" : "fresh";
  // A failure banner with a one-click fix is the screen's primary action; Run steps down to secondary meanwhile.
  // Likewise while a fresh result waits for the user to pick a portfolio: picking is the next step, not re-running.
  const recovery =
    (!!failure && !running && failure.culprits.length > 0) || (resultState === "fresh" && !!result && !portfolio);
  const ccy = settings.displayCcy;
  const capitalText = money(ccy === "THB" ? capital.thb : capital.usd, ccy, 0);
  const onPlanTab = view === "plan" && !!plan && !!result && !running;
  const planMoney = (v: number) => moneyFit(v, plan ? plan.ccy : ccy, lang);
  const planSpan = (n: number) => (n === 1 ? t("plan_span_one") : t("plan_span_many", { n }));
  const planHeadline = onPlanTab
    ? {
        label: planHead ? t("plan_band_label", { span: planSpan(planHead.years) }) : t("plan_band_label_empty"),
        value: planHead ? planHead.mid : null,
        format: planMoney,
        sub:
          (planHead
            ? t("plan_band_sub", { lo: planMoney(planHead.lo), hi: planMoney(planHead.hi), paid: planMoney(planHead.paid) })
            : t("plan_band_sub_empty")) + (resultState !== "fresh" ? ` · ${t("band_previous")}` : ""),
        empty: t("plan_band_empty"),
        editTitle: t("plan_band_edit"),
      }
    : undefined;
  const focusPlan = () => (document.querySelector(".plan-row input") as HTMLInputElement | null)?.focus();

  let content: JSX.Element;
  if (running) content = <RunProgress key="progress" step={step} onCancel={cancel} />;
  else if (!result)
    content = (
      <Landing
        key="landing"
        tickers={settings.tickers}
        capitalText={capitalText}
        start={settings.start}
        end={settings.end}
        onGuide={() => setGuideOpen(true)}
      />
    );
  else if (view === "alloc")
    content = (
      <AllocationView
        key="alloc"
        result={result}
        portfolio={portfolio}
        capital={capital}
        ccy={ccy}
        colors={colors}
        revealId={revealId}
        previous={resultState !== "fresh"}
        onPortfolio={setPortfolio}
        onSummary={() => setView("summary")}
      />
    );
  else if (view === "summary")
    content = <SummaryView key="summary" result={result} revealId={revealId} previous={resultState !== "fresh"} capital={capital} ccy={ccy} />;
  else if (view === "plan" && plan)
    content = (
      <PlanView
        key="plan"
        result={result}
        plan={plan}
        onPlan={(patch) => setPlan((p) => (p ? { ...p, ...patch } : p))}
        capital={plan.ccy === "THB" ? capital.thb : capital.usd}
        colors={colors}
        previous={resultState !== "fresh"}
        onHead={setPlanHead}
      />
    );
  else
    content = (
      <HistoryView key="history" result={result} colors={colors} dark={theme === "dark"} previous={resultState !== "fresh"} />
    );

  return (
    <>
      <a className="skip" href="#results">{t("skip_link")}</a>
      <TopBar view={view} onView={setView} showTabs={!!result} theme={theme} onTheme={toggleTheme} onGuide={() => setGuideOpen(true)} />
      <BalanceBand
        capital={capital}
        ccy={ccy}
        result={result}
        portfolio={portfolio}
        onPortfolio={setPortfolio}
        colors={colors}
        revealId={revealId}
        showSwitch={view === "alloc" && !running}
        onEditCapital={onPlanTab ? focusPlan : editCapital}
        resultState={resultState}
        compact={!!result && !running && view !== "alloc"}
        // My plan: the band leads with the plan's answer, not the capital.
        headline={planHeadline}
      />
      {/* My plan has no settings panel: the plan is edited in place; settings change on the other tabs. */}
      <div className={`layout${onPlanTab ? " layout--solo" : ""}`}>
        {!onPlanTab && (
        <aside ref={sheetRef} className={`sheet${sheetOpen ? " is-open" : ""}`} aria-label={t("settings_title")}>
          <div className="sheet__bar">
            {coach && !sheetOpen && <CoachMark onDismiss={endCoach} />}
            <button type="button" className="btn btn--ghost" onClick={() => setSheetOpen((o) => !o)} aria-expanded={sheetOpen}>
              <IconSliders size={18} /> {t("sheet_open")}
            </button>
            {running ? (
              <button type="button" className="btn btn--ghost" onClick={cancel}>
                {t("cancel_run")}
              </button>
            ) : (
              <button type="button" className={`btn ${recovery ? "btn--ghost" : "btn--primary"}`} disabled={settings.tickers.length < 2} onClick={() => run()}>
                {t("run_short")}
              </button>
            )}
          </div>
          <div className="sheet__body">
            {/* Phones: the open sheet also closes from its own top edge, not only from the scrim or the bar. */}
            <div className="sheet__grab">
              <button type="button" className="icon-btn sheet__close" onClick={() => setSheetOpen(false)} aria-label={t("close")}>
                <IconClose size={20} />
              </button>
            </div>
            <SettingsPanel
              meta={meta}
              settings={settings}
              onChange={(patch) => setSettings((prev) => (prev ? { ...prev, ...patch } : prev))}
              onRun={() => run()}
              running={running}
              demoteRun={recovery}
              notices={notices}
              onNotices={setNotices}
            />
          </div>
          {/* Desktop: the pointer sits outside the card (the card body clips), level with Run. */}
          {coach && <CoachMark side onDismiss={endCoach} />}
        </aside>
        )}
        {sheetOpen && !onPlanTab && <button type="button" className="scrim" aria-label={t("close")} onClick={() => setSheetOpen(false)} />}

        <main
          id="results"
          ref={resultsRef}
          // Card-first views (landing, progress, allocation) rise onto the band; text-first views start below it.
          className={`results${result && !running && view !== "alloc" ? " results--below-band" : ""}`}
          tabIndex={-1}
        >
          {/* One banner at a time: a failure already says the previous result is kept. */}
          {failure && !running && (
            <FailureBanner
              failure={failure}
              kept={!!result}
              remaining={settings.tickers.filter((x) => !failure.culprits.includes(x)).length}
              onRemove={removeCulprits}
            />
          )}
          {stale && !running && !failure && <StaleBanner onRun={onPlanTab ? () => run() : undefined} />}
          {result?.windowNote && !running && (
            <p className="notice">{t("b_window", { d: result.windowNote.date, tk: result.windowNote.ticker })}</p>
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={running ? "p" : !result ? "l" : view}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {content}
            </motion.div>
          </AnimatePresence>
          <footer className="footer">
            <p>{t("footer")}</p>
            <p className="footer__credit">{t("footer_credit")}</p>
          </footer>
        </main>
      </div>
      <Guide open={guideOpen} onClose={closeGuide} />
    </>
  );
}
