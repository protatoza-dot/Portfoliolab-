"""API contract tests that run offline: meta, normalisation, validation errors over the event stream."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

import api  # noqa: E402

client = TestClient(api.app)


def events(text: str):
    out = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line)
        out.append((lines["event"], json.loads(lines["data"])))
    return out


def test_meta():
    r = client.get("/api/meta").json()
    assert r["defaults"]["tickers"] == ["AAPL", "MSFT", "NVDA", "TSLA", "JPM"]
    symbols = {t["symbol"] for t in r["tickers"]}
    assert {"AAPL", "TSM", "BRK-B"} <= symbols
    assert not symbols & {"SPY", "GLD", "BTC-USD", "^GSPC", "^SET.BK"}


def test_normalize_keeps_us_listed_stocks_only():
    r = client.post("/api/normalize", json={"items": ["spx", "ptt.bk", "btc-usd", "spy", "$$$", "tsmc", "aapl", "AAPL"]}).json()
    assert r["clean"] == ["TSM", "AAPL"]
    assert r["rejected"] == ["$$$"]
    assert r["notUs"] == ["^GSPC", "PTT.BK", "BTC-USD", "SPY"]
    assert r["mapped"] == [["TSMC", "TSM"]]


def test_validation_error_streams_failure_with_key():
    r = client.post("/api/optimize", json={"tickers": ["AAPL"], "start": "2022-01-01", "end": "2023-01-01",
                                           "riskFreePct": 4})
    ev = events(r.text)
    assert ev[0] == ("step", {"step": "validate"})
    assert ev[-1][0] == "failure" and ev[-1][1]["key"] == "e_min2"


def test_symbol_outside_the_us_fails_before_any_download():
    r = client.post("/api/optimize", json={"tickers": ["AAPL", "PTT.BK", "BTC-USD"], "start": "2022-01-01",
                                           "end": "2023-01-01", "riskFreePct": 4})
    ev = events(r.text)
    assert [e for e, _ in ev] == ["step", "failure"]
    assert ev[-1][1]["key"] == "e_not_us" and ev[-1][1]["culprits"] == ["PTT.BK", "BTC-USD"]
