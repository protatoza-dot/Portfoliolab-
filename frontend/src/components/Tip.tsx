import { useI18n } from "../lib/i18n";
import { IconInfo } from "./Icons";

/** A tap-to-open explanation: keeps helper prose out of the way until someone asks for it. */
export function Tip({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n();
  return (
    <details className="tip">
      <summary>
        <IconInfo size={16} /> <span>{label ?? t("tip_label")}</span>
      </summary>
      <p>{text}</p>
    </details>
  );
}
