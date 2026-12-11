"""Pick the busiest Binance spot coins that the site does NOT follow, and write data/outside.json.

The flow map has an OUTSIDE circle for money leaning into (or out of) assets the site has no circle for. Nobody can list every
other asset, so OUTSIDE is defined as: the 10 coins with the most dollar trading on Binance spot over the last 24 hours, leaving
out the coins the site already follows, their wrapped copies, and dollar-like coins (stablecoins). The list is rebuilt on every
publish, so it changes as the market does. The page then reads each coin's buy/sell history from Binance itself.

Binance's public market-data address needs no key. This script never guesses: if the reply is not in the expected form, or fewer
than MIN_FOUND coins pass the checks, it stops with an error and writes nothing. The workflow treats that as non-fatal.
"""
import datetime as dt
import json
import math
import pathlib
import re
import sys
import urllib.request

URL = "https://data-api.binance.vision/api/v3/ticker/24hr"
QUOTE = "USDT"
TOP = 10
MIN_FOUND = 5
TIMEOUT_S = 30
# Coins with their own circle on the map (keep in step with INSTRUMENTS and FLOW_GROUPS in dashboard.js), and wrapped or staked copies of them.
FOLLOWED = {"BTC", "ETH", "BNB", "XRP", "SOL", "PAXG", "XAUT", "NVDAB", "ANTB", "WBTC", "WBETH", "BNSOL", "BETH"}
# Dollar-like and other currency-like coins: trading them against USDT is dollars moving to dollars, not money leaving for an asset.
STABLE = {"USDC", "FDUSD", "TUSD", "USDP", "DAI", "BUSD", "USD1", "USDE", "PYUSD", "RLUSD", "XUSD", "BFUSD", "EUR", "EURI", "AEUR"}
MIN_DAY_RANGE = 0.005   # a coin whose price moved less than 0.5% all day is treated as currency-like and left out, even if it is not listed above
SYMBOL = re.compile(r"^[A-Z0-9]{2,15}$")


def number(value, what: str) -> float:
    try:
        n = float(value)
    except (TypeError, ValueError):
        raise RuntimeError(f"{what}: not a number ({value!r})") from None
    if not math.isfinite(n):
        raise RuntimeError(f"{what}: not a finite number")
    return n


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "QSEW-Tracker/1.0 (GitHub Actions; public data)", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
        if resp.status != 200:
            raise RuntimeError(f"{url}: HTTP {resp.status}")
        return json.loads(resp.read().decode("utf-8"))


def pick(rows) -> list:
    if not isinstance(rows, list) or len(rows) < 50:
        raise RuntimeError("unexpected reply: not a full list of markets")
    found = []
    for row in rows:
        symbol = row.get("symbol") if isinstance(row, dict) else None
        if not isinstance(symbol, str) or not symbol.endswith(QUOTE):
            continue
        base = symbol[: -len(QUOTE)]
        if not SYMBOL.match(base) or base in FOLLOWED or base in STABLE:
            continue
        volume, low, high = number(row.get("quoteVolume"), f"{symbol} volume"), number(row.get("lowPrice"), f"{symbol} low"), number(row.get("highPrice"), f"{symbol} high")
        if volume <= 0 or low <= 0 or (high - low) / low < MIN_DAY_RANGE:
            continue
        found.append((volume, symbol))
    found.sort(reverse=True)
    if len(found) < MIN_FOUND:
        raise RuntimeError(f"only {len(found)} markets passed the checks")
    return [symbol for _, symbol in found[:TOP]]


def main() -> int:
    out_dir = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    symbols = pick(get_json(URL))
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    (out_dir / "outside.json").write_text(json.dumps({"source": "Binance spot", "updated": stamp, "symbols": symbols}, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote outside.json: {', '.join(symbols)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
