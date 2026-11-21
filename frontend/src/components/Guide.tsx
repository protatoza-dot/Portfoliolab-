import { useEffect, useRef } from "react";
import { useI18n } from "../lib/i18n";
import type { Lang } from "../lib/types";
import { IconClose } from "./Icons";

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Native <dialog>: focus trap, Esc to close, inert page behind it. Carries its own language switch. */
export function Guide({ open, onClose }: Props) {
  const { t, html, lang, setLang } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // showModal focuses the first control (the EN button); the guide's job is "Get started", so focus lands there.
    if (open && !d.open) {
      d.showModal();
      startRef.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Three one-line steps about the task itself; the details live in the tips beside each setting.
  const steps = [1, 2, 3].map((n) => ({ n, title: t(`gs${n}`) }));

  return (
    <dialog ref={ref} className="guide" onClose={onClose} aria-labelledby="guide-title">
      <div className="guide__top">
        <h2 id="guide-title" className="guide__title">{t("guide_title")}</h2>
        <div className="seg seg--sm" role="radiogroup" aria-label={t("lang_label")}>
          {(["en", "th"] as Lang[]).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={lang === l} className={`seg__btn${lang === l ? " is-on" : ""}`} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t("close")}>
          <IconClose />
        </button>
      </div>
      <p className="guide__intro">{t("guide_intro")}</p>
      <ol className="guide__steps">
        {steps.map((s) => (
          <li key={s.n} className="guide__step">
            <span className="guide__num" aria-hidden>{s.n}</span>
            <h3 className="guide__step-title">{s.title}</h3>
          </li>
        ))}
      </ol>
      <p className="guide__note" dangerouslySetInnerHTML={html("g_note")} />
      <div className="guide__foot">
        <button type="button" className="btn btn--primary btn--lg" onClick={onClose} ref={startRef}>
          {t("g_start")}
        </button>
      </div>
    </dialog>
  );
}
