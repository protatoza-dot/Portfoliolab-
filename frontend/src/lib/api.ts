import type { Failure, Meta, Result, Step } from "./types";

export async function fetchMeta(): Promise<Meta> {
  const r = await fetch("/api/meta");
  if (!r.ok) throw new Error(`meta ${r.status}`);
  return r.json();
}

export interface Normalized {
  clean: string[];
  rejected: string[];
  /** Valid symbols the app does not cover: ETFs, crypto, indices, other markets. */
  notUs: string[];
  mapped: [string, string][];
}

/** Case, aliases, validity and duplicates (portfolio_core.normalize_tickers), then US-listed stocks only. */
export async function normalize(items: string[]): Promise<Normalized> {
  const r = await fetch("/api/normalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!r.ok) throw new Error(`normalize ${r.status}`);
  return r.json();
}

export interface OptimizeBody {
  tickers: string[];
  start: string;
  end: string;
  riskFreePct: number;
}

/**
 * Runs the optimisation and reports the server's real progress steps as they stream in (Server-Sent Events).
 * Resolves with the result or a translatable failure; network problems become a generic failure.
 */
export async function optimize(
  body: OptimizeBody,
  onStep: (s: Step) => void,
  signal?: AbortSignal,
): Promise<{ ok: true; result: Result } | { ok: false; failure: Failure }> {
  try {
    const r = await fetch("/api/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (!r.ok || !r.body) throw new Error(`optimize ${r.status}`);
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let cut: number;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, cut);
        buf = buf.slice(cut + 2);
        let event = "message";
        let data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event: ")) event = line.slice(7);
          else if (line.startsWith("data: ")) data += line.slice(6);
        }
        const payload = data ? JSON.parse(data) : {};
        if (event === "step") onStep(payload.step as Step);
        else if (event === "result") return { ok: true, result: payload as Result };
        else if (event === "failure") return { ok: false, failure: payload as Failure };
      }
    }
    throw new Error("stream ended without a result");
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return {
      ok: false,
      failure: { kind: "other", key: "err_generic", values: {}, culprits: [], detail: String(e) },
    };
  }
}
