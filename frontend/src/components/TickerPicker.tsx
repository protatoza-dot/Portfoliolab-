import { AnimatePresence, motion } from "framer-motion";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { normalize } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type { Notices, TickerInfo } from "../lib/types";
import { IconClose, IconSearch } from "./Icons";
import { Tip } from "./Tip";

interface Props {
  universe: TickerInfo[];
  value: string[];
  max: number;
  onChange: (tickers: string[], notices: Notices) => void;
}

/**
 * One search box for everything: search by ticker or company, Enter adds ONLY the highlighted option, and any
 * other symbol can be typed and added with Enter. (No "select all matches" row, so one Enter never adds several.)
 */
export function TickerPicker({ universe, value, max, onChange }: Props) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const names = useMemo(() => Object.fromEntries(universe.map((u) => [u.symbol, u])), [universe]);

  const q = query.trim().toUpperCase();
  const matches = useMemo(() => {
    if (!q) return universe.filter((u) => !value.includes(u.symbol)).slice(0, 8);
    return universe
      .filter((u) => !value.includes(u.symbol) && (u.symbol.includes(q) || u.name.toUpperCase().includes(q)))
      .sort((a, b) => Number(!a.symbol.startsWith(q)) - Number(!b.symbol.startsWith(q)))
      .slice(0, 8);
  }, [q, universe, value]);
  const exact = matches.some((m) => m.symbol === q);
  // "COCA" finds KO by company name: the query is a name, so offering "Add COCA" as a symbol is noise.
  const nameOnly = matches.length > 0 && matches.every((m) => !m.symbol.includes(q));
  const options: { symbol: string; label: string; custom?: boolean; limited?: boolean }[] = [
    ...matches.map((m) => ({ symbol: m.symbol, label: m.name, limited: m.limited })),
    ...(q && !exact && !nameOnly && !value.includes(q)
      ? [{ symbol: q, label: t("add_symbol_unlisted", { sym: q }), custom: true }]
      : []),
  ];
  const full = value.length >= max;

  async function add(symbol: string) {
    if (full) return;
    const res = await normalize([...value, symbol]).catch(() => null);
    // A symbol with too little history is still allowed, but the warning comes before the run, not after it fails.
    if (res)
      onChange(res.clean, {
        rejected: res.rejected,
        mapped: res.mapped,
        limited: res.clean.filter((s) => names[s]?.limited),
      });
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  }

  function remove(symbol: string) {
    const next = value.filter((v) => v !== symbol);
    onChange(next, { rejected: [], mapped: [], limited: next.filter((s) => names[s]?.limited) });
    // Keyboard users keep their place in the search box; on touch screens, don't pop the keyboard up.
    if (!window.matchMedia("(pointer: coarse)").matches) inputRef.current?.focus();
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && !(e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const opt = options[active];
      if (opt) void add(opt.symbol);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "Backspace" && !query && value.length) {
      remove(value[value.length - 1]);
    }
  }

  return (
    <div className="picker">
      <ul className="chips" aria-label={t("pick_label")}>
        <AnimatePresence initial={false}>
          {value.map((sym) => (
            <motion.li
              key={sym}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.18 }}
              className={`chip${names[sym]?.limited ? " chip--warn" : ""}`}
              title={names[sym]?.name || sym}
            >
              <span className="chip__sym">{sym}</span>
              <button type="button" className="chip__x" onClick={() => remove(sym)} aria-label={t("remove_symbol", { sym })}>
                <IconClose size={14} />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <div className="combo">
        <IconSearch size={18} className="combo__icon" />
        <input
          ref={inputRef}
          className="field combo__input"
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          aria-label={t("pick_label")}
          placeholder={full ? t("max_reached", { n: max }) : t("pick_placeholder")}
          disabled={full}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onClick={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKey}
          autoComplete="off"
          spellCheck={false}
        />
        {open && options.length > 0 && (
          <ul className="combo__list" id={listId} role="listbox">
            {options.map((o, i) => (
              <li
                key={o.symbol + (o.custom ? "-c" : "")}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`combo__opt${i === active ? " is-active" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void add(o.symbol);
                }}
                onMouseEnter={() => setActive(i)}
              >
                {o.custom ? (
                  <span className="combo__name">{o.label}</span>
                ) : (
                  <>
                    <span className="combo__sym">{o.symbol}</span>
                    <span className="combo__name">{o.label}</span>
                    {o.limited && <span className="tag tag--warn">{t("limited")}</span>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Tip text={t("pick_hint")} label={t("tip_how_pick")} />
    </div>
  );
}
