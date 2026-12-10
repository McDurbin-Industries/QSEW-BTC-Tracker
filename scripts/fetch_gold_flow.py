"""Read the last 24 hours of buying and selling of Oro's GOLD token on Solana exchanges, from GeckoTerminal's free public API.

Why this exists: the site's flow map adds gold-backed tokens into one GOLD circle. Oro's GOLD does not trade on Binance, and no free
source gives its past buy/sell history. GeckoTerminal only reports the latest 24 hours, so this script is run once a day and each
day's figure is saved. After enough days are saved, the site can add them up like the other tokens.

GeckoTerminal (by CoinGecko) allows display of its keyless data with attribution, which the site shows.

Usage:
  fetch_gold_flow.py OUT_DIR [HISTORY_FILE]        write OUT_DIR/gold_flow.json (latest 24 hours + saved days) for the site
  fetch_gold_flow.py --record HISTORY_FILE         add today's figure to the saved days (run once a day by the schedule)

This script never guesses. If the reply does not contain the buy/sell figures in the expected form it stops with an error
and saves nothing. The workflow treats a failure here as non-fatal, so the rest of the site still publishes.
"""
import datetime as dt
import json
import math
import pathlib
import sys
import urllib.request

API = "https://api.geckoterminal.com/api/v2"
NETWORK = "solana"
GOLD = "GoLDppdjB1vDTPSGxyMJFqdnj134yH6Prg9eqsGDiw6A"   # Oro GOLD token address (given by the site owner, cross-checked against public listings)
USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"   # USD Coin on Solana
WSOL = "So11111111111111111111111111111111111111112"    # wrapped SOL
MAX_POOLS = 20            # the biggest pools by money held; tiny pools add noise, not information
MIN_RESERVE_USD = 1000.0
MAX_DAYS_KEPT = 800
TIMEOUT_S = 30


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "QSEW-Tracker/1.0 (GitHub Actions; public data)", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
        if resp.status != 200:
            raise RuntimeError(f"{url}: HTTP {resp.status}")
        return json.loads(resp.read().decode("utf-8"))


def number(value, what: str) -> float:
    try:
        n = float(value)
    except (TypeError, ValueError):
        raise RuntimeError(f"{what}: not a number ({value!r})") from None
    if not math.isfinite(n):
        raise RuntimeError(f"{what}: not a finite number")
    return n


def token_of(pool: dict, side: str) -> str:
    ident = str(pool.get("relationships", {}).get(side, {}).get("data", {}).get("id", ""))
    prefix = NETWORK + "_"
    if not ident.startswith(prefix):
        raise RuntimeError(f"pool {pool.get('id')!r}: unexpected {side} id {ident!r}")
    return ident[len(prefix):]


def gold_pools() -> list:
    """Addresses of the biggest pools that trade Oro GOLD."""
    listing = get_json(f"{API}/networks/{NETWORK}/tokens/{GOLD}/pools?page=1")
    rows = listing.get("data")
    if not isinstance(rows, list) or not rows:
        raise RuntimeError("no pools listed for the GOLD token")
    picked = []
    for pool in rows:
        attrs = pool.get("attributes", {})
        address = attrs.get("address")
        if not isinstance(address, str) or not address.isalnum():
            raise RuntimeError(f"unexpected pool address {address!r}")
        if GOLD not in (token_of(pool, "base_token"), token_of(pool, "quote_token")):
            continue
        reserve = number(attrs.get("reserve_in_usd") or 0, f"pool {address} reserve")
        if reserve >= MIN_RESERVE_USD:
            picked.append((reserve, address))
    if not picked:
        raise RuntimeError("no GOLD pool holds enough money to count")
    return [address for _, address in sorted(picked, reverse=True)[:MAX_POOLS]]


def last_24h() -> dict:
    """Net dollars of GOLD bought (+) or sold (-) in the latest 24 hours, split by what it was traded against."""
    addresses = gold_pools()
    reply = get_json(f"{API}/networks/{NETWORK}/pools/multi/{','.join(addresses)}?include_volume_breakdown=true")
    rows = reply.get("data")
    if not isinstance(rows, list) or not rows:
        raise RuntimeError("no pool data returned")
    out = {"usd": 0.0, "sol": 0.0, "other": 0.0, "vol": 0.0, "pools": 0}
    for pool in rows:
        attrs = pool.get("attributes", {})
        base, quote = token_of(pool, "base_token"), token_of(pool, "quote_token")
        if GOLD not in (base, quote):
            raise RuntimeError(f"pool {pool.get('id')!r} does not trade GOLD")
        net = attrs.get("net_buy_volume_usd")
        if not isinstance(net, dict) or "h24" not in net:
            raise RuntimeError("the reply has no 24-hour buy/sell figures (net_buy_volume_usd.h24)")
        # GeckoTerminal counts buying and selling of the pool's first ("base") token. If GOLD is the second token, buying the
        # first token means selling GOLD, so the sign is flipped.
        signed = number(net["h24"], "net buy volume") * (1 if base == GOLD else -1)
        other = quote if base == GOLD else base
        out["usd" if other == USDC else "sol" if other == WSOL else "other"] += signed
        out["vol"] += number((attrs.get("volume_usd") or {}).get("h24") or 0, "24-hour volume")
        out["pools"] += 1
    return {k: (v if k == "pools" else round(v, 2)) for k, v in out.items()}


def read_history(path: pathlib.Path) -> list:
    if not path.exists():
        return []
    saved = json.loads(path.read_text(encoding="utf-8"))
    days = saved.get("days")
    if saved.get("token") != GOLD or not isinstance(days, list):
        raise RuntimeError(f"{path}: not a saved history for this token")  # never overwrite something unexpected
    for day in days:
        dt.date.fromisoformat(day["d"])
        for key in ("usd", "sol", "other", "vol"):
            number(day[key], f"{path} {day['d']} {key}")
    return days


def main() -> int:
    args = sys.argv[1:]
    now = dt.datetime.now(dt.timezone.utc)
    if args and args[0] == "--record":
        if len(args) != 2:
            print(__doc__, file=sys.stderr)
            return 2
        path = pathlib.Path(args[1])
        days = read_history(path)
        entry = {"d": now.date().isoformat(), "t": now.strftime("%Y-%m-%dT%H:%M:%SZ"), **last_24h()}
        days = sorted([d for d in days if d["d"] != entry["d"]] + [entry], key=lambda d: d["d"])[-MAX_DAYS_KEPT:]
        path.write_text(json.dumps({"token": GOLD, "source": "GeckoTerminal", "days": days}, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"saved {entry}; {len(days)} day(s) kept")
        return 0
    if not args:
        print(__doc__, file=sys.stderr)
        return 2
    out_dir = pathlib.Path(args[0])
    days = read_history(pathlib.Path(args[1])) if len(args) > 1 else []
    latest, problem = None, None
    try:
        latest = {"t": now.strftime("%Y-%m-%dT%H:%M:%SZ"), **last_24h()}
    except Exception as exc:  # the saved days are still worth publishing without a fresh figure
        problem = str(exc)
        print(f"could not read the latest 24 hours: {exc}", file=sys.stderr)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "gold_flow.json").write_text(json.dumps({"token": GOLD, "source": "GeckoTerminal", "latest": latest, "days": days}, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote gold_flow.json: latest={'yes' if latest else 'no'}, {len(days)} saved day(s)")
    return 1 if problem else 0


if __name__ == "__main__":
    sys.exit(main())
