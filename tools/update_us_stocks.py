"""
Rebuild backend/us_stocks.csv: the stocks the app accepts (listed on a US exchange, no ETFs, funds, warrants, ...).

Source: Nasdaq Trader's public symbol directory, which covers Nasdaq, NYSE, NYSE American, Arca and Cboe and flags ETFs.
Run it now and then to pick up new listings:  py tools/update_us_stocks.py
"""
import csv
import re
import urllib.request
from pathlib import Path

BASE = "https://www.nasdaqtrader.com/dynamic/SymDir/"
OUT = Path(__file__).resolve().parent.parent / "backend" / "us_stocks.csv"

SYMBOL = re.compile(r"^[A-Z]{1,5}(-[A-Z])?$")
# Read on the name with "representing the right to receive ..." removed, so ADRs are not mistaken for rights.
NOT_STOCK = re.compile(
    r"\bwarrants?\b|\brights?\b|\bpreferred (stock|shares?|securities)|\bpreference shares?|\bcumulative\b|\bperpetual\b|"
    r"\bnotes?\b|\bdebentures?\b|\bsubordinated\b|% |\betns?\b|\betf\b|\bindex\b|"
    r"\bunits?, each|- units?\.?$|\bequity units?$|\bunits? each consisting|\btest\b", re.I)
# Closed-end funds are baskets too, but the directory has no flag for them: recognised by name.
FUND = re.compile(
    r"\bfund\b|\bmunicipals?\b|\bterm trust\b|\bportfolio\b|"
    r"^(?!.*(propert|realty|reit)).*\b(income|credit|dividend|opportunit\w+|investment grade) trust\b|"
    r"\b(blackrock|gabelli|eaton vance|nuveen|invesco|franklin|guggenheim|western asset|pimco|abrdn|john hancock|mfs|dws)\b.*\btrust\b|"
    r"\beaton vance\b|\bgrayscale\b|\bstrats\b|"
    r"\b(gold|silver|platinum|palladium|bitcoin|ether\w*|solana|xrp|commodit\w+|currency\w*)\b.*\btrust\b", re.I)


def parse(text: str, name: int, etf: int, test: int) -> dict[str, str]:
    rows = {}
    for line in text.splitlines()[1:]:
        p = line.split("|")
        if len(p) < 8 or line.startswith("File Creation"):
            continue
        symbol, title = p[0].replace(".", "-"), p[name].strip()      # Yahoo writes BRK.B as BRK-B
        plain = re.sub(r"representing the right.*", "", title)
        # On Nasdaq a fifth letter W, U or P marks a warrant, a unit or a preferred share.
        suffixed = len(symbol) == 5 and symbol[-1] in "WUP"
        if (p[etf] == "N" and p[test] == "N" and SYMBOL.match(symbol) and not suffixed
                and not NOT_STOCK.search(plain) and not FUND.search(plain)):
            rows[symbol] = title
    return rows


def main() -> None:
    def get(f):
        return urllib.request.urlopen(BASE + f, timeout=60).read().decode("utf-8", "replace").replace("\r", "")
    nasdaq, other = get("nasdaqlisted.txt"), get("otherlisted.txt")
    stamp = re.search(r"File Creation Time: (\d{2})(\d{2})(\d{4})", nasdaq)
    rows = parse(nasdaq, 1, 6, 3) | parse(other, 1, 4, 6)
    rows = dict(sorted(rows.items()))
    if len(rows) < 4000:
        raise SystemExit(f"Only {len(rows)} symbols: the source looks incomplete, file not changed.")
    with OUT.open("w", encoding="utf-8", newline="") as f:
        f.write(f"# Nasdaq Trader symbol directory, {stamp[3]}-{stamp[1]}-{stamp[2]}. Rebuild: py tools/update_us_stocks.py\n")
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["symbol", "name"])
        w.writerows((s, re.split(r" - |\s+(?:Common|Ordinary|Capital|American Depositary)\b", t)[0].strip()) for s, t in rows.items())
    print(len(rows), "stocks written to", OUT)


if __name__ == "__main__":
    main()
