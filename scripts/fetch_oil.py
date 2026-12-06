"""Download EIA oil and gasoline price history and write data/oil.json for the site.

EIA (U.S. Energy Information Administration) data is U.S. government work and in the public domain.
Run by the GitHub Pages workflow once a day. Exits non-zero (so nothing is published) if any file
is missing, malformed or stale, so the live site never shows broken numbers.
"""
import datetime as dt
import io
import json
import pathlib
import sys
import urllib.request

import xlrd  # reads the .xls files EIA publishes

SERIES = {
    # key: (EIA download URL, label, unit, max allowed age in days of the newest value)
    "wti": ("https://www.eia.gov/dnav/pet/hist_xls/RWTCd.xls", "Cushing, OK WTI spot price FOB", "USD per barrel", 14),
    "brent": ("https://www.eia.gov/dnav/pet/hist_xls/RBRTEd.xls", "Europe Brent spot price FOB", "USD per barrel", 14),
    "gasoline": ("https://www.eia.gov/dnav/pet/hist_xls/EMM_EPMR_PTE_NUS_DPGw.xls", "US regular all formulations retail gasoline price", "USD per gallon", 21),
}
MIN_POINTS = 500
TIMEOUT_S = 60


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "QSEW-Tracker/1.0 (GitHub Actions; public data)"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
        if resp.status != 200:
            raise RuntimeError(f"{url}: HTTP {resp.status}")
        return resp.read()


def parse(raw: bytes, url: str) -> list:
    book = xlrd.open_workbook(file_contents=raw)
    sheet = book.sheet_by_name("Data 1")  # EIA history files keep the series on this sheet
    points = []
    for r in range(sheet.nrows):
        date_cell, value_cell = sheet.cell(r, 0), sheet.cell(r, 1)
        if date_cell.ctype != xlrd.XL_CELL_DATE or value_cell.ctype != xlrd.XL_CELL_NUMBER:
            continue  # header rows and blank days
        day = xlrd.xldate_as_datetime(date_cell.value, book.datemode).date()
        points.append([day.isoformat(), round(float(value_cell.value), 4)])
    points.sort()
    if len(points) < MIN_POINTS:
        raise RuntimeError(f"{url}: only {len(points)} values found")
    dates = [p[0] for p in points]
    if len(set(dates)) != len(dates):
        raise RuntimeError(f"{url}: duplicate dates")
    return points


def main() -> int:
    out_dir = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    today = dt.date.today()
    series = {}
    for key, (url, label, unit, max_age) in SERIES.items():
        points = parse(download(url), url)
        newest = dt.date.fromisoformat(points[-1][0])
        if (today - newest).days > max_age:
            raise RuntimeError(f"{key}: newest value {newest} is older than {max_age} days")
        series[key] = {"label": label, "unit": unit, "source": url, "points": points}
        print(f"{key}: {len(points)} values, {points[0][0]} to {points[-1][0]}, latest {points[-1][1]}")
    doc = {"generated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
           "publisher": "U.S. Energy Information Administration (public domain)", "series": series}
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "oil.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
