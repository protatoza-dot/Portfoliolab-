"""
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

TRADING_DAYS = 252          # Used to annualise daily statistics


MIN_OBSERVATIONS = 30       # Minimum number of daily return rows required


N_RANDOM_PORTFOLIOS = 2500  # Random portfolios plotted as background cloud


N_FRONTIER_POINTS = 50      # Resolution of the efficient frontier curve


MAX_TICKERS = 30


DEFAULT_TICKERS = ["AAPL", "MSFT", "NVDA", "TSLA", "JPM"]


TICKER_RE = re.compile(r"^[A-Z0-9^][A-Z0-9.\-=^]{0,14}$")   # sane Yahoo-style symbol


TICKER_ALIASES = {
    "TSMC": "TSM", "BRK.B": "BRK-B", "BRK.A": "BRK-A", "GOOGLE": "GOOGL",
    "SPX": "^GSPC", "^SPX": "^GSPC", "$SPX": "^GSPC", ".SPX": "^GSPC",
}


LISTING_DATES = {"SPCX": date(2026, 6, 12)}


_TICKER_UNIVERSE = [
    ("NVDA", "NVIDIA"), ("MSFT", "Microsoft"), ("AAPL", "Apple"),
    ("GOOGL", "Alphabet (A)"), ("GOOG", "Alphabet (C)"), ("AMZN", "Amazon"), ("SPCX", "SpaceX"),
    ("BTC-USD", "Bitcoin"), ("META", "Meta Platforms"), ("AVGO", "Broadcom"),
    ("TSLA", "Tesla"), ("BRK-B", "Berkshire Hathaway B"), ("TSM", "TSMC"),
    ("SPY", "SPDR S&P 500 ETF"), ("VOO", "Vanguard S&P 500 ETF"),
    ("IVV", "iShares Core S&P 500"), ("VTI", "Vanguard Total Market"),
    ("QQQ", "Invesco QQQ (Nasdaq-100)"), ("LLY", "Eli Lilly"), ("WMT", "Walmart"),
    ("JPM", "JPMorgan Chase"), ("V", "Visa"), ("ORCL", "Oracle"), ("MA", "Mastercard"),
    ("XOM", "Exxon Mobil"), ("NFLX", "Netflix"), ("COST", "Costco"),
    ("JNJ", "Johnson & Johnson"), ("PLTR", "Palantir"), ("ETH-USD", "Ethereum"),
    ("HD", "Home Depot"), ("BAC", "Bank of America"), ("ABBV", "AbbVie"),
    ("PG", "Procter & Gamble"), ("UNH", "UnitedHealth"), ("KO", "Coca-Cola"),
    ("CVX", "Chevron"), ("GE", "GE Aerospace"), ("AMD", "AMD"), ("CSCO", "Cisco"),
    ("TMUS", "T-Mobile US"), ("WFC", "Wells Fargo"), ("MS", "Morgan Stanley"),
    ("NOW", "ServiceNow"), ("IBM", "IBM"), ("CRM", "Salesforce"), ("ABT", "Abbott Labs"),
    ("AXP", "American Express"), ("MCD", "McDonald's"), ("LIN", "Linde"), ("MRK", "Merck"),
    ("DIS", "Disney"), ("PEP", "PepsiCo"), ("UBER", "Uber"), ("ISRG", "Intuitive Surgical"),
    ("INTU", "Intuit"), ("T", "AT&T"), ("GS", "Goldman Sachs"), ("VZ", "Verizon"),
    ("RTX", "RTX"), ("BKNG", "Booking Holdings"), ("QCOM", "Qualcomm"), ("ADBE", "Adobe"),
    ("TXN", "Texas Instruments"), ("NEE", "NextEra Energy"), ("PFE", "Pfizer"),
    ("CAT", "Caterpillar"), ("AMGN", "Amgen"), ("SPGI", "S&P Global"), ("BLK", "BlackRock"),
    ("PANW", "Palo Alto Networks"), ("NKE", "Nike"), ("LOW", "Lowe's"), ("HON", "Honeywell"),
    ("UNP", "Union Pacific"), ("AMAT", "Applied Materials"), ("MU", "Micron"),
    ("INTC", "Intel"), ("SBUX", "Starbucks"), ("BA", "Boeing"), ("DE", "Deere"),
    ("LMT", "Lockheed Martin"), ("CRWD", "CrowdStrike"), ("COIN", "Coinbase"),
    ("SHOP", "Shopify"), ("PYPL", "PayPal"), ("ARM", "Arm Holdings"), ("MRVL", "Marvell"),
    ("NEM", "Newmont"), ("NOC", "Northrop Grumman"),
    # Global / ADRs
    ("ASML", "ASML"), ("SAP", "SAP"), ("NVO", "Novo Nordisk"), ("NVS", "Novartis"),
    ("AZN", "AstraZeneca"), ("SHEL", "Shell"), ("TM", "Toyota"), ("HSBC", "HSBC"),
    ("SONY", "Sony"), ("BABA", "Alibaba"), ("TCEHY", "Tencent (US-listed shares)"), ("PDD", "PDD Holdings"),
    ("SE", "Sea Ltd"), ("MELI", "MercadoLibre"), ("SPOT", "Spotify"), ("BIDU", "Baidu"),
    ("NVR", "NVR Inc."), ("NVST", "Envista Holdings"),
    # ETFs
    ("VUG", "Vanguard Growth ETF"), ("VEA", "Vanguard Developed Mkts"),
    ("VWO", "Vanguard Emerging Mkts"), ("GLD", "SPDR Gold Shares"), ("IAU", "iShares Gold Trust"),
    ("AGG", "iShares US Agg Bond"), ("BND", "Vanguard Total Bond"), ("IWM", "iShares Russell 2000"),
    ("DIA", "SPDR Dow Jones ETF"), ("SCHD", "Schwab US Dividend"), ("TLT", "iShares 20+Y Treasury"),
    ("XLK", "Technology Select SPDR"), ("XLF", "Financial Select SPDR"),
    ("XLE", "Energy Select SPDR"), ("XLV", "Health Care Select SPDR"),
    ("SMH", "VanEck Semiconductor"), ("ARKK", "ARK Innovation"), ("VNQ", "Vanguard Real Estate"),
    ("EFA", "iShares MSCI EAFE"), ("EEM", "iShares MSCI Emerging"), ("SLV", "iShares Silver Trust"),
    # Crypto
    ("XRP-USD", "XRP"), ("BNB-USD", "BNB"), ("SOL-USD", "Solana"),
    ("DOGE-USD", "Dogecoin"), ("ADA-USD", "Cardano"), ("AVAX-USD", "Avalanche"),
    # Market indices (Yahoo Finance symbols start with ^)
    ("^GSPC", "S&P 500 Index (SPX)"), ("^IXIC", "Nasdaq Composite Index"),
    # Yahoo Finance currently returns almost no price history for the SET index, so the label says so up front.
    ("^DJI", "Dow Jones Industrial Average"), ("^SET.BK", "SET Index (Thailand) · limited Yahoo data"),
]


TICKER_UNIVERSE = dict(_TICKER_UNIVERSE)          # symbol -> name (insertion order = rank)


PRESET_TICKERS = list(TICKER_UNIVERSE)            # options shown in the dropdown, ranked


class InputError(TranslatableError):
    """Raised when the user's input (tickers, dates, data) is unusable."""


