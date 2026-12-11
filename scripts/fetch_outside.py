"""Keep a running daily tally of money leaning into the busiest Binance coins that the site does NOT follow.

The flow map has an OUTSIDE circle for assets the site has no circle for. Nobody can list every other asset, so each day OUTSIDE
is: the 10 coins with the most dollar trading on Binance spot, leaving out the coins the site already follows, their wrapped
copies, and dollar-like coins (stablecoins). What is busiest changes from day to day, so the list is picked fresh every day and
that day's total is saved. The 30-day, 90-day and 1-year views on the site add up the saved days.

A day's figure is, for each of the 10 coins, dollars bought by takers minus dollars sold by takers (2 x taker buy quote volume
- quote volume, from Binance's daily candles), added together.

The tally has to start somewhere. Days from before the first save are filled once, using the list picked on that first day, and
are marked as not having their own list ("own": false). Every day saved after that uses its own list ("own": true). If the daily
job misses a day, that day is filled later from Binance's history with the list of the day it is filled, and marked "own": false.

Usage:
  fetch_outside.py OUT_DIR [HISTORY_FILE]     write OUT_DIR/outside.json for the site (saved days, plus any missing days filled in)
  fetch_outside.py --record HISTORY_FILE      add the newest finished day to the saved tally (run once a day by the schedule)

Binance's public market-data address needs no key. This script never guesses: if a reply is not in the expected form, or fewer
than MIN_FOUND coins pass the checks, it stops with an error and saves nothing. The workflow treats that as non-fatal.
"""
import datetime as dt
import json
import math
import pathlib
import re
import sys
import urllib.request

API = "https://data-api.binance.vision/api/v3"
URL = API + "/ticker/24hr"
HISTORY_DAYS = 400      # how far back the first fill goes (the site's longest view is 365 days)
MAX_DAYS_KEPT = 800
DAY_MS = 86_400_000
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


def daily_net(symbol: str) -> dict:
    """Finished UTC days for one market: day -> (net taker dollars, dollars traded). The newest candle is still forming and is dropped."""
    rows = get_json(f"{API}/klines?symbol={symbol}&interval=1d&limit={HISTORY_DAYS}")
    if not isinstance(rows, list) or len(rows) < 2:
        raise RuntimeError(f"{symbol}: no daily history")
    out = {}
    for row in rows[:-1]:
        if not isinstance(row, list) or len(row) < 11 or not isinstance(row[0], int) or row[0] % DAY_MS:
            raise RuntimeError(f"{symbol}: unexpected candle {row!r}")
        volume, taker_buy = number(row[7], f"{symbol} volume"), number(row[10], f"{symbol} taker buy")
        if volume < 0 or taker_buy < 0 or taker_buy > volume * 1.0001:
            raise RuntimeError(f"{symbol}: impossible volumes in {row!r}")
        day = dt.datetime.fromtimestamp(row[0] / 1000, dt.timezone.utc).date().isoformat()
        out[day] = (2 * taker_buy - volume, volume)
    return out


def read_history(path: pathlib.Path) -> list:
    if not path.exists():
        return []
    saved = json.loads(path.read_text(encoding="utf-8"))
    days = saved.get("days")
    if saved.get("what") != "outside" or not isinstance(days, list):
        raise RuntimeError(f"{path}: not a saved OUTSIDE tally")  # never overwrite something unexpected
    for day in days:
        dt.date.fromisoformat(day["d"])
        number(day["net"], f"{path} {day['d']} net")
        if not isinstance(day.get("own"), bool):
            raise RuntimeError(f"{path} {day['d']}: missing own flag")
    return days


def extend(days: list) -> tuple:
    """Add every finished day that is not saved yet, using today's list. Returns (days, today's list, newest finished day)."""
    symbols = pick(get_json(URL))
    per_symbol = {s: daily_net(s) for s in symbols}
    newest = max(max(d) for d in per_symbol.values())
    have = {d["d"] for d in days}
    first_fill = not days
    start = min(min(d) for d in per_symbol.values()) if first_fill else max(have)   # after the first fill, only days newer than the last saved day
    added = []
    for day in sorted({d for hist in per_symbol.values() for d in hist}):
        if day in have or (not first_fill and day <= start):
            continue
        counted = [s for s in symbols if day in per_symbol[s]]
        net = sum(per_symbol[s][day][0] for s in counted)
        vol = sum(per_symbol[s][day][1] for s in counted)
        entry = {"d": day, "net": round(net, 2), "vol": round(vol, 2), "n": len(counted), "own": day == newest}  # only the newest day is ranked by its own trading
        if entry["own"]:
            entry["symbols"] = [s[: -len(QUOTE)] for s in symbols]
        added.append(entry)
    return sorted(days + added, key=lambda d: d["d"])[-MAX_DAYS_KEPT:], symbols, newest


def main() -> int:
    args = sys.argv[1:]
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if args and args[0] == "--record":
        if len(args) != 2:
            print(__doc__, file=sys.stderr)
            return 2
        path = pathlib.Path(args[1])
        before = read_history(path)
        days, symbols, newest = extend(before)
        path.write_text(json.dumps({"what": "outside", "source": "Binance spot", "days": days}, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"saved {len(days) - len(before)} new day(s) up to {newest}; {len(days)} kept; today's list: {', '.join(symbols)}")
        return 0
    if not args:
        print(__doc__, file=sys.stderr)
        return 2
    out_dir = pathlib.Path(args[0])
    saved = read_history(pathlib.Path(args[1])) if len(args) > 1 else []
    days, symbols, problem = saved, [], None
    try:
        days, symbols, _ = extend(saved)   # fills in days the saved tally does not have yet; nothing is saved here
    except Exception as exc:
        problem = str(exc)
        print(f"could not read Binance: {exc}", file=sys.stderr)
        if not saved:
            return 1   # nothing to publish
    out_dir.mkdir(parents=True, exist_ok=True)
    first_own = next((d["d"] for d in days if d["own"]), None)
    slim = [{"d": d["d"], "net": d["net"], "own": d["own"]} for d in days[-HISTORY_DAYS:]]
    (out_dir / "outside.json").write_text(json.dumps({"source": "Binance spot", "updated": stamp, "today": [s[: -len(QUOTE)] for s in symbols], "own_since": first_own, "days": slim}, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote outside.json: {len(slim)} day(s), own list since {first_own}, today's list: {', '.join(symbols) or 'unknown'}")
    return 1 if problem else 0


if __name__ == "__main__":
    sys.exit(main())
