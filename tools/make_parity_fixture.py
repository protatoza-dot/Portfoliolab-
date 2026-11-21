"""
Build an offline parity fixture: synthetic prices -> the finance functions -> weights and stats.

Run once against the ORIGINAL app.py (before the core extraction) and again against portfolio_core.py; the two
JSON outputs must match exactly. Usage:
    py -I make_parity_fixture.py app <path-to-folder-with-app.py> <out.json>
    py -I make_parity_fixture.py core <path-to-backend-folder> <out.json>
"""
import json
import sys

import numpy as np
import pandas as pd


def synthetic_prices() -> pd.DataFrame:
    rng = np.random.default_rng(20261120)
    days = pd.bdate_range("2021-01-04", periods=900)
    drift = np.array([0.0006, 0.0004, 0.0009, 0.0002, 0.0005])
    vol = np.array([0.018, 0.015, 0.030, 0.035, 0.014])
    shocks = rng.standard_normal((len(days), 5)) * vol + drift
    prices = 100 * np.exp(np.cumsum(shocks, axis=0))
    return pd.DataFrame(prices, index=days, columns=["AAPL", "MSFT", "NVDA", "TSLA", "JPM"])


def main() -> None:
    mode, folder, out = sys.argv[1], sys.argv[2], sys.argv[3]
    sys.path.insert(0, folder)
    mod = __import__("app" if mode == "app" else "portfolio_core")
    prices = synthetic_prices()
    lr = mod.compute_log_returns(prices)
    mean, cov = mod.annualised_stats(lr)
    rf = 0.04
    w_s = mod.max_sharpe_portfolio(mean, cov, rf)
    w_m = mod.min_variance_portfolio(mean, cov)
    perf_s = mod.portfolio_performance(w_s, mean, cov)
    perf_m = mod.portfolio_performance(w_m, mean, cov)
    data = {
        "mean": mean.tolist(), "cov": cov.tolist(),
        "w_sharpe": w_s.tolist(), "w_minvar": w_m.tolist(),
        "perf_sharpe": list(perf_s), "perf_minvar": list(perf_m),
        "normalize": mod.normalize_tickers(["spx", "brk.b", "ptt.bk", "$$$", "AAPL", "aapl"]),
        "apportion_thb": mod.apportion(w_s, 1_000_000.0).tolist(),
        "apportion_pct": mod.apportion(w_s, 100.0).tolist(),
    }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=1)
    print("wrote", out)


if __name__ == "__main__":
    main()