class OptimError(TranslatableError):
    """Raised when the optimiser cannot find a solution."""


def normalize_tickers(raw_items) -> tuple[list[str], list[str]]:
    """
    Clean user-entered symbols: split on commas/spaces, upper-case, apply aliases
    (e.g. TSMC -> TSM), drop invalid symbols and duplicates while keeping order.
    Returns (clean_symbols, rejected_tokens).
    """
    clean, rejected = [], []
    for item in raw_items:
        for token in re.split(r"[,;\s]+", str(item).strip().upper()):
            if not token:
                continue
            token = TICKER_ALIASES.get(token, token)
            if not TICKER_RE.match(token):
                rejected.append(token)
            elif token not in clean:
                clean.append(token)
    return clean[:MAX_TICKERS], rejected


def alias_hits(raw_items) -> list[tuple[str, str]]:
    """(typed, mapped) pairs for symbols that were swapped for the Yahoo Finance symbol, e.g. ('SPX', '^GSPC')."""
    hits: list[tuple[str, str]] = []
    for item in raw_items:
        for token in re.split(r"[,;\s]+", str(item).strip().upper()):
            target = TICKER_ALIASES.get(token)
            if target and target != token and (token, target) not in hits:
                hits.append((token, target))
    return hits


def capital_in_both(amount: float, currency: str, fx: float) -> tuple[float, float]:
    """Return the capital as (USD, THB) given the entered amount, its currency code and THB-per-USD rate."""
    if currency == "USD":
        return amount, amount * fx
    return (amount / fx if fx > 0 else 0.0), amount


