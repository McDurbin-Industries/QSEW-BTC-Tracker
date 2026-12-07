"""Fetch older tokenized-stock price history from CoinGecko's free public API and write data/token_history.json.

Used only to show NVIDIA token prices from before Binance listed its own NVIDIA token (June 2026).
CoinGecko's free plan allows display with attribution ("Data provided by CoinGecko"), which the site shows.
This script never guesses: it looks the coin up by its exact symbol and gives up (exit 1) if anything is unclear.
The workflow treats a failure here as non-fatal, so the rest of the site still publishes.
"""
import datetime as dt
import json
import pathlib
import sys
import urllib.parse
import urllib.request

API = "https://api.coingecko.com/api/v3"
TOKENS = {"nvda": "nvdax"}  # site tracker key -> exact CoinGecko symbol (xStocks NVIDIA token)
MIN_POINTS = 60
MAX_AGE_DAYS = 7
TIMEOUT_S = 30


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "QSEW-Tracker/1.0 (GitHub Actions; public data)", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
        if resp.status != 200:
            raise RuntimeError(f"{url}: HTTP {resp.status}")
        return json.loads(resp.read().decode("utf-8"))


def find_coin(symbol: str) -> dict:
    found = get_json(f"{API}/search?query={urllib.parse.quote(symbol)}")
    matches = [c for c in found.get("coins", []) if str(c.get("symbol", "")).lower() == symbol]
    if len(matches) != 1:
        raise RuntimeError(f"expected exactly one coin with symbol {symbol!r}, found {len(matches)}")
    return matches[0]


def daily_prices(coin_id: str) -> list:
    data = get_json(f"{API}/coins/{urllib.parse.quote(coin_id)}/market_chart?vs_currency=usd&days=365&interval=daily")
    by_day = {}
    for row in data.get("prices", []):
        ms, price = row
        if not isinstance(price, (int, float)) or price <= 0:
            raise RuntimeError(f"{coin_id}: bad price {price!r}")
        day = dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).date().isoformat()
        by_day[day] = round(float(price), 4)  # the last value seen for a day wins
    points = sorted(by_day.items())
    if len(points) < MIN_POINTS:
        raise RuntimeError(f"{coin_id}: only {len(points)} daily prices")
    newest = dt.date.fromisoformat(points[-1][0])
    if (dt.datetime.now(dt.timezone.utc).date() - newest).days > MAX_AGE_DAYS:
        raise RuntimeError(f"{coin_id}: newest price {newest} is stale")
    return [list(p) for p in points]


def main() -> int:
    out_dir = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    tokens = {}
    for key, symbol in TOKENS.items():
        coin = find_coin(symbol)
        points = daily_prices(coin["id"])
        tokens[key] = {"symbol": symbol, "coin_id": coin["id"], "name": coin.get("name", ""), "points": points}
        print(f"{key}: {coin['id']} ({coin.get('name')}), {len(points)} days, {points[0][0]} to {points[-1][0]}")
    doc = {"generated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
           "attribution": "Data provided by CoinGecko (https://www.coingecko.com)", "tokens": tokens}
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "token_history.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
