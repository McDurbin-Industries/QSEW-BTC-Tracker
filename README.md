# QSEW BTC Tracker

A simple web page that shows the current Bitcoin price, a few basic price numbers, and a chart of daily closing prices.

## What the page shows

- The current Bitcoin price, updated every 30 seconds.
- The change, highest price and lowest price over the last 24 hours.
- The change over 7 days, 30 days and 1 year.
- The highest and lowest price in the last year.
- A chart of the daily closing price for the last 1 month, 3 months or 1 year.

## Where the numbers come from

Every number comes from Binance public market data for BTC/USDT:

- Current price and 24-hour numbers: `https://data-api.binance.vision/api/v3/ticker/24hr`
- Daily prices: `https://data-api.binance.vision/api/v3/klines` (one price per day, days run midnight to midnight UTC)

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