def convert_capital(amount: float, src: str, dst: str, fx: float) -> float:
    """Convert a capital amount between THB and USD (fx = THB per 1 USD). Display/conversion only."""
    if src == dst or fx <= 0:
        return amount
    return amount / fx if dst == "USD" else amount * fx


def fetch_prices(tickers: tuple[str, ...], start: date, end: date) -> tuple[pd.DataFrame, dict]:
    """
    Download daily adjusted closing prices from Yahoo Finance.

    Returns (prices, first_dates):
      * prices      - DataFrame (rows = dates, columns = tickers) aligned to the days ALL assets traded
      * first_dates - {ticker: first day that ticker has a price}, used to explain a shortened history
    Raises InputError (translated when displayed) for invalid tickers / empty results.
    """
    # yfinance treats `end` as exclusive, so add one day to include the chosen date.
    raw = yf.download(
        list(tickers),
        start=start,
        end=end + timedelta(days=1),
        auto_adjust=True,
        progress=False,
    )

    if raw is None or raw.empty:
        raise InputError("e_no_data")

    # `Close` is a DataFrame for multiple tickers and (in some versions) also for one.
    prices = raw["Close"]
    if isinstance(prices, pd.Series):
        prices = prices.to_frame(name=tickers[0])
    prices = prices.copy()
    if getattr(prices.index, "tz", None) is not None:           # make dates timezone-naive
        prices.index = prices.index.tz_localize(None)

    # Re-used symbols: ignore prices dated before the real listing (see LISTING_DATES).
    for symbol, listed in LISTING_DATES.items():
        if symbol in prices.columns:
            prices.loc[prices.index < pd.Timestamp(listed), symbol] = np.nan

    # Invalid, delisted or not-yet-listed symbols come back as an empty column (or no column at all).
    bad = [x for x in tickers if x not in prices.columns or prices[x].isna().all()]
    if bad:
        raise InputError("e_bad_tickers", items=", ".join(bad), culprits=bad)
    prices = prices[list(tickers)]                               # keep the user's ticker order

    # Message only (no change to the data or the maths): an asset with fewer than MIN_OBSERVATIONS prices
    # of its own can never reach the required overlap, so name it now instead of a generic "no overlap" error.
    counts = prices.notna().sum()
    short = [x for x in tickers if counts[x] < MIN_OBSERVATIONS]
    if short:
        worst = min(short, key=lambda x: counts[x])
        raise InputError("e_short_history", tk=", ".join(short), n=int(counts[worst]), m=MIN_OBSERVATIONS,
                         culprits=short)

    # Assets can have different listing dates (IPOs). Remember when each one starts ...
    first_dates = {x: prices[x].first_valid_index() for x in tickers}

    # ... then keep only the days every asset traded: dropna() aligns everything to the common overlap,
    # so a recently listed stock shortens the history instead of crashing the app.
    prices = prices.dropna()
    if prices.empty:
        raise InputError("e_no_overlap")

    return prices, first_dates


def compute_log_returns(prices: pd.DataFrame) -> pd.DataFrame:
    """Daily log returns: ln(P_t / P_{t-1})."""
    return np.log(prices / prices.shift(1)).dropna()


