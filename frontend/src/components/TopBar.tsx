import { motion } from "framer-motion";
import { useI18n } from "../lib/i18n";
import type { Lang, Theme, View } from "../lib/types";
import { CONTACT_URL } from "../lib/contact";
import { IconBook, IconHelp, IconLogo, IconMoon, IconSun } from "./Icons";

interface Props {
  view: View;
  onView: (v: View) => void;
  showTabs: boolean;
  theme: Theme;
  onTheme: () => void;
  onGuide: () => void;
}

export function TopBar({ view, onView, showTabs, theme, onTheme, onGuide }: Props) {
  const { t, lang, setLang } = useI18n();
  const tabs: { id: View; label: string }[] = [
    { id: "alloc", label: t("nav_alloc") },
    { id: "summary", label: t("nav_summary") },
    { id: "history", label: t("nav_history") },
    { id: "plan", label: t("nav_plan") },
  ];
  return (
    <header className="topbar">
      <div className="topbar__inner">
        {/* The brand leads back to the intro page ("/"); the tool itself lives at "/app". */}
        <a className="brand" href="/" aria-label="PortfolioLab">
          <IconLogo />
          <span className="brand__name">PortfolioLab</span>
        </a>
        {showTabs && (
          <nav className="tabs" aria-label={t("nav_label")}>
            {tabs.map((tb) => (
              <button
                key={tb.id}
                type="button"
                className={`tabs__btn${view === tb.id ? " is-on" : ""}`}
                aria-current={view === tb.id ? "page" : undefined}
                onClick={() => onView(tb.id)}
              >
                {view === tb.id && <motion.span layoutId="tab-pill" className="tabs__pill" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
                <span className="tabs__label">{tb.label}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="topbar__tools">
          <button type="button" className="icon-btn icon-btn--band icon-btn--label" onClick={onGuide} title={t("cta_guide")}>
            <IconBook size={18} />
            <span>{t("cta_guide")}</span>
          </button>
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
          <button type="button" className="icon-btn icon-btn--band" onClick={onTheme} aria-label={t("theme_label")} title={theme === "dark" ? t("theme_light") : t("theme_dark")}>
            {theme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}
