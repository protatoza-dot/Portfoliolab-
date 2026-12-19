"""
Which symbols the web app accepts: stocks listed on a US exchange (foreign companies listed there included; no ETFs,
crypto, indices or other markets). The list is a snapshot, rebuilt with tools/update_us_stocks.py.
portfolio_core stays general, because the maths does not depend on the market.
"""
import csv
from pathlib import Path

_PATH = Path(__file__).resolve().parent / "us_stocks.csv"


def _load() -> dict[str, str]:
    with _PATH.open(encoding="utf-8", newline="") as f:
        rows = csv.reader(line for line in f if not line.startswith("#"))
        next(rows)                                               # header
        return {symbol: name for symbol, name in rows}


US_STOCKS = _load()                                              # symbol -> company name


def split_us(symbols: list[str]) -> tuple[list[str], list[str]]:
    """(US-listed stocks, everything else), both in the given order."""
    return [s for s in symbols if s in US_STOCKS], [s for s in symbols if s not in US_STOCKS]
