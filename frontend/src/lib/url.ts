import type { Settings } from "./types";

/** Shareable settings in the URL query: ?t=AAPL,MSFT&s=2021-11-20&e=2026-11-20&rf=4&c=1000000&cc=THB&fx=35 */
export function readSettings(defaults: Settings): Settings {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number) => {
    const v = Number(q.get(k));
    return q.has(k) && Number.isFinite(v) ? v : d;
  };
  const date = (k: string, d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(q.get(k) ?? "") ? (q.get(k) as string) : d);
  const tickers = (q.get("t") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 30);
  const cc = q.get("cc") === "USD" ? "USD" : q.get("cc") === "THB" ? "THB" : defaults.capital.ccy;
  const amount = num("c", defaults.capital.amount);
  return {
    tickers: tickers.length ? tickers : defaults.tickers,
    start: date("s", defaults.start),
    end: date("e", defaults.end),
    riskFreePct: Math.min(10, Math.max(0, num("rf", defaults.riskFreePct))),
    capital: { amount: amount >= 1 ? amount : defaults.capital.amount, ccy: cc },
    displayCcy: cc,
    fx: Math.min(200, Math.max(1, num("fx", defaults.fx))),
  };
}

export function settingsQuery(s: Settings): string {
  const q = new URLSearchParams({
    t: s.tickers.join(","),
    s: s.start,
    e: s.end,
    rf: String(s.riskFreePct),
    c: String(s.capital.amount),
    cc: s.capital.ccy,
    fx: String(s.fx),
  });
  return q.toString();
}

/** `extra` carries other shareable state (My plan) so writing the settings never drops it from the link. */
export function writeSettings(s: Settings, lang: string, extra = "") {
  const q = settingsQuery(s) + (extra ? `&${extra}` : "") + (lang === "th" ? "&lang=th" : "");
  history.replaceState(null, "", `${location.pathname}?${q}`);
}
