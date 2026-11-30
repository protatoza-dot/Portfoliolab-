import { useEffect, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import { capitalInBoth, convertCapital, money, parseAmount, type Ccy } from "../lib/money";
import type { Meta, Notices, Settings } from "../lib/types";
import { IconChevron, IconLink } from "./Icons";
import { TickerPicker } from "./TickerPicker";
import { Tip } from "./Tip";

interface Props {
  meta: Meta;
  settings: Settings;
  /** Patch-style updates, merged with the LATEST settings by the parent (no stale overwrites). */
  onChange: (patch: Partial<Settings>) => void;
  onRun: () => void;
  running: boolean;
  /** A failure banner offers the fix: Run becomes a secondary button so the screen has one primary action. */
  demoteRun: boolean;
  notices: Notices;
  onNotices: (n: Notices) => void;
}

const fmtInput = (v: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

const yearsBetween =(a: string, b: string) => {
  const y = (Date.parse(b) - Date.parse(a)) / (365.25 * 864e5);
  return Number.isFinite(y) ? Math.round(y * 10) / 10 : 0;
};

/** Which capital error to show: name the actual problem, not a generic "at least 1". */
function capErrorKey(text: string, parsed: number | null): string {
  const raw = text.trim().replace(/^[฿$]\s*/, "");
  if (parsed !== null || raw === "" || /^-[\d.,\s]*$/.test(raw)) return "cap_err_min"; // a number, but under 1
  if (/^\d+,\d{1,2}$/.test(raw)) return "cap_err_decimal"; // "1,5": a comma used as the decimal point
  if (/^[\d.,\s]+$/.test(raw)) return "cap_err_format"; // digits, separators in the wrong places
  return "cap_err_digits"; // letters, "1e6", other symbols
}

export function SettingsPanel({ meta, settings: s, onChange, onRun, running, demoteRun, notices, onNotices }: Props) {
  const { t } = useI18n();
  const shown = Math.round(convertCapital(s.capital.amount, s.capital.ccy, s.displayCcy, s.fx) * 100) / 100;
  const [capText, setCapText] = useState(fmtInput(shown));
  // The i18n key of the current capital error (null when the field is fine).
  const [capError, setCapError] = useState<string | null>(null);
  const [fxOpen, setFxOpen] = useState(false);
  const [fxText, setFxText] = useState(String(s.fx));
  const [fxError, setFxError] = useState(false);
  const [copied, setCopied] = useState(false);
  const fxRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => setCapText(fmtInput(shown)), [shown]);
  useEffect(() => setFxText(String(s.fx)), [s.fx]);
  // A disclosure that opens below the fold scrolls itself into view inside the card.
  useEffect(() => {
    if (fxOpen) requestAnimationFrame(() => fxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }, [fxOpen]);

  function commitFx(text: string) {
    const v = parseAmount(text);
    if (v === null || v < 1 || v > 200) {
      setFxError(true);
      return;
    }
    setFxError(false);
    if (v !== s.fx) onChange({ fx: v });
  }

  const both = capitalInBoth(s.capital.amount, s.capital.ccy, s.fx);
  const other: Ccy = s.displayCcy === "THB" ? "USD" : "THB";
  const canRun = s.tickers.length >= 2 && !running;
  // Warnings follow the current selection, however it got there (picker, share link, example, remove-and-run).
  const info = new Map(meta.tickers.map((u) => [u.symbol, u]));
  const limited = s.tickers.filter((x) => info.get(x)?.limited);
  const unknown = s.tickers.filter((x) => !info.has(x));
  const fine = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  function commitCapital(text: string) {
    const v = parseAmount(text);
    if (v === null || v < 1) {
      // Say exactly what is wrong, and keep what the user typed so they can correct it (capital is unchanged).
      setCapError(capErrorKey(text, v));
      return;
    }
    setCapError(null);
    // Only a real edit changes the capital; an untouched field keeps the typed truth (and its exact currency).
    if (Math.abs(v - shown) >= 0.005) onChange({ capital: { amount: v, ccy: s.displayCcy } });
    else setCapText(fmtInput(shown));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  // Group headings stay for screen readers; on screen the field labels already say the same thing.
  return (
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (canRun) onRun();
      }}
    >
      <div className="settings__head">
        <h2 className="settings__title">{t("settings_title")}</h2>
        <button type="button" className="btn btn--link btn--xs" onClick={copyLink} title={t("copy_link")}>
          <IconLink size={15} /> {copied ? t("copied") : t("copy_link_short")}
        </button>
      </div>

      <section className="settings__group" aria-labelledby="g-assets">
        <h3 id="g-assets" className="sr-only">{t("sec_assets")}</h3>
        <TickerPicker
          universe={meta.tickers}
          value={s.tickers}
          max={meta.limits.maxTickers}
          onChange={(tickers, n) => {
            onChange({ tickers });
            onNotices(n);
          }}
        />
        {notices.rejected.length > 0 && (
          <p className="notice notice--warn">{t("notice_invalid", { items: notices.rejected.join(", ") })}</p>
        )}
        {limited.length > 0 && <p className="notice notice--warn">{t("notice_limited", { items: limited.join(", ") })}</p>}
        {unknown.length > 0 && <p className="notice">{t("notice_unknown", { items: unknown.join(", ") })}</p>}
        {notices.mapped.map(([a, b]) => (
          <p key={a} className="notice">{t("notice_mapped", { a, b })}</p>
        ))}
        <div className="row-2">
          <button type="button" className="btn btn--ghost" onClick={() => onChange({ tickers: [] })}>
            {t("btn_clear")}
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => onChange({ tickers: meta.defaults.tickers })}>
            {t("btn_example")}
          </button>
        </div>
      </section>

      <section className="settings__group" aria-labelledby="g-cap">
        <h3 id="g-cap" className="sr-only">{t("sec_capital")}</h3>
        <div className="lbl">
          <label htmlFor="cap-amount">{t("amount_label")}</label>
          <div className="cap-row">
            <div className="money-field">
              <span className="money-field__sym">{s.displayCcy === "THB" ? "฿" : "$"}</span>
              <input
                id="cap-amount"
                className={`field num${capError ? " field--error" : ""}`}
                inputMode="decimal"
                value={capText}
                aria-invalid={!!capError}
                aria-describedby={capError ? "cap-err" : undefined}
                onChange={(e) => setCapText(e.target.value)}
                onFocus={(e) => {
                  const el = e.target;
                  if (!capError) setCapText(String(shown)); // keep a rejected entry visible for correction
                  requestAnimationFrame(() => el.select());
                }}
                onBlur={(e) => commitCapital(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && commitCapital((e.target as HTMLInputElement).value)}
              />
            </div>
            <span className="seg seg--sm" role="radiogroup" aria-label={t("currency_label")}>
              {(["THB", "USD"] as Ccy[]).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={s.displayCcy === c} className={`seg__btn${s.displayCcy === c ? " is-on" : ""}`} onClick={() => onChange({ displayCcy: c })}>
                  {c}
                </button>
              ))}
            </span>
          </div>
          {capError && (
            <p id="cap-err" className="field-error" role="alert">
              {t(capError)}
            </p>
          )}
        </div>
        {/* FX only changes what is displayed, so it stays one tap away instead of in the main flow. */}
        <div className="fx-line">
          <span className="hint num">≈ {money(other === "USD" ? both.usd : both.thb, other)}</span>
          <span className="hint">·</span>
          <span className="hint">{t("fx_summary", { fx: s.fx })}</span>
          <button type="button" className="link-btn" aria-expanded={fxOpen} aria-controls="fx-field" onClick={() => setFxOpen((o) => !o)}>
            {t("fx_change")}
          </button>
        </div>
        {fxOpen && (
          <div ref={fxRef} className="fx-block">
            <label className="fx-row__field" id="fx-field">
              <span>{t("fx_label")}</span>
              <input
                className={`field field--sm num${fxError ? " field--error" : ""}`}
                inputMode="decimal"
                value={fxText}
                autoFocus
                aria-invalid={fxError}
                aria-describedby={fxError ? "fx-err" : undefined}
                onChange={(e) => setFxText(e.target.value)}
                onBlur={(e) => commitFx(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commitFx((e.target as HTMLInputElement).value))}
              />
            </label>
            {fxError && (
              <p id="fx-err" className="field-error" role="alert">
                {t("fx_invalid")}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Period and risk-free rate fold into one summary row, so the whole card fits above Run. */}
      <details
        className="more"
        onToggle={(e) => {
          if ((e.currentTarget as HTMLDetailsElement).open)
            requestAnimationFrame(() => moreRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
        }}
      >
        <summary className="more__summary">
          <span className="more__label">{t("more_summary")}</span>
          <span className="more__value num">
            {t("years_n", { n: yearsBetween(s.start, s.end) })} · {s.riskFreePct.toFixed(1)}%
          </span>
          <IconChevron size={16} className="more__chev" />
        </summary>
        <div className="more__body" ref={moreRef}>
          <section className="settings__group" aria-labelledby="g-time">
            <h3 id="g-time" className="sr-only">{t("sec_time")}</h3>
            <div className="row-2">
              <label className="lbl">
                {t("start_label")}
                <input type="date" className="field" value={s.start} max={s.end} onChange={(e) => e.target.value && onChange({ start: e.target.value })} />
              </label>
              <label className="lbl">
                {t("end_label")}
                <input type="date" className="field" value={s.end} min={s.start} max={meta.defaults.end} onChange={(e) => e.target.value && onChange({ end: e.target.value })} />
              </label>
            </div>
            <Tip text={t("period_help")} label={t("tip_period")} />
          </section>
          <section className="settings__group" aria-labelledby="g-risk">
            <h3 id="g-risk" className="sr-only">{t("sec_risk")}</h3>
            <label className="lbl">
              <span className="lbl__row">
                {t("rf_label")}
                <output className="num">{s.riskFreePct.toFixed(1)}%</output>
              </span>
              <input
                type="range"
                className="range"
                min={0}
                max={10}
                step={0.1}
                value={s.riskFreePct}
                onChange={(e) => onChange({ riskFreePct: Number(e.target.value) })}
                style={{ ["--p" as string]: `${s.riskFreePct * 10}%` }}
              />
            </label>
            <Tip text={t("rf_help")} label={t("tip_rf")} />
          </section>
        </div>
      </details>

      <div className="settings__run">
        {/* While running, Cancel lives in the progress card (desktop) or the sheet bar (phone); this stays busy. */}
        <button type="submit" className={`btn ${demoteRun ? "btn--ghost" : "btn--primary"} btn--run`} disabled={!canRun}>
          <span>{running ? t("running") : t("run_short")}</span>
          {fine && !running && <kbd>{mac ? "⌘" : "Ctrl"} + Enter</kbd>}
        </button>
        {s.tickers.length < 2 && <p className="hint hint--center">{t("empty_assets")}</p>}
      </div>
    </form>
  );
}
