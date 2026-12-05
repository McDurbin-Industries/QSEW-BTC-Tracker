# QSEW BTC Tracker

A standalone, QSEW-branded Bitcoin tracker from QSEW Foundation. This repository is intentionally independent of the QSEW wallet application and its existing site structure.

## Run locally

Requires Python 3 or any static web server.

```bash
python -m http.server 8000
```

Open `localhost:8000` in your browser.

## Deploy

This is a static site. To deploy it with Vercel, import **this repository** (`McDurbin-Industries/QSEW-BTC-Tracker`) as a new project and leave the project root at the repository root. Do not point the deployment at the QSEW wallet monorepo.

The repository can also be deployed with GitHub Pages or another static host.

## What's included

- Live BTC/USDT spot price, 24-hour percentage change, 24-hour high/low, refreshed every 30 seconds.
- Supplied historical market snapshot: price, STH cost basis, market phase and score, phase duration, price-extreme bands and supply in loss.
- Unified timeline chart of the BTC price observations present in the source material, with timeframe controls.
- Coins-in-loss deep dive, stress/deep/extreme zones, next cost-basis rungs, cost-basis ladder and associated chart.
- Signal laboratory controls and supplied historical forward-return comparisons.
- All five on-chain signals: Coins in loss, Profit taking, Capitulation, Peak regret and Seller exhaustion.
- Signal threshold/rank/firing history details, latest episode table and recent signal events.

## Data integrity — read before relying on it

**Live data:** The live headline price uses Binance's public BTC/USDT spot ticker endpoint. It is a quote in USDT, not a USD index or an on-chain metric.

**Historical snapshot:** On-chain readings, historical signal ranks, signal episodes, cost basis ladder, market-phase labels and historical close observations are taken from the material provided for this dashboard and are labeled as a 4 December 2026 reference snapshot. They are not live.

The pasted material did not include a full daily historical dataset or complete formula definitions. The page therefore plots only the close observations present in the supplied material; it does not fabricate missing dates or compute new historical rankings/forward returns. The signal lab records the selected controls but does not recalculate statistical results until complete source data and formulas are added.

No private API keys or trading credentials are used in browser code. The project is informational and educational, not investment advice.

## Project structure

- `index.html` — dashboard page
- `styles.css` — responsive QSEW styling
- `dashboard.js` — price feed, chart setup, signal reference data and UI controls
- `data/reference-snapshot.json` — machine-readable reference metadata

## Future integration

The tracker remains standalone for now. Its static front end and future data adapters can later be packaged as an independent QSEW product module and integrated into the wider QSEW experience without importing the wallet site's layout or routing structure.
