/** Query keys that belong to the app's shareable settings (see lib/url.ts). */
const APP_KEYS = ["t", "s", "e", "rf", "c", "cc", "fx"];

export type Route = { kind: "app" } | { kind: "intro" } | { kind: "redirect"; to: string };

/**
 * "/app" is the tool; "/" is the intro page. Links shared before the intro existed point at "/?t=…": anything at "/"
 * carrying app settings is forwarded to "/app" with the same query, so no old link breaks.
 */
export function resolveRoute(pathname: string, search: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/app") return { kind: "app" };
  const q = new URLSearchParams(search);
  if (path === "/" && APP_KEYS.some((k) => q.has(k))) return { kind: "redirect", to: `/app${search}` };
  return { kind: "intro" };
}

/** Link into the app, keeping the visitor's language. */
export function appHref(lang: string, query = ""): string {
  const parts = [query, lang === "th" ? "lang=th" : ""].filter(Boolean);
  return `/app${parts.length ? `?${parts.join("&")}` : ""}`;
}
