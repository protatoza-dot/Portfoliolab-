import { useI18n } from "../lib/i18n";
import { AssetLogo } from "./AssetLogo";
import { IconBook } from "./Icons";

interface Props {
  tickers: string[];
  capitalText: string;
  start: string;
  end: string;
  onGuide: () => void;
}

/**
 * First screen before any result: a quiet preview of where the money will land (one ghost card per chosen stock),
 * what will be used, and the guide. The run itself stays the single primary action in the settings card / sheet bar.
 */
export function Landing({ tickers, capitalText, start, end, onGuide }: Props) {
  const { t, html } = useI18n();
  const ready = tickers.length >= 2;
  const shown = tickers.slice(0, 6);
  // Non-breaking hyphens keep "2021-11-22" on one line (it used to break as "2021-11- / 22" on phones).
  const nb = (d: string) => d.replace(/-/g, "‑");
  return (
    <div className="view">
      <section className="card cta">
        <div className="ghost-split" aria-hidden>
          <ul className="ghost-grid">
            {shown.map((tk) => (
              <li key={tk} className="ghost">
                <span className="ghost__head">
                  <AssetLogo symbol={tk} color="#cbd5e1" size={30} />
                  <span className="ghost__tk">{tk}</span>
                  <span className="ghost__pct">? %</span>
                </span>
                <span className="ghost__amt" />
                <span className="ghost__bar" />
              </li>
            ))}
            {tickers.length > shown.length && <li className="ghost ghost--more">+{tickers.length - shown.length}</li>}
          </ul>
        </div>
        <h2 className="cta__title">{t("cta_heading")}</h2>
        {ready ? (
          <p className="cta__text" dangerouslySetInnerHTML={html("cta_note", { tickers: tickers.join(", "), capital: capitalText, start: nb(start), end: nb(end) })} />
        ) : (
          <p className="cta__text">{t("empty_assets")}</p>
        )}
        <div className="cta__actions">
          <button type="button" className="btn btn--ghost" onClick={onGuide}>
            <IconBook size={18} /> {t("cta_guide")}
          </button>
        </div>
      </section>
    </div>
  );
}
