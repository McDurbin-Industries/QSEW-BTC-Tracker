# QSEW Tracker

A simple web page with three tabs: **BTC** (Bitcoin), **NVDAB** (NVIDIA token) and **ANTB** (Anthropic token). Each shows the current price, a few basic price numbers, a chart of daily closing prices, price levels, and past price moves.

The NVIDIA tab shows NVDAB, a token on Binance that tracks NVIDIA shares (NASDAQ: NVDA). It trades around the clock and can differ from the official NVIDIA share price. It started trading in June 2026. Sections that need more history than exists show "Not enough history yet". The ANTB tab shows a token on Binance that tracks Anthropic shares (NASDAQ: ANT), listed November 2026, so most of its sections fill in over the following months. Link straight to a tab with `#btc`, `#nvda` or `#antb` at the end of the address.

## What the page shows

- The current Bitcoin price, updated every 30 seconds.
- The change, highest price and lowest price over the last 24 hours.
- The change over 7 days, 30 days and 1 year.
- The highest and lowest price in the last year.
- A chart of the daily closing price: 1 month, 3 months, 1 year, 2 years, 5 years, or all history since August 2017. Views longer than 1 year use a log scale.
- Price levels to watch, drawn on the chart and listed in a table:
  - Monthly pivot points (classic formula, from last calendar month's high, low and close): P = (H + L + C) / 3, R1 = 2P − L, S1 = 2P − H, R2 = P + (H − L), S2 = P − (H − L).
  - The nearest turning point above and below today's price. A turning point is a daily high (or low) that was the highest (or lowest) price for 30 days before and after it.
- What past price moves would mean from today: every past 7-, 30- and 90-day price change, applied to today's price. Shows the range that held 8 in 10 past results, the middle result, and how often the price rose. A row only shows once history holds at least 20 separate periods of that length.

None of these are predictions.

## Where the numbers come from

Every number comes from Binance public market data for BTC/USDT, NVDAB/USDT and ANTB/USDT:

- Current price and 24-hour numbers: `https://data-api.binance.vision/api/v3/ticker/24hr`
- Daily prices: `https://data-api.binance.vision/api/v3/klines` (one price per day, days run midnight to midnight UTC; history starts 17 August 2017)

USDT is a digital token designed to stay worth about one US dollar, so these prices are close to, but not exactly, US dollar prices. The page uses no accounts, passwords or keys.

The page is for general information only. It is not financial advice.

## Run locally

Requires Python 3 or any static web server.

```bash
python -m http.server 8000
```

Open `localhost:8000` in your browser.

## Files

- `index.html` — the page
- `styles.css` — the look of the page
- `dashboard.js` — gets the prices and draws the chart

## Ownership

© 2026 QSEW Foundation. All rights reserved. See `LICENSE`.
