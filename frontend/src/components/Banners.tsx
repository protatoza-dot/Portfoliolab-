import { motion } from "framer-motion";
import { useI18n } from "../lib/i18n";
import type { Failure } from "../lib/types";
import { IconClock, IconClose, IconWarn } from "./Icons";

/** One-time pointer at the Run button after the first guide. Sits just above the button, arrow pointing down. */
export function CoachMark({ onDismiss, side = false }: { onDismiss: () => void; side?: boolean }) {
  const { t } = useI18n();
  return (
    <motion.div
      className={`coach${side ? " coach--side" : ""}`}
      role="status"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      <span>{t("coach_run")}</span>
      <button type="button" className="coach__x" onClick={onDismiss} aria-label={t("close")}>
        <IconClose size={14} />
      </button>
    </motion.div>
  );
}

/** Tag over any view whose figures are from an earlier calculation (same treatment on every tab). */
export function PrevTag() {
  const { t } = useI18n();
  return (
    <p className="prev-tag">
      <IconClock size={14} /> {t("stale_tag")}
    </p>
  );
}

/** `onRun`: My plan has no Run button, so the banner carries the re-run itself. */
export function StaleBanner({ onRun }: { onRun?: () => void } = {}) {
  const { t, html } = useI18n();
  return (
    <motion.div className="banner banner--warn" role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
      <IconWarn size={18} />
      {onRun ? (
        <div className="banner__body">
          <p>{t("plan_stale")}</p>
          <button type="button" className="btn btn--primary btn--sm" onClick={onRun}>
            {t("plan_recalc")}
          </button>
        </div>
      ) : (
        <p dangerouslySetInnerHTML={html("stale_banner")} />
      )}
    </motion.div>
  );
}

/** The only banner shown after a failed run: what went wrong, the one-click recovery, and whether old numbers remain. */
export function FailureBanner({
  failure,
  kept,
  remaining,
  onRemove,
}: {
  failure: Failure;
  kept: boolean;
  /** How many assets stay selected once the culprits are removed: under two, a re-run is impossible. */
  remaining: number;
  onRemove: (c: string[]) => void;
}) {
  const { t } = useI18n();
  const message =
    failure.kind === "optim"
      ? t("err_optim", { msg: t(failure.key, failure.values) })
      : failure.kind === "input"
        ? t(failure.key, failure.values)
        : t("err_generic");
  return (
    <motion.div className="banner banner--error" role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
      <IconWarn size={18} />
      <div className="banner__body">
        <p>{message}</p>
        {kept && <p className="banner__small">{t("stale_kept")}</p>}
        {failure.culprits.length > 0 && (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => onRemove(failure.culprits)}>
            {remaining >= 2
              ? t("btn_remove_run", { tk: failure.culprits.join(", ") })
              : t("btn_remove_pick", { tk: failure.culprits.join(", ") })}
          </button>
        )}
        {failure.detail && (
          <details className="banner__details">
            <summary>{t("generic_detail")}</summary>
            <code>{failure.detail}</code>
          </details>
        )}
      </div>
    </motion.div>
  );
}
