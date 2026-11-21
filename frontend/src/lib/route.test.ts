import { describe, expect, it } from "vitest";
import { appHref, resolveRoute } from "./route";

describe("resolveRoute", () => {
  it("serves the intro at the root", () => {
    expect(resolveRoute("/", "")).toEqual({ kind: "intro" });
    expect(resolveRoute("/", "?lang=th")).toEqual({ kind: "intro" });
  });

  it("serves the app at /app, with or without a trailing slash or query", () => {
    expect(resolveRoute("/app", "")).toEqual({ kind: "app" });
    expect(resolveRoute("/app/", "?t=AAPL,MSFT")).toEqual({ kind: "app" });
  });

  it("forwards old share links at the root to the app with the same query", () => {
    expect(resolveRoute("/", "?t=AAPL,MSFT&lang=th")).toEqual({ kind: "redirect", to: "/app?t=AAPL,MSFT&lang=th" });
    expect(resolveRoute("/", "?c=500000&cc=USD")).toEqual({ kind: "redirect", to: "/app?c=500000&cc=USD" });
  });

  it("treats unknown paths as the intro", () => {
    expect(resolveRoute("/about", "")).toEqual({ kind: "intro" });
  });
});

describe("appHref", () => {
  it("keeps the language and any query", () => {
    expect(appHref("en")).toBe("/app");
    expect(appHref("th")).toBe("/app?lang=th");
    expect(appHref("th", "t=AAPL,MSFT")).toBe("/app?t=AAPL,MSFT&lang=th");
  });
});
