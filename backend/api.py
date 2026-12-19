"""
Pep Lab API (FastAPI).

Thin layer over portfolio_core: it validates, fetches (with the same one-hour cache the Streamlit app uses),
optimises, and streams the real progress steps to the browser as Server-Sent Events. It also serves the built
frontend (frontend/dist) so one process, one port and one deploy cover the whole app.

Run locally:  py -m uvicorn api:app --port 8000   (from this folder)
"""

from __future__ import annotations

import json
import math
import os
import threading
import time
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import portfolio_core as core
from us_stocks import US_STOCKS, split_us

app = FastAPI(title="Pep Lab API", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(GZipMiddleware, minimum_size=1024)

CACHE_TTL = 3600            # seconds: the same one-hour cache as the Streamlit app
CHART_POINTS = 420          # rebased price series are thinned to about this many points for the chart

_cache: dict[tuple, tuple[float, pd.DataFrame, dict]] = {}
_cache_lock = threading.Lock()


def cached_fetch(tickers: tuple[str, ...], start: date, end: date):
    """core.fetch_prices with a one-hour TTL cache keyed like st.cache_data (errors are never cached)."""
    key = (tickers, start, end)
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < CACHE_TTL:
            return hit[1], hit[2]
    prices, first_dates = core.fetch_prices(tickers, start, end)
    with _cache_lock:
        _cache[key] = (now, prices, first_dates)
        if len(_cache) > 64:                                     # keep memory bounded on a small host
            oldest = min(_cache, key=lambda k: _cache[k][0])
            _cache.pop(oldest, None)
    return prices, first_dates


# --------------------------------------------------------------------------- #
# Meta + ticker normalisation
# --------------------------------------------------------------------------- #
@app.get("/api/meta")
def meta():
    today = date.today()
    return {
        "tickers": [
            {"symbol": s, "name": n} for s, n in core.TICKER_UNIVERSE.items() if s in US_STOCKS
        ],
        "aliases": core.TICKER_ALIASES,
        "defaults": {
            "tickers": core.DEFAULT_TICKERS,
            "start": (today - timedelta(days=5 * 365)).isoformat(),
            "end": today.isoformat(),
            "riskFreePct": 4.0,
            "capital": 1_000_000.0,
            "currency": "THB",
            "fx": 35.0,
        },
        "limits": {"maxTickers": core.MAX_TICKERS, "minObservations": core.MIN_OBSERVATIONS},
    }


class NormalizeIn(BaseModel):
    items: list[str] = Field(default_factory=list, max_length=200)


@app.post("/api/normalize")
def normalize(body: NormalizeIn):
    """The core's rules (split, upper-case, aliases such as TSMC -> TSM, de-duplication), then US-listed stocks only."""
    clean, rejected = core.normalize_tickers(body.items)
    clean, not_us = split_us(clean)
    mapped = [(typed, symbol) for typed, symbol in core.alias_hits(body.items) if symbol in clean]
    return {"clean": clean, "rejected": rejected, "notUs": not_us, "mapped": mapped}


# --------------------------------------------------------------------------- #
# Optimisation (Server-Sent Events: step, step, ..., result | error)
# --------------------------------------------------------------------------- #
class OptimizeIn(BaseModel):
    tickers: list[str] = Field(min_length=0, max_length=200)
    start: date
    end: date
    riskFreePct: float = Field(ge=0, le=100)


def _num(x) -> float | None:
    x = float(x)
    return None if (math.isnan(x) or math.isinf(x)) else x


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


def _error_payload(exc: core.TranslatableError, kind: str) -> dict:
    values = {k: (str(v) if not isinstance(v, (int, float)) else v) for k, v in exc.values.items() if k != "culprits"}
    return {"kind": kind, "key": exc.key, "values": values, "culprits": list(exc.values.get("culprits", []))}


def _thin(df: pd.DataFrame, n: int) -> pd.DataFrame:
    if len(df) <= n:
        return df
    idx = np.unique(np.linspace(0, len(df) - 1, n).round().astype(int))
    return df.iloc[idx]


def run_optimization(body: OptimizeIn):
    """Generator of SSE strings. Runs the Streamlit app's exact pipeline, step by step."""
    try:
        yield _sse("step", {"step": "validate"})
        tickers, _rejected = core.normalize_tickers(body.tickers)
        _, not_us = split_us(tickers)                            # e.g. an old shared link with PTT.BK or BTC-USD
        if not_us:
            raise core.InputError("e_not_us", items=", ".join(not_us), culprits=not_us)
        core.validate_inputs(tickers, body.start, body.end)

        yield _sse("step", {"step": "download"})
        prices, first_dates = cached_fetch(tuple(tickers), body.start, body.end)

        yield _sse("step", {"step": "returns"})
        log_returns = core.compute_log_returns(prices)
        limit_tk = max(first_dates, key=lambda k: first_dates[k])
        limit_date = first_dates[limit_tk]
        starts_late = limit_date > pd.Timestamp(body.start) + pd.Timedelta(days=7)
        if len(log_returns) < core.MIN_OBSERVATIONS:
            if starts_late:
                raise core.InputError("e_few_obs_tk", n=len(log_returns), m=core.MIN_OBSERVATIONS,
                                      tk=limit_tk, d=str(limit_date.date()), culprits=[limit_tk])
            raise core.InputError("e_few_obs", n=len(log_returns), m=core.MIN_OBSERVATIONS)
        mean_returns, cov_matrix = core.annualised_stats(log_returns)

        yield _sse("step", {"step": "solve"})
        rf = body.riskFreePct / 100.0
        w_sharpe = core.max_sharpe_portfolio(mean_returns, cov_matrix, rf)
        w_minvar = core.min_variance_portfolio(mean_returns, cov_matrix)

        def perf(w):
            ret, vol = core.portfolio_performance(w, mean_returns, cov_matrix)
            return {"ret": ret, "vol": vol, "sharpe": _num((ret - rf) / vol) if vol > 1e-12 else None}

        vols = np.sqrt(np.diag(cov_matrix))
        rebased = _thin(prices / prices.iloc[0] * 100, CHART_POINTS)
        corr = log_returns.corr()
        result = {
            "tickers": tickers,
            "names": {t: core.TICKER_UNIVERSE.get(t, "") for t in tickers},
            "weights": {"max": [float(x) for x in w_sharpe], "min": [float(x) for x in w_minvar]},
            "perf": {"max": perf(w_sharpe), "min": perf(w_minvar)},
            "assets": [
                {"ticker": t, "ret": float(mean_returns[i]), "vol": float(vols[i]),
                 "sharpe": _num((mean_returns[i] - rf) / vols[i]) if vols[i] > 1e-12 else None}
                for i, t in enumerate(tickers)
            ],
            "corr": [[_num(v) for v in row] for row in corr.values],
            "rebased": {
                "dates": [d.strftime("%Y-%m-%d") for d in rebased.index],
                "series": {t: [_num(v) for v in rebased[t].values] for t in tickers},
            },
            "prices": {
                "dates": [d.strftime("%Y-%m-%d") for d in prices.index],
                "series": {t: [round(float(v), 4) for v in prices[t].values] for t in tickers},
            },
            "rf": rf,
            "tradingDays": int(len(log_returns)),
            "firstDay": prices.index[0].strftime("%Y-%m-%d"),
            "lastDay": prices.index[-1].strftime("%Y-%m-%d"),
            "windowNote": {"ticker": limit_tk, "date": str(limit_date.date())} if starts_late else None,
            "inputs": {"tickers": tickers, "start": body.start.isoformat(), "end": body.end.isoformat(),
                       "riskFreePct": body.riskFreePct},
        }
        yield _sse("result", result)
    except core.InputError as exc:
        yield _sse("failure", _error_payload(exc, "input"))
    except core.OptimError as exc:
        yield _sse("failure", _error_payload(exc, "optim"))
    except Exception as exc:  # noqa: BLE001 - never crash the stream; the UI shows a generic message
        yield _sse("failure", {"kind": "other", "key": "err_generic", "values": {},
                               "culprits": [], "detail": f"{type(exc).__name__}: {exc}"})


@app.post("/api/optimize")
def optimize(body: OptimizeIn):
    return StreamingResponse(
        run_optimization(body), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/health")
def health():
    return JSONResponse({"ok": True})


# --------------------------------------------------------------------------- #
# Built frontend (single-page app) — mounted last so /api/* always wins
# --------------------------------------------------------------------------- #
DIST = Path(os.environ.get("FRONTEND_DIST", Path(__file__).resolve().parent.parent / "frontend" / "dist"))
if DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    # index.html names the current hashed bundles, so browsers must revalidate it on every load;
    # otherwise a heuristically cached copy keeps pointing at the previous deploy's assets.
    NO_CACHE = {"Cache-Control": "no-cache"}

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        target = (DIST / path).resolve()
        if path and target.is_file() and DIST.resolve() in target.parents and target.name != "index.html":
            return FileResponse(target)
        return FileResponse(DIST / "index.html", headers=NO_CACHE)
