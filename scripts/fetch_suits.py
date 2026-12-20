"""Copy the picked "suits" pictures onto the site, for the Root.S slideshow.

The owner picks NFTs in the private picker page (suits-admin.html). The picks are saved in the site's database.
This script, run by the publish job, reads the public part of the picks (name, collection, picture address, order),
downloads each picture, shrinks it for phones and saves it as img/suits/<id>.webp. It then writes data/suits.json,
the list the slideshow reads. So the public page only ever loads pictures from this site.

Usage: python scripts/fetch_suits.py <site folder>

If the database cannot be read, nothing is written and the slideshow says the suits can't be shown right now.
A picture that cannot be downloaded or read is left out, and the rest still publish.
"""
from __future__ import annotations

import hashlib
import io
import ipaddress
import json
import socket
import sys
import time
import urllib.parse
import urllib.request
import warnings
from pathlib import Path

from PIL import Image

DB = "https://dkvvbdijmhjkdlnoubwg.supabase.co"
KEY = "sb_publishable_ggRQMmR9Mxbi1BGGwx6Ulw_V9lHolxM"  # public by design: read-only here
PICKS_URL = DB + "/rest/v1/suits_picks?select=name,collection,image_url,position&order=position.asc&limit=500"
MAX_BYTES = 15 * 1024 * 1024      # refuse pictures bigger than 15 MB
MAX_SIDE = 600                    # longest side after shrinking, in pixels
TIMEOUT = 20                      # seconds per download
TOTAL_BUDGET = 300                # stop downloading after 5 minutes in total
Image.MAX_IMAGE_PIXELS = 50_000_000  # refuse "decompression bomb" pictures...
warnings.simplefilter("error", Image.DecompressionBombWarning)  # ...at this size, not only at twice it


class HttpsOnlyRedirect(urllib.request.HTTPRedirectHandler):
    """Follow redirects only to other https addresses on public hosts."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def check_url(url: str) -> None:
    """Only https, and never a private or local network address (the picture addresses come from the database)."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or not parts.hostname:
        raise ValueError("not an https address")
    for info in socket.getaddrinfo(parts.hostname, parts.port or 443, proto=socket.IPPROTO_TCP):
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise ValueError("address is not on the public internet")


OPENER = urllib.request.build_opener(HttpsOnlyRedirect())


def download(url: str) -> bytes:
    check_url(url)
    req = urllib.request.Request(url, headers={"User-Agent": "QSEW-site-publisher/1.0", "Accept": "image/*"})
    with OPENER.open(req, timeout=TIMEOUT) as res:
        data = res.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("picture is larger than 15 MB")
    return data


def fetch_picks() -> list[dict]:
    req = urllib.request.Request(PICKS_URL, headers={"apikey": KEY, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
        rows = json.load(res)
    if not isinstance(rows, list):
        raise ValueError("unexpected reply from the database")
    return rows


def shrink(data: bytes) -> bytes:
    """Any common picture format in, a small WebP out. Animated pictures keep their first frame."""
    with Image.open(io.BytesIO(data)) as im:
        im.seek(0)
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
        im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, "WEBP", quality=82, method=4)
        return out.getvalue()


def clean(s, n: int) -> str:
    return s.strip()[:n] if isinstance(s, str) else ""


def build(site: Path, picks: list[dict], get=download) -> list[dict]:
    img_dir = site / "img" / "suits"
    img_dir.mkdir(parents=True, exist_ok=True)
    out, started = [], time.monotonic()
    for row in picks[:500]:
        name, url = clean(row.get("name"), 200), clean(row.get("image_url"), 2000)
        if not name or not url.startswith("https://"):
            continue
        if time.monotonic() - started > TOTAL_BUDGET:
            print("time budget used up; the remaining suits are left out this time", file=sys.stderr)
            break
        file_id = hashlib.sha256(url.encode()).hexdigest()[:16]
        target = img_dir / (file_id + ".webp")
        try:
            if not target.exists():  # the same picture picked twice is stored once
                target.write_bytes(shrink(get(url)))
        except Exception as e:  # one bad picture must not stop the others
            print(f"left out {name!r}: {e}", file=sys.stderr)
            continue
        entry = {"name": name, "img": f"img/suits/{file_id}.webp"}
        coll = clean(row.get("collection"), 200)
        if coll:
            entry["collection"] = coll
        out.append(entry)
    return out


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    site = Path(sys.argv[1])
    picks = fetch_picks()
    suits = build(site, picks)
    data_dir = site / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "suits.json").write_text(json.dumps(suits, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"suits: {len(suits)} of {len(picks)} picked pictures published")
    return 0


if __name__ == "__main__":
    sys.exit(main())
