"""
One-off: move the finance core out of app.py VERBATIM into backend/portfolio_core.py, and make app.py import it.

Every moved block is copied character-for-character from app.py (located with `ast`), so the maths cannot drift.
Only two things are not verbatim, both outside the maths:
  * TranslatableError: the core version stores (key, values) and translates through a pluggable hook, because the
    core has no Streamlit session (app.py plugs its own `t()` in, so its messages are unchanged).
  * fetch_prices loses its `@st.cache_data` decorator (app.py re-wraps it with the same cache settings).

Usage: py -I extract_core.py <app.py> <portfolio_core.py out>
"""
import ast
import sys

MOVE_ASSIGN = [
    "TRADING_DAYS", "MIN_OBSERVATIONS", "N_RANDOM_PORTFOLIOS", "N_FRONTIER_POINTS",
    "MAX_TICKERS", "DEFAULT_TICKERS", "TICKER_RE", "TICKER_ALIASES", "LISTING_DATES",
    "_TICKER_UNIVERSE", "TICKER_UNIVERSE", "PRESET_TICKERS",
]
MOVE_FUNCS = [
    "normalize_tickers", "alias_hits", "fetch_prices", "compute_log_returns", "annualised_stats",
    "portfolio_performance", "_base_setup", "max_sharpe_portfolio", "min_variance_portfolio",
    "efficient_frontier", "random_portfolios", "validate_inputs", "apportion", "capital_in_both",
    "convert_capital",
]
MOVE_CLASSES = ["TranslatableError", "InputError", "OptimError"]

HEADER = '''"""
PortfolioLab finance core, shared by the Streamlit app (เว็ปไซต์ใหม่/app.py) and the web API (api.py).

Moved verbatim out of app.py by tools/extract_core.py, so both apps run byte-identical maths:
Markowitz mean-variance, SciPy SLSQP, log returns, annualised statistics, yfinance fetching, listing-date handling,
ticker aliases, validation and the display-only rounding (apportion) and currency helpers.
Do not change the maths here as part of design work (PRODUCT.md hard constraints).
"""

import re
from datetime import date, timedelta

import numpy as np
import pandas as pd
import yfinance as yf
from scipy.optimize import minimize


# --------------------------------------------------------------------------- #
# User-facing errors: a message KEY plus values. Each UI translates them itself.
# --------------------------------------------------------------------------- #
_translate = None


def set_translator(fn) -> None:
    """Plug a UI's translator in (key, **values) -> text. Without one, str(error) is the key."""
    global _translate
    _translate = fn


class TranslatableError(Exception):
    """User-facing error: stores a message key and is translated when displayed, not when raised."""

    def __init__(self, key: str, **values):
        super().__init__(key)
        self.key, self.values = key, values

    def __str__(self) -> str:
        if _translate is None:
            return self.key
        fmt = {k: v for k, v in self.values.items() if k != "culprits"}
        return _translate(self.key, **fmt)

'''


def main() -> None:
    app_path, out_path = sys.argv[1], sys.argv[2]
    src = open(app_path, encoding="utf-8").read()
    lines = src.splitlines(keepends=True)
    tree = ast.parse(src)

    blocks, remove = [], []
    found = set()
    for node in tree.body:
        name = None
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id if node.targets[0].id in MOVE_ASSIGN else None
        elif isinstance(node, ast.FunctionDef) and node.name in MOVE_FUNCS:
            name = node.name
        elif isinstance(node, ast.ClassDef) and node.name in MOVE_CLASSES:
            name = node.name
        if not name:
            continue
        found.add(name)
        start = (node.decorator_list[0].lineno if getattr(node, "decorator_list", None) else node.lineno) - 1
        end = node.end_lineno
        remove.append((start, end))
        if name == "TranslatableError":
            continue                                   # replaced by the HEADER version (translator hook)
        body_start = node.lineno - 1                   # drop decorators (fetch_prices' st.cache_data)
        blocks.append("".join(lines[body_start:end]))

    missing = (set(MOVE_ASSIGN) | set(MOVE_FUNCS) | set(MOVE_CLASSES)) - found
    if missing:
        raise SystemExit(f"not found in app.py: {sorted(missing)}")

    core = HEADER + "\n\n".join(b.rstrip("\n") + "\n" for b in blocks)
    with open(out_path, "w", encoding="utf-8", newline="") as fh:
        fh.write(core)

    # Rewrite app.py: remove the moved blocks, import them from the core instead.
    keep = []
    removed = set()
    for s, e in remove:
        removed.update(range(s, e))
    for i, line in enumerate(lines):
        if i not in removed:
            keep.append(line)
    new_src = "".join(keep)
    names = MOVE_ASSIGN + MOVE_FUNCS + MOVE_CLASSES
    import_block = (
        "# --------------------------------------------------------------------------- #\n"
        "# Finance core: shared with the web app, imported verbatim (see portfoliolab-web/backend/portfolio_core.py)\n"
        "# --------------------------------------------------------------------------- #\n"
        "import os as _os\n"
        "import sys as _sys\n\n"
        "_CORE_DIR = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), _os.pardir, \"portfoliolab-web\", \"backend\")\n"
        "if _os.path.normpath(_CORE_DIR) not in [_os.path.normpath(p) for p in _sys.path]:\n"
        "    _sys.path.insert(0, _os.path.normpath(_CORE_DIR))\n"
        "import portfolio_core as _core  # noqa: E402\n"
        "from portfolio_core import (  # noqa: E402\n"
        + "".join(f"    {n},\n" for n in names if n != "fetch_prices")
        + ")\n\n"
        "# Same cache as before the extraction: one hour, no spinner.\n"
        "fetch_prices = st.cache_data(show_spinner=False, ttl=3600)(_core.fetch_prices)\n\n"
    )
    marker = "# Design tokens"
    idx = new_src.index(marker)
    new_src = new_src[:idx] + import_block + new_src[idx:]
    # The core translates through app.py's own t() once it exists.
    new_src = new_src.replace(
        "def tx(key: str, **values) -> str:",
        "_core.set_translator(lambda key, **values: t(key, **values))\n\n\ndef tx(key: str, **values) -> str:",
        1,
    )
    with open(app_path, "w", encoding="utf-8", newline="") as fh:
        fh.write(new_src)
    print(f"core: {len(blocks)} blocks -> {out_path}; app.py: {len(remove)} blocks removed")


if __name__ == "__main__":
    main()
