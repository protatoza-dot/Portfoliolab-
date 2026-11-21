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
    assert any(t["symbol"] == "^SET.BK" and t["limited"] for t in r["tickers"])


def test_normalize_matches_streamlit_rules():
    r = client.post("/api/normalize", json={"items": ["spx", "ptt.bk", "$$$", "aapl", "AAPL"]}).json()
    assert r["clean"] == ["^GSPC", "PTT.BK", "AAPL"]
    assert r["rejected"] == ["$$$"]
    assert ["SPX", "^GSPC"] in r["mapped"]


def test_validation_error_streams_failure_with_key():
    r = client.post("/api/optimize", json={"tickers": ["AAPL"], "start": "2022-01-01", "end": "2023-01-01",
                                           "riskFreePct": 4})
    ev = events(r.text)
    assert ev[0] == ("step", {"step": "validate"})
    assert ev[-1][0] == "failure" and ev[-1][1]["key"] == "e_min2"
