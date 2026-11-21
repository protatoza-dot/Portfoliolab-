import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import en from "../i18n/en.json";
import th from "../i18n/th.json";
import type { Lang } from "./types";

const TABLES: Record<Lang, Record<string, string>> = { en, th };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Vars = Record<string, string | number>;

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Plain text: placeholders filled, no HTML. */
  t: (key: string, vars?: Vars) => string;
  /** Trusted HTML strings from our own tables (they carry <b>, <ul>); variables are escaped. */
  html: (key: string, vars?: Vars) => { __html: string };
}

const Ctx = createContext<I18n | null>(null);

function fill(text: string, vars: Vars | undefined, escape: boolean) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (escape ? esc(String(vars[k])) : String(vars[k])) : m));
}

const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&mdash;/g, "—").replace(/&amp;/g, "&");

function readLang(): Lang {
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "th" || q === "en") return q;
    const s = localStorage.getItem("pl-lang");
    if (s === "th" || s === "en") return s;
  } catch {
    /* storage blocked: default below */
  }
  return "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem("pl-lang", lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  const t = useCallback(
    (key: string, vars?: Vars) => strip(fill(TABLES[lang][key] ?? TABLES.en[key] ?? key, vars, false)),
    [lang],
  );
  const html = useCallback(
    (key: string, vars?: Vars) => ({ __html: fill(TABLES[lang][key] ?? TABLES.en[key] ?? key, vars, true) }),
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang: setLangState, t, html }), [lang, t, html]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside provider");
  return v;
}