def annualised_stats(log_returns: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Annualised mean-return vector and covariance matrix."""
    mean_returns = log_returns.mean().values * TRADING_DAYS
    cov_matrix = log_returns.cov().values * TRADING_DAYS
    return mean_returns, cov_matrix


def portfolio_performance(weights, mean_returns, cov_matrix) -> tuple[float, float]:
    """Expected return and volatility (std-dev) for a given weight vector."""
    ret = float(np.dot(weights, mean_returns))
    vol = float(np.sqrt(weights @ cov_matrix @ weights))
    return ret, vol


def _base_setup(n_assets: int):
    """Common bounds, constraints and starting point for all optimisations."""
    bounds = tuple((0.0, 1.0) for _ in range(n_assets))              # 0 <= w_i <= 1
    sum_to_one = {"type": "eq", "fun": lambda w: np.sum(w) - 1.0}    # sum(w) == 1
    x0 = np.repeat(1.0 / n_assets, n_assets)                         # equal-weight start
    return bounds, sum_to_one, x0


def max_sharpe_portfolio(mean_returns, cov_matrix, risk_free_rate) -> np.ndarray:
    """Maximise the Sharpe ratio  (R_p - R_f) / sigma_p  by minimising its negative."""
    n = len(mean_returns)
    bounds, sum_to_one, x0 = _base_setup(n)

    def neg_sharpe(w):
        ret, vol = portfolio_performance(w, mean_returns, cov_matrix)
        return -(ret - risk_free_rate) / vol if vol > 1e-12 else 1e6

    result = minimize(
        neg_sharpe, x0, method="SLSQP", bounds=bounds, constraints=[sum_to_one]
    )
    if not result.success:
        raise OptimError("e_maxsharpe", msg=result.message)
    return result.x


def min_variance_portfolio(mean_returns, cov_matrix) -> np.ndarray:
    """Minimise total portfolio variance."""
    n = len(mean_returns)
    bounds, sum_to_one, x0 = _base_setup(n)

    result = minimize(
        lambda w: w @ cov_matrix @ w,
        x0,
        method="SLSQP",
        bounds=bounds,
        constraints=[sum_to_one],
    )
    if not result.success:
        raise OptimError("e_minvar", msg=result.message)
    return result.x


def efficient_frontier(mean_returns, cov_matrix, min_var_ret) -> tuple[list, list]:
    """
    Trace the efficient frontier: for each target return between the
    minimum-variance portfolio's return and the best single asset's return,
    find the lowest-volatility portfolio that achieves it.
    """
    n = len(mean_returns)
    bounds, sum_to_one, x0 = _base_setup(n)
    targets = np.linspace(min_var_ret, mean_returns.max(), N_FRONTIER_POINTS)

    vols, rets = [], []
    for target in targets:
        constraints = [
            sum_to_one,
            {"type": "eq", "fun": lambda w, tgt=target: np.dot(w, mean_returns) - tgt},
        ]
        res = minimize(
            lambda w: w @ cov_matrix @ w,
            x0,
            method="SLSQP",
            bounds=bounds,
            constraints=constraints,
        )
        if res.success:  # silently skip any target the solver could not reach
            r, v = portfolio_performance(res.x, mean_returns, cov_matrix)
            rets.append(r)
            vols.append(v)
            x0 = res.x   # warm-start the next target for stability
    return vols, rets


def random_portfolios(mean_returns, cov_matrix, risk_free_rate, n=N_RANDOM_PORTFOLIOS):
    """Monte-Carlo cloud of long-only portfolios (for visual context)."""
    rng = np.random.default_rng(42)
    weights = rng.dirichlet(np.ones(len(mean_returns)), size=n)  # rows sum to 1
    rets = weights @ mean_returns
    vols = np.sqrt(np.einsum("ij,jk,ik->i", weights, cov_matrix, weights))
    sharpes = (rets - risk_free_rate) / vols
    return vols, rets, sharpes


def apportion(weights, total: float, unit: float = 0.01) -> np.ndarray:
    """
    DISPLAY ONLY. Split `total` into multiples of `unit` in proportion to `weights` (largest-remainder method),
    so the displayed parts add up to the displayed total exactly (no ฿1,000,001.00 against ฿1,000,000.00).
    The optimiser's weights are not changed; this only decides how each rounded amount is printed.
    """
    w = np.clip(np.asarray(weights, dtype=float), 0.0, None)
    n_units = int(round(total / unit)) if total > 0 else 0
    if w.sum() <= 0 or n_units <= 0:
        return np.zeros(len(w))
    raw = w / w.sum() * n_units
    base = np.floor(raw).astype(np.int64)
    remainder = int(n_units - base.sum())
    order = np.argsort(-(raw - base), kind="stable")
    base[order[:remainder]] += 1
    return base * unit


def validate_inputs(tickers: list[str], start: date, end: date) -> None:
    """Raise InputError (translated when displayed) for anything we can detect before hitting the network."""
    if len(tickers) < 2:
        raise InputError("e_min2")
    if len(tickers) > MAX_TICKERS:
        raise InputError("e_max", n=MAX_TICKERS)
    if start >= end:
        raise InputError("e_start_end")
    if end > date.today():
        raise InputError("e_future")
    if (end - start).days < 60:
        raise InputError("e_range")
