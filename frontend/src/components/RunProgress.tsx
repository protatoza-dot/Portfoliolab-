import { motion } from "framer-motion";
import { useI18n } from "../lib/i18n";
import type { Step } from "../lib/types";
import { IconCheck } from "./Icons";

const STEPS: Step[] = ["validate", "download", "returns", "solve"];

/** Waiting state: the server's real steps as a timeline, plus skeletons shaped like the result that will land. */
export function RunProgress({ step, onCancel }: { step: Step | null; onCancel: () => void }) {
  const { t } = useI18n();
  const current = step ? STEPS.indexOf(step) : -1;
  return (
    <div className="view" aria-busy="true">
      <section className="card progress" role="status" aria-live="polite">
        <div className="progress__head">
          <h2 className="progress__title">{t("running")}</h2>
          {/* Phones cancel from the sticky sheet bar instead, so only one Cancel is ever on screen. */}
          <button type="button" className="btn btn--ghost btn--sm hide-narrow" onClick={onCancel}>
            {t("cancel_run")}
          </button>
        </div>
        <ol className="progress__steps">
          {STEPS.map((s, i) => {
            const state = i < current ? "done" : i === current ? "now" : "todo";
            return (
              <li key={s} className={`progress__step is-${state}`}>
                <span className="progress__mark" aria-hidden>
                  {state === "done" ? <IconCheck size={14} /> : state === "now" ? <motion.span className="progress__pulse" layoutId="pulse" /> : null}
                </span>
                {t(`s_${s}`)}
              </li>
            );
          })}
        </ol>
      </section>
      <div className="stock-grid" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="card stock skeleton-card">
            <span className="skeleton skeleton--line" style={{ width: "55%" }} />
            <span className="skeleton skeleton--big" />
            <span className="skeleton skeleton--line" style={{ width: "35%" }} />
            <span className="skeleton skeleton--bar" />
          </div>
        ))}
      </div>
    </div>
  );
}
