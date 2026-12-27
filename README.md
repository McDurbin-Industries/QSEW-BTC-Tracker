# QSEW Tracker

A simple web page with nine tabs that all use the same layout: **BTC** (Bitcoin), **NVDAB** (NVIDIA token), **ANTB** (Anthropic token), **WTI** and **BRENT** (crude oil), **GAS** (US gasoline), **GOLD** (PAXG, a gold-backed token on Binance, used as the gold price), **FX** (world currencies, chosen from a list) and **CRYPTO** (ETH, BNB, XRP, SOL, chosen from a list).

Every tab shows: the latest price, change since the previous close, previous close, change over 7 days, 30 days and 1 year, highest and lowest in the last year, the chart, price levels, and past price moves. Currencies are shown as the value of 1 unit in US dollars, so a rising line means the currency got stronger, the same as every other tab.

The NVIDIA tab shows NVDAB, a token on Binance that tracks NVIDIA shares (NASDAQ: NVDA). It trades around the clock and can differ from the official NVIDIA share price. It started trading in June 2026. Sections that need more history than exists show "Not enough history yet". The ANTB tab shows a token on Binance that tracks Anthropic shares (NASDAQ: ANT), listed November 2026, so most of its sections fill in over the following months. Link straight to a tab with `#btc`, `#nvda`, `#antb`, `#wti`, `#brent`, `#gas`, `#gold`, `#fx` or `#crypto` at the end of the address, or to one choice with `#fx-JPY` or `#crypto-SOL`.

## What the page shows

- The current Bitcoin price, updated every 30 seconds.
- The change since the previous close.
- The change over 7 days, 30 days and 1 year.
- The highest and lowest price in the last year.
- A chart of the daily closing price: 1 month, 3 months, 1 year, 2 years, 5 years, or all history since August 2017. Views longer than 1 year use a log scale.
- Price levels to watch, drawn on the chart and listed in a table:
  - Monthly pivot points (classic formula, from last calendar month's high, low and close): P = (H + L + C) / 3, R1 = 2P − L, S1 = 2P − H, R2 = P + (H − L), S2 = P − (H − L).
  - The nearest turning point above and below today's price. A turning point is a daily high (or low) that was the highest (or lowest) price for 30 days before and after it.
- What past price moves would mean from today: every past 7-, 30- and 90-day price change, applied to today's price. Shows the range that held 8 in 10 past results, the middle result, and how often the price rose. A row only shows once history holds at least 20 separate periods of that length.

None of these are predictions.

## Where the numbers come from

The BTC, NVDAB, ANTB, GOLD and CRYPTO tabs use Binance public market data (oil, gas and FX sources are listed in their own sections below):

- Current price: `https://data-api.binance.vision/api/v3/ticker/price`
- Daily prices: `https://data-api.binance.vision/api/v3/klines` (one price per day, days run midnight to midnight UTC; history starts 17 August 2017)

USDT is a digital token designed to stay worth about one US dollar, so these prices are close to, but not exactly, US dollar prices. The price feeds need no accounts, passwords or keys.

The page is for general information only. It is not financial advice.

## Page order and seasonal theme

Every tab shows, in this order: the current price, then the price history chart, then everything else (a collapsed "About this tracker" note, the summary cards, price levels and past price moves). Explanations are collapsed behind "Read more".

`festive.js` holds the Christmas extras only: falling snow (with an on/off button that is remembered on the device, and off by default for people who ask their device for less motion), a string of lights, and a countdown. To remove the theme after the holidays, delete `festive.js`, its script tag in `index.html`, and its name in the workflow's copy step; no prices are affected.

Any currency with no official rate, or none in the last 10 days, is removed from the FX list automatically.

## Sections

The site has five pages in one long scroll, in this order: **Liquidity** (the landing page), **Asset tracker** (the tracker tabs), **Arcade**, **Projects** and **Roots Rhinos**. There are no top-level tabs. Pages fade in and out, and between them a rhino walks toward you down a road; see "The rhino road" below. Tracker links such as `#btc` or `#fx-JPY` open the Asset tracker; `#arcade`, `#projects` and `#rhinos` open those pages; `#liquidity` or no link opens Liquidity. The old `#roots` link still works and opens Roots Rhinos. The address changes as you scroll from page to page, so a copied link opens the page you were on. For keyboards and screen readers there are five jump links at the very top of the page; they appear when focused.

## Projects

The **Projects** section (`#projects`) lists bigger games that have their own page. Today that is **Munchies** (prototype), opened at `munchies/`.

**Munchies** is a side-scrolling run-and-gun game set in the kitchen of a fast-food restaurant, the owner's own public version of a game the Munchies team asked him to make. The player is **Fries Guy**, the cook who runs the fryer; the boss is **Potato Chef**.

**What comes from the team's page.** The team's page (fries-project.vercel.app, as recorded by the owner on 2026-12-23) is the source of truth for how the game looks. Copied from that recording square by square, and kept as pixel maps: Fries Guy and Potato Chef (`munchies/src/chars.ts`), and the pick-up window, the four paper bags, the fry basket and the potato (`munchies/src/teamart.ts`). Both files say at the top how the copying was done. The brick walls, the stone floor and the conveyor belt are drawn in code, in the colours and sizes measured on that page. Everything else (the pests, the bottles, the oil drum, the fridges, the fryer, the icons) is drawn in code to sit beside them: fine pixels, strong colours, a black line round each thing. The picture of Fries Guy ducking is ours, built from the team's pixels, because the page has no such pose. The lettering is the Press Start 2P font (SIL Open Font License 1.1, bundled from `@fontsource/press-start-2p`). The logo is the owner's, used exactly as supplied. **The team's page does not say how the game plays** (its "whitepaper" still holds placeholder text), so the way it plays is ours: first choices made while building, for the owner to finalise.

**The tone.** A real restaurant kitchen at life size (until 2026-12-23 the game was a toy-sized world on a counter top). Parental guidance is suggested, not required; the menu says so and nothing is locked. Potato Chef shouts like the angriest chef on television, with the swearing bleeped ("[BLEEP]"); the pests are roaches, flies and rats; Fries Guy smokes, as the team drew him. His lines are original, written for this game: no real person's name, face or catchphrases are used.

**A shift.** Run through the kitchen grabbing potatoes (15 of them), squirt ketchup at roaches, flies and rats, dodge the hot grease dripping from the pipes, and don't fall into the grease trap or the open cellar hatches. Movement has momentum (speeding up, slowing down and skidding when turning round). Jump is charged: hold it to build power, let go to jump. Oil drums can be ridden: they roll faster than running and are slow to turn; Jump flips the drum and Down hops off. Ducking and holding Down slides the view ahead. The shift ends at the deep fryer.

**Hearts.** The owner's rule: **15 hearts in total for a whole shift** ("3 hearts is one life" times five, as one pool). All 15 are on screen, in five groups of three. Every hit or fall costs one; nothing gives hearts back and no gear adds any. The fifteenth ends the shift.

**Frying, Potato Chef and the pick-up window.** At the fryer a needle swings across a heat bar and the player pulls the basket three times, aiming for the golden zone. At low levels the golden zone is thin and the needle fast, so fries burn easily. Potato Chef scores the order out of 100 (how well it was fried counts most, then how many potatoes were brought, then how many of the 15 hearts are left), shouts about it, and gives a little XP. An order scoring 40 or more earns a paper bag: Common, Rare, Epic or Legendary. As on the team's page ("You find out which one you got when it is handed to you"), its kind stays secret until the player goes to the pick-up window and grabs it. The bag is saved the moment it is earned, so leaving before the window never loses it. From level 5 an order scoring 60 or more also earns Munchies, the in-game money, and each bag has Munchies inside. Progress is saved on the device only; there is no login in this version. Music, other rooms and a boss fight come later.

**Gear and the shop.** All of these rules and prices are in one file, `munchies/src/gear.ts`; they are first choices made while building and are meant to be finalised by the owner later.

- **Hot sauce:** free, and the only free item. Potato Chef hands it over at level 3. Squirts become jets that hit twice as hard and go through up to 3 pests (and through drops of grease).
- **Tongs:** never sold. From level 4 they are hidden in the kitchen, hung on the walk-in fridge behind the player's starting spot, and they glint now and then. A player who runs straight off to the right misses them; they stay there until found. Once found they are kept for good: potatoes near Fries Guy jump to him.
- **Bags:** from level 5 a bag holds Munchies: Common 2, Rare 5, Epic 10, Legendary 25.
- **Shop (Munchies):** oven mitts, 30 (hot grease dripping from above can't burn him); energy drink, 60 (a press of Jump in mid-air jumps once more); blowtorch, 100 (while shooting, a short stream of flame burns what is right in front of him). Bought gear is always on.
- **No aprons.** The aprons that could be earned and worn until 2026-12-23 were removed at the owner's request. Fries Guy wears the white apron the team drew. A save from before then still loads: the Munchies that were paid for aprons are given back once, and the old gear carries over under its new name (fridge magnet to tongs, tin-foil armour to oven mitts, rubber-band hook to energy drink, matchstick flamethrower to blowtorch).
- **Tester's save:** the hot sauce, the tongs and the shop only show up after many shifts (at least 4, 8 and 14, because one shift gives 30 XP at most), so there is a shortcut for trying them. Add `?tester` to the end of the game's address (`.../munchies/?tester`) and the game uses a second, separate save that starts at level 6 with 200 Munchies; the menu then shows the words TEST SAVE. The normal save is never touched. `?tester=new` starts the tester's save over. Nothing is sent anywhere: both saves live only in the browser of the device that is playing.

**Sound.** Every action has a sound effect, and so does every pest: 82 effects, many with several versions so repeats do not sound the same. There is no music yet. There are no sound files: each effect is worked out in code when the game opens, so nothing extra is downloaded and nothing is licensed from anyone. `munchies/src/sound/synth.ts` is the toolkit, `player.ts`, `pests.ts` and `screens.ts` are the effects (each has a `vol` number to make it louder or quieter), and `engine.ts` plays them. Pests are heard from the left or right and get louder as they come closer. Potato Chef's voice is made-up grunts that follow his line: louder for words in capitals, with a bleep where the line says [BLEEP]. Phones allow no sound before the first touch. The speaker button at the top turns all sound off or on, and the device remembers the choice. Pausing or leaving the page silences the game.

**The 3D kitchen.** During a shift the room is drawn in 3D (floor, brick wall, conveyor belt, lamps, pits, furniture, fryer, the body of the oil drum), with real lights and shadows, and the characters, pests and potatoes stay flat, as the team drew them. It is only a way of drawing. The rules run in 2D exactly as before: every solid thing has its 3D front on the line the characters walk along, at the size of its 2D shape. All of it is built in code, with no downloaded models. A **3D** button, shown during the shift, has three settings, remembered on the device: **Auto** (3D, but back to the flat kitchen if the device draws fewer than 50 pictures a second, or if it is set to show less movement), **On** and **Off** (the flat kitchen). A device with no WebGL always gets the flat kitchen, and no button. The menu, shop, frying, Potato Chef and pick-up screens are flat.

**Made for phones.** The game page never scrolls or zooms. The picture is drawn at the screen's real resolution and always shows 360 game pixels from top to bottom; how much it shows from left to right depends on the screen's shape (540 upright, up to 1080 sideways; a Galaxy Z Flip 6 in full screen shows 880, at exactly 3 real pixels per game pixel). Upright, the picture sits at the top with the thumb controls below it. Sideways, the picture fills the screen, the controls float over its bottom corners during a shift, and the back, sound, full screen and pause buttons shrink into the top right corner. On a half-folded phone (Flex mode) the picture takes the top half and the controls the bottom half. The left thumb control is one touch area with a d-pad on it: 8 directions, and the thumb can slide between them without lifting. The right one has SHOOT and JUMP with touch circles that overlap, so a thumb laid across both presses both. The full screen button also turns the game sideways (except on a half-folded phone). The phone gives a short buzz when Fries Guy is hit and when a jump is fully charged. The game pauses by itself when the page is hidden or the phone is turned. `munchies/public/manifest.webmanifest` lets a phone add the game to its home screen, where it opens full screen and sideways. None of this has been checked on a real phone by the tests here; they run in a test browser set to the Z Flip 6's screen sizes.

Munchies is built with Phaser 4.3.0 (a free 2D game toolkit, MIT licence), TypeScript and Vite, in the `munchies/` folder. The publish job builds it from the locked package list (`munchies/package-lock.json`) and puts it at `munchies/` on the site. To build it yourself: `cd munchies && npm ci && npm run build` (needs Node.js 22), then open `munchies/dist/index.html` through a web server.

## Roots Rhinos

The **Roots Rhinos** section (`#rhinos`) holds the NFT collection's own things. Today that is the **mint countdown**: a timer counts down to the start of the Roots Rhinos NFT mint, March 19, 2027 at 8:00 AM New York time (12:00 UTC; `MINT_TARGET_MS` in `dashboard.js`), as given by the owner, with a "Where to mint" box (shinigamilabs.com) and a link to @rootsrhinos on X. It used to sit at the top of the Arcade.

Below the countdown is **About the founder**: a map of Michigan with the cities where the founder did electrical work. See "About the founder map" below.

Below that is the **Project associations and holdings** panel (called "About the builder" until 2026-12-25). In it, a **Suits** slideshow shows the builder's NFTs that wear a suit-style neckpiece (bow tie or necktie). See "Suits slideshow and private picker" below. This panel had its own Root.S tab until 2026-12-23.

## Projections (Liquidity)

The Liquidity section has tabs for **BTC**, **SOL** and **ETH** projections. These are not model forecasts: for each number of days ahead (every 3 days up to 90), the page takes every past stretch of that length in the coin's own Binance history and applies the 10th, 50th and 90th percentile of those price changes to the live price. The chart shows the last 90 days, the typical (median) path and the band holding 8 in 10 past results; a table gives 7, 30 and 90 days. Not a prediction and not financial advice.

## Arcade

The third section, **Arcade** (`#arcade`), has the Bitcoin versus gold panel and ten games, picked from a **Games** dropdown below the Bitcoin versus gold panel. Five of them (Seed Phrase, Crack the Wallet, Break the Bank, Cross the Chain, Rhino Stampede) are only downloaded the first time they are chosen (see `gamepick.js`). The games:

- **Bitcoin versus gold**: satire, clearly labelled. With real arithmetic, it shows how far Bitcoin's total value is from the total value of all gold above ground. Bitcoin value = live Binance price × an estimate of coins in existence (19,687,500 at the April 2024 halving plus about 450 a day). Gold value = PAXG price on Binance (a token backed by one troy ounce of gold) × 224,200 tonnes (World Gold Council estimate, end of Q3 2026; `GOLD_TONNES` in `dashboard.js`, updated by hand) × 32,150.7466 ounces per tonne.
- **Stack Sats**: a small catching game in `arcade.js`. Three rhinos slide back and forth across the top and drop things from wherever they are: the one in the purple jacket drops Rhino Buck coins, drawn in code as a purple-to-green coin marked "RB" (catch them; Rhino Bucks are made-up game coins, not money), the one in the pinstripe suit drops gold bars and the one in the leather jacket drops oil barrels (both cost a life). Their pictures are Roots Rhinos artwork in `img/`.
- **Catch the Scammer**: a tapping game in `scammer.js`. Tap the scammers (Preserved Wooly, the skeleton rhino) and leave the honest ones (Sumatran, the brown rhino) alone. Their pictures are Roots Rhinos artwork in `img/`.
- **Exit Liquidity**: an accelerated Bitcoin projection game played with fake Rhino Bucks, in `inout.js`. The "Rhino Buck price" starts at Bitcoin's live Binance price (BTC/USDT). Each beat is one week ahead and each month is 4 beats; each week's move is a real weekly move from Bitcoin's past, replayed in order from a random point since 2017 (Binance weekly candles). The game is labelled as a replay of the past, not a forecast, and names the dates it replayed at the end. If Binance cannot be reached it falls back to a made-up coin-flip price. Players Bet UP or Bet DOWN; Rhino Bucks only change when a bet is settled, and "Unrealized" shows the paper gain or loss. Two switches are set before a bet and locked while it is on: 2x (doubles each settlement) and Settle each month (ON settles at the end of every month; off settles once, at Out). The chart shows "your price" and the wipe-out price. The full rules are at the top of the file.
- **Rugscanner Pro**: Minesweeper with one addition, in `rugscan.js`. The board (up to 11 tiles per row and 11 rows, scaled to the device) hides Ruggers (the mines) and Scanners; a Rugger and a Scanner never share a tile. Pressing Play first asks how many: 3 to 10 Ruggers and 1 to 5 Scanners (the choice is remembered on the device). Fewer of either scores less, so the top score still needs 10 and 5. Uncovering a Scanner safely reveals one hidden Rugger. Three Ruggers uncovered by the player loses. Uncovering every plain tile wins. Score, on a win only: +10 per Rugger never hit, −10 per Rugger hit, −5 per Scanner used, doubled once per unused Scanner, then multiplied by a time bonus that starts at ×600 and drops by 1 each second (minimum ×1). The highest possible score is 1,920,000. Its high scores are in their own panel below the game. The two characters are Roots Rhinos artwork in `img/`.
- **Rhino Run**: an endless runner in `runner.js`. The rhino is the owner's "Proof" rhino artwork (`img/runner-rhino.webp`, same shape, shown in a light colour so it is visible on the dark background); walls, trees and water are drawn in code. The rhino runs by itself. Tap just before a wall to bash through it (+10). The first wall hit without bashing breaks the horn (`img/runner-rhino-broken.webp`); the second ends the game. Trees are scenery that the rhino runs behind: no points, no harm. A bash lasts a moment and is followed by a short rest, so tapping non-stop does not work. In water the rhino slowly sinks and each tap lifts it: keep tapping to stay afloat until it is across (+10). Its high scores are in their own panel below the game, and it has a Pause button.

- **Seed Phrase**: a memory game in `seed.js`. A rhino calls out a growing list of words from the standard 2,048-word recovery-word list (BIP-39 English, from the MIT-licensed `@scure/bip39` package, checked by SHA-256); the player taps them back in order from 6 choices. No limit; one wrong tap ends the game; 12, 20 and 24 words are celebrated. Buttons only, with a warning never to enter real recovery words anywhere.
- **Crack the Wallet**: a code-breaking game in `crack.js`. A rhino locks a wallet with a secret 4-digit code; 10 guesses per code with right-place and wrong-place clues; (11 − guesses) × 10 points per code; the game ends on the first code not cracked. No clock, so no Pause button.
- **Break the Bank**: a brick-breaking game in `bank.js`. The rhino moves along the bottom; the bouncing coin ricochets off any part of the rhino (its real outline, read from the picture) up into a wall of bank bricks (+10 each); 3 lives.
- **Cross the Chain**: a lane-crossing game in `cross.js`. The rhino dodges speeding transactions (the mempool), each labelled with a coin (BTC TX, ETH TX, SOL TX, XRP TX, ADA TX, DOGE TX, LTC TX) in its own colour, then rides moving blocks (the chain) to the top. +10 per new row, +50 per crossing; 3 lives.
- **Rhino Stampede**: a stopping game in `stampede.js`. On a 250 m runway, hold to slow the charging Proof rhino and stop the middle of the rhino (marked by a gold arrow) in the mud from 220 m to 240 m (a red arrow at its start and its end); the cliff is at 250 m with boulders forming its edge; overshoot and the rhino smashes through them and goes over. Hills, grass, rocks (behind the rhino) and trees (in front of it, never over the mud), speed lines, dust and a faster gallop give a feeling of speed; 3 lives.

Every game except Exit Liquidity and Crack the Wallet (which has no clock) has a Pause button beside the Play button, above the game. While paused nothing moves, taps do nothing, and in Catch the Scammer and Rugscanner Pro the board is covered so a pause gives no extra time to look. Rugscanner Pro's clock stops while paused.

The games read no prices. Each has a top-10 high score table with three-letter names, shared between all players (see "Shared high scores" below). Apart from the rhinos in Stack Sats, Catch the Scammer and Rugscanner Pro, all artwork is drawn in code.

## Follow the money graph (Liquidity)

Two views over 30 days, 90 days or 1 year:

- **Money flow**: a flow map drawn as SVG in `dashboard.js` (`renderFlowMap`). Each circle is an asset (US dollars as USDT, plus every Binance tracker with enough history). Each arrow is one pair of assets, with every day in the period added into a single total; a thicker arrow is a bigger total. Tapping a circle shows only its arrows; circles can be dragged; the same arrows are also listed in a table.
  - Dollar arrows: net taker flow in USDT per day is `2 × taker buy quote volume − quote volume` (kline fields 10 and 7), summed over the period. More taker buying points the arrow from dollars into the coin.
  - Coin-to-coin arrows: the same sum on Binance's coin-priced markets (the `CROSS` list, for example `ETHBTC`), turned into dollars with the pricing coin's dollar close on the same day. A market Binance does not answer for is left out.
  - Asset classes: `FLOW_GROUPS` adds extra Binance-traded tokens into an existing circle. GOLD is PAXG plus XAUT (`XAUTUSDT`, and `XAUTBTC` for the coin-to-coin arrow). A member without history covering the period is left out of the sum and named when the circle is tapped. Oil and currencies have no taker data, so they have no circle.
  - Oro GOLD (Solana, token `GoLDppdjB1vDTPSGxyMJFqdnj134yH6Prg9eqsGDiw6A`) does not trade on Binance. `scripts/fetch_gold_flow.py` reads its last 24 hours of net buying from GeckoTerminal's free API (the biggest pools holding the token; `net_buy_volume_usd.h24`, sign flipped when GOLD is the pool's second token), split into trades against USDC, against SOL, and against anything else. GeckoTerminal keeps no longer history, so the workflow's `record` job saves one figure a day (scheduled run only) to `gold_flow_history.json` on the `flow-data` branch. The build publishes `data/gold_flow.json` (latest 24 hours plus the saved days). The map adds Oro's USDC figure to the GOLD dollar arrow and its SOL figure to the GOLD–SOL arrow for whatever days of the period are saved so far (all gold-backed tokens always share the GOLD circle), and a line under the map says how many days that is. A day the job misses is never filled in. Each saved figure is the 24 hours ending at the run (about 21:17 UTC), so it is offset by a few hours from Binance's UTC days.
  - OUTSIDE circle ("OUT"): money leaning into assets the site has no circle for, kept as a running daily tally. `scripts/fetch_outside.py` picks the 10 busiest Binance USDT markets after leaving out followed coins and their wrapped copies (`FOLLOWED`), dollar-like coins (`STABLE`), and anything whose price moved less than 0.5% that day, then adds those coins' net taker flow for each finished UTC day. The workflow's `record` job saves the newest finished day once a day to `outside_history.json` on the `flow-data` branch, with that day's list (`"own": true`). Days before the first save are filled once with the first day's list, and a day the job missed is filled later with the list of the day it is filled (both `"own": false`). The build publishes `data/outside.json`; the page adds up the days in the period for the dollars-to-OUTSIDE arrow and says how many of them use their own list. The ranking uses Binance's rolling 24 hours at the time of the run, not the finished day itself. Oro GOLD trades against tokens other than USDC and SOL are drawn as a GOLD-to-OUTSIDE arrow once Oro is counted.
  - Live view: the "Live" button shows the last 24 hours. The page reads 24 hourly candles for every market on the map (trackers, the extra gold token, the coin-to-coin markets, and today's OUTSIDE list) and refreshes about once a minute while the view is open and the page is visible. Coin-to-coin hours are turned into dollars with the pricing coin's close in the same hour. Oro GOLD's part is its latest published 24-hour figure, which only changes when the site is published. The Price change view has no live button because oil and currencies are daily.
  - It is one exchange's spot market, not the whole market, and it measures eagerness to buy or sell. It does not follow wallets or prove that specific money moved from one asset to another.
- **Price change**: a bar chart. For every tracker, the price change over the period, biggest risers and fallers first.

Trackers without history covering the whole period are left out.

## Older NVIDIA token history (optional)

Binance listed its NVIDIA token (NVDAB) in June 2026. To show earlier prices, `scripts/fetch_tokens.py` fetches one daily price for NVDAx, a different NVIDIA token, from CoinGecko's free public API (up to 1 year) and writes `data/token_history.json`. The site puts those days in front of the NVDAB history on the NVDAB tab only, says so in the tab's note, and shows the required "Data provided by CoinGecko" link in the footer. The step is optional: if CoinGecko can't be reached or the coin can't be matched exactly, the site publishes without it. These prices are never used in the money-flow graph.

## Oil tabs (WTI, BRENT)

Daily crude oil closing prices and the weekly US average regular gasoline price, from the U.S. Energy Information Administration (EIA). EIA data is public domain. `scripts/fetch_oil.py` downloads the EIA files and writes `data/oil.json`; the GitHub workflow runs it once a day and publishes it with the site. If any EIA file is missing, malformed or stale, nothing is published and the previous version stays live.

## FX tab

Official reference rates for the IMF SDR basket, G7, BRICS, G20 emerging economies and the home currencies of the financial centres the owner chose, from Frankfurter (`https://api.frankfurter.dev/v2`), which combines central-bank reference rates. History goes back as far as each currency's data does. Some currencies (for example the Iranian rial) may have no daily rate; the page says so.

### Government crypto holdings

Each currency's note includes its government's crypto holdings, but only where a government body has stated a figure itself (currently the United Kingdom and Kazakhstan). Tracker estimates are left out because they disagree with each other. Currencies with no official figure show nothing about holdings. The text lives in `HOLDINGS` in `dashboard.js` and is updated by hand, with the date checked.

## CRYPTO tab

The four largest cryptocurrencies by market value after Bitcoin, not counting stablecoins: ETH, BNB, XRP and SOL. Live from Binance.

## Publishing

`.github/workflows/pages.yml` publishes the site to GitHub Pages on every change to `main` and once a day. It also builds the Munchies game (see Projects). It stamps each build's id onto the script and style links (`?v=`), so browsers never mix an old script with a new page. In the repository settings, **Pages > Build and deployment > Source** must be set to **GitHub Actions**.

## Run locally

Requires Python 3 or any static web server.

```bash
python scripts/fetch_oil.py data   # optional: oil data for the WTI/BRENT tabs
python -m http.server 8000
```

Open `localhost:8000` in your browser.

## Files

- `index.html` — the page
- `styles.css` — the look of the page
- `dashboard.js` — gets the prices and draws the charts
- `festive.js` — seasonal snow, lights and countdown (safe to delete)
- `arcade.js` — the Stack Sats mini-game
- `scammer.js` — the Catch the Scammer mini-game (tap the Preserved Wooly scammers that pop up; leave the Sumatrans alone)
- `img/stack-rb.webp`, `img/stack-gold.webp`, `img/stack-oil.webp` — the three Stack Sats rhinos (small copies of the Roots Rhinos artwork)
- `img/preserved-wooly.webp`, `img/sumatran.webp` — the two Catch the Scammer characters (small copies of the Roots Rhinos artwork)
- `inout.js` — the Exit Liquidity mini-game: a game played with fake points called Rhino Bucks (RB): a made-up price rises or dips on a fair coin flip each beat, and the player chooses when to bet up, bet down, be out, or exit. The rules are at the top of the file and behind "Read more" on the page
- `runner.js` — the Rhino Run mini-game. The rules are at the top of the file and behind "Read more" on the page
- `db/2026-12-07_add_runner.sql` — the database change that lets the shared high score table accept Rhino Run. Applied to the Supabase project on 2026-12-07 and kept as a record; the publish job does not run it
- `seed.js`, `crack.js`, `bank.js`, `cross.js`, `stampede.js` — the five newer mini-games. Each has its rules at the top of the file and behind "Read more" on the page
- `img/seed-caller.webp`, `img/crack-card.webp`, `img/bank-rhino.webp`, `img/cross-rhino.webp` — the rhinos in those games (small copies of the Roots Rhinos artwork; the code-board behind the Crack the Wallet rhino is drawn for the game)
- `db/2026-12-08_add_five_games.sql` — the database change that lets the shared high score table accept the five newer games. Applied on 2026-12-08 and kept as a record; the publish job does not run it
- `rugscan.js` — the Rugscanner Pro mini-game. The rules and the score are at the top of the file and behind "Read more" on the page
- `img/scanner.webp`, `img/rugger.webp` — the two Rugscanner Pro characters (small copies of the Roots Rhinos artwork)
- `scores.js` — the high score tables, one top 10 per game. Each device keeps its own scores in browser storage; a shared top 10 for all players lives in a Supabase database (see "Shared high scores" below)
- `gamepick.js` — the Games dropdown: shows one game at a time and downloads the newer games on first use
- `db/2026-12-07_add_rugscan.sql` — the database change that lets the shared high score table accept Rugscanner Pro. It was applied to the Supabase project on 2026-12-07 and is kept as a record; the publish job does not run it
- `db/2026-12-07_clear_exit_liquidity_scores.sql` — the one-time clearing of the Exit Liquidity top 10, with a record of the scores removed
- `scripts/fetch_oil.py` — downloads EIA oil and gas prices (needs Python 3 and `xlrd`, see `scripts/requirements.txt`)
- `scripts/fetch_tokens.py` — optional: fetches older NVIDIA token prices from CoinGecko (see "Older NVIDIA token history")
- `suits.js` — the Suits slideshow in the Roots Rhinos section
- `trail.js` — the one-long-scroll layout and the walking rhino between pages (see "The rhino road")
- `img/trail/` — the rhino picture and the 32 road pictures
- `founder-map.js` — the About the founder map: the pins, the flight down into a city, the buttons and the cards
- `founder-map-places.js` — the cities and buildings on that map: what each card says, and the simple shapes each 3D model is made of. This is the file to edit to add or change a building
- `founder-map-gl.js` — the small 3D drawing engine for that map (WebGL, written for this site; no outside library)
- `founder-map-data.js` — the outline of Michigan, made by `scripts/build_michigan_outline.mjs`. Do not edit by hand
- `scripts/build_michigan_outline.mjs` — makes `founder-map-data.js` from U.S. Census Bureau state boundaries. Not run by the publish job; only needed if the outline should ever be rebuilt
- `suits-admin.html`, `suits-admin.js`, `suits-admin.css` — the private suits picker page (not linked from the site)
- `scripts/fetch_suits.py` — run by the publish job: copies the picked suit pictures onto the site, shrunk for phones, and writes the slideshow's list (needs `pillow`, see `scripts/requirements.txt`)
- `supabase/functions/suits-list/` — the small server program that lists the NFTs in the owner's wallets for the picker. It runs on Supabase, not in the publish job
- `db/2026-12-19_add_suits_picker.sql` — the database change for the picker. Applied on 2026-12-19 and kept as a record; the publish job does not run it
- `munchies/` — the Munchies game (Phaser, TypeScript, Vite). `munchies/src/` holds the code: `main.ts` (starts the game and fits the picture to the screen), `view.ts` (the rules for that fitting, shared by every screen), `scenes/Menu.ts`, `scenes/Shop.ts` (the shop screen), `scenes/Level.ts` (a shift in the kitchen: the rules, and the flat drawing of the room), `scenes/plan.ts` (where the floor, pits and furniture are; read by the physics and by both ways of drawing), `scenes/Kitchen3D.ts` (the 3D drawing of the room), `depth.ts` (the 3D setting), with `scenes/Hud.ts` (the 15 hearts and the potato count on top of it), `scenes/Cook.ts` (frying), `scenes/Verdict.ts` (Potato Chef, the score, and what is saved), `scenes/Pickup.ts` (the pick-up window, where the bag is grabbed), `chars.ts` (the pixel maps of Fries Guy and Potato Chef) and `teamart.ts` (the pixel maps of the pick-up window, the four bags, the fry basket and the potato), all copied from the recording of the team's page, `art.ts` (turns those maps into pictures, and draws everything else in code), `ui.ts` (letters and buttons), `save.ts` (progress on the device, levels, bags, gear, and the hand-over from older saves), `gear.ts` (the 15 hearts, what can be owned, the prices and the buying rules; no drawing), `input.ts` (keyboard and thumb controls), `sound/` (the sound effects and the player for them), `shell.ts` (pause, full screen, buzz), `style.css` (the page layouts: upright, sideways, half-folded, computer). `munchies/public/` holds the home-screen manifest and its two icons (the owner's logo, not redrawn), and `THIRD-PARTY-NOTICES.txt` (the licence texts of Phaser and of the Press Start 2P font, which must be published with the game)
- `img/munchies-logo.png`, `munchies/public/munchies-logo.png` — the Munchies logo, exactly as supplied by the owner
- `.github/workflows/pages.yml` — publishes the site with fresh oil data

## Ownership

© 2026 QSEW Foundation. All rights reserved. See `LICENSE`.

## Shared high scores

The top 10 scores per game from all players are kept in a Supabase database (project "QSEW Asset Tracker", free plan), table `public.arcade_scores`.

- The site uses the project's address and its **publishable key**. Both are public by design and are in `scores.js`. The secret key is never used and must never be put in this repo.
- The table has Row Level Security on. Visitors can only read it. New scores go through one database function, `public.submit_score(game, name, score)`, which checks the game name, that the name is exactly three capital letters and not on a blocked list, that the score is a positive whole number up to 1,000,000 (a multiple of 10 for Stack Sats and Catch the Scammer; for Rugscanner Pro, up to 2,000,000 and a multiple of 5), and then keeps only the top 10 for that game.
- When a player saves a name, only the game, the three letters and the score are sent. On each visit, a device also offers any of its own saved scores that would make the top 10.
- If the database cannot be reached, the tables show the scores saved on the device instead.
- Limits: a score is whatever the browser sends, so a determined person can submit a fake one. Free Supabase projects are paused after about a week of low activity; the daily publish job reads the table once to count as activity, which Supabase says usually helps but does not guarantee. A paused project is resumed from the Supabase dashboard.
- Exit Liquidity lowers a player's starting Rhino Bucks by 1 for each shared top 10 spot won on the same device, and blocks play at 10 spots. The site has no sign-in, so this is counted per device only: another device or cleared browser storage starts fresh.

## Mint share page (for posts on X)

- `mint.html` is the page to share. Its hidden "card" lines ask X to show the live countdown inside a post.
- `mint-player.html` is the small live timer X is asked to show. `mint.js` and `mint.css` run both pages. `img/mint-card.png` is the picture X shows where it will not show the live timer.
- The mint time lives in two places, `mint.js` and `dashboard.js`. Change both together.
- X says its "player" card is meant for audio and video, so X may decline to show a live timer. If it does, change `player` to `summary_large_image` in `mint.html` and delete the three `twitter:player` lines; the post then shows the picture, and a tap opens the live page.

## Suits slideshow and private picker

The owner chooses which NFTs count as "suits" himself, because a trait name like "Suit" does not say whether a picture shows a tie.

**The picker** is `suits-admin.html` on the published site. It is not linked anywhere and asks search engines not to list it.

- **Log in** with a code only: no username or email. The code is 12 to 64 letters and numbers. It is never stored; the database keeps only a bcrypt hash of it.
- **First time:** tap "First time? Set your code", enter the one-time setup key, and choose the code. The setup key stops working once used.
- **After 5 wrong tries** (code or setup key), the picker locks for 15 minutes. A login lasts 12 hours at most, and only in that browser tab.
- **Picking:** every NFT in the owner's wallets is shown, whatever its traits say. Tap each one that counts as a suit, then press **Save**. Items with no picture can't be picked, because the slideshow needs one.
- **Lost code:** someone with access to the Supabase project can make a new setup key: put a new bcrypt hash in `public.suits_admin.setup_hash` and clear `code_hash`.

**Where the NFTs come from.** The server program `suits-list` (Supabase Edge Function) reads the wallets listed in two Supabase secrets, `SUITS_SOL_WALLETS` and `SUITS_EVM_WALLETS` (comma-separated). It checks the picker session first, then reads Solana wallets from Magic Eden's free public API. Its reply never contains a wallet address. The 0x wallets are not read yet: that needs a free OpenSea data key, added later as another secret.

**The public slideshow** (Roots Rhinos section) only ever loads pictures from this site. When the site is published (daily, or when a change is merged), `scripts/fetch_suits.py` reads the picks from the database (name, collection, picture address and order only), downloads each picture, shrinks it to 600 pixels for phones and saves it in `img/suits/`. A picture that fails is left out; the rest still publish. So a new pick shows up after the next publish. To publish at once: GitHub > Actions > "Publish site" > "Run workflow".

The slideshow scrolls sideways by itself, stops while touched, and has a Pause button. People who ask their device for less motion get no automatic scrolling and can swipe instead.

**Privacy limit.** The site never shows a wallet address. But each NFT's name and picture are public, and anyone can look an NFT up on a marketplace to see which wallet holds it.

## The rhino road

The whole site is one scroll, but a page never slides on or off the screen. A page fades in where it sits, solid. At its end it holds still and fades out. While no page is up you see a Roots Rhino walking toward you and the road falling away behind him. He walks as you scroll and stands (and breathes) when you stop. Then the next page fades in.

- **Fades are timed, not tied to the scroll.** A fade takes 0.45 seconds and starts when the scroll passes a set point. So a page at rest is either fully solid or not there, and words are never left faint.
- **Pages hold still while they fade.** Each page sits in a stretch of scroll with an empty part before it and after it (`.stop` in `styles.css`). The page is sticky, so it stays put while those parts pass. If you scroll very fast, `trail.js` holds the page in place until its fade is over.
- **A long page still scrolls through its own content.** A page taller than the screen moves up as you read down it, as it always did. Only arriving and leaving are fades.
- **Only the page that is up is switched on.** `trail.js` tells `dashboard.js` which page is up; that page is shown and the others are hidden, exactly as the old tabs did. So charts, games and the 3D map do no work while they are away. A hidden page keeps its height, so the scroll does not jump.
- **The rhino** is one picture from the Roots Rhinos collection, supplied by the owner (`img/trail/rhino.webp`). It is not cut up or redrawn. It is laid on a net of 24 x 24 squares and the net is moved a little: the shoulders rise and fall in turn, the body sways, the head follows.
- **The road** is 32 small pictures (`img/trail/road-00.webp` to `road-31.webp`, about 610 KB in all) rendered with Blender's Cycles ray tracer from a made-up country road: a camera 3 m up, backing away one fence bay. Fence, hedge and grass repeat every bay, so the pictures loop. The rhino's shadow on the road comes from an invisible stand-in of his size.
- **Nothing loads until it is near.** The pictures are fetched about three screens before the first walk.
- **Less motion.** People who ask their device for less motion get a still rhino on a still road, and pages change at once with no fade.
- **Wide screens.** The scene was made for phones. On a wide screen it is a centred upright window.
- **If 3D drawing is not available,** the rhino is drawn as a plain picture that rides up and down.

Assumptions made while building it, for the owner to confirm: "not scrolling" was read as "pages must not slide on or off the screen", so the content inside a long page still moves with the scroll; the order of the pages (the old tab order); about one and a half screens of scrolling for each walk; the wording "Next stop: ..." during a walk; the site opens on the Liquidity page, so the rhino is first seen after its end.

Not measured: speed and feel on a real phone.

## About the founder map

In the Roots Rhinos section, between the mint countdown and "Project associations and holdings".

**What a visitor sees.** A flat map of Michigan from straight above, with a pin on each city where the founder did electrical work. Tapping a city flies the view down into a small 3D model of the buildings there. The founder's buildings have their windows lit; the buildings around them are dark. Tapping a building (in the model, or in the list under it) moves in on it and shows a short card. "Back to Michigan" (or the Escape key) flies back up.

**The models are simplified and not to scale.** They are made of plain boxes, enough to recognise the kind of building. In Grand Rapids and Lansing the sites are far apart in real life and are set side by side on one base. Deerpath Apartments is in East Lansing; it is part of the Lansing model because an East Lansing pin would sit on top of the Lansing pin on a phone. The prison model is generic on purpose and does not show the real layout. No street addresses are shown on the cards.

**Easy on phones and on people.**
- Nothing moves unless the visitor does something, so it uses no battery while it sits there.
- People who ask their device for less motion get instant changes instead of the flight.
- Every pin, building and control is also a normal button, so the map works with a keyboard and a screen reader.
- If a browser cannot draw 3D, a flat map is shown instead and the buildings are listed as cards. The same happens if a phone takes the 3D picture away (they do this when short of memory) and does not give it back within a few seconds.
- The 3D part only starts when the Roots Rhinos section is first opened.

**To add or change a building,** edit `founder-map-places.js`. The top of that file explains the shapes. Every fact on a card must come from a public source; add the source to the list below.

**Named by the owner.** The owner first described two of the Grand Rapids buildings as "Riverfront Apartments and the apartments across the water". On 2026-12-25 he confirmed these are River's Edge (east bank) and Grand View Place (west bank), which face each other across the Grand River just north of the Sixth Street Bridge. The same day he added Deerpath Apartments. He placed it in Haslett; public listings give its address as East Lansing, so the card says East Lansing.

**Assumptions to confirm with the owner.** "Albert Kahn remodel in Detroit" is taken to be the Albert Kahn Building in New Center (renovated 2018 to 2021), not another building designed by Albert Kahn. The grow facility is spelled "Pro Gro", as its operator and the Lansing City Pulse spell it.

**Where the card facts come from** (checked 2026-12-25):

- Michigan outline: U.S. Census Bureau cartographic boundary files, as packaged in the npm module `us-atlas` 3.0.1 (ISC licence).
- Venue Tower: Architect Magazine project page (https://www.architectmagazine.com/?p=211049) for 11 stories, 94 apartments and the site shared with a concert hall; WOOD Radio, 2017-09-08 (https://woodradio.iheart.com/content/2017-09-08-downtown-gr-apartment-building-construction-complete) for completion in 2017 and "Arena District". The card gives no seat count for the hall, because figures for it differ.
- Arena Place: Michigan Economic Development Corporation project profile (https://miplace.org/project-profiles/region-4---arena-place-development-llc-2020) for 11 stories, completed 2016, the apartments, offices, shops and parking deck in one building, and a law firm on the top four floors; Colliers announcement (https://benzinga.com/z/4744630) for Miller Johnson as anchor tenant. Sources disagree on the number of apartments (100 in most, 102 in the state profile), so the card says "about 100".
- River's Edge: FOX 17, 2017-03-28 (https://fox17online.com/2017/03/28/rivers-edge-breaks-ground-first-project-to-celebrate-the-grand-river/) for five stories, 32 apartments, a riverfront restaurant, the east bank and the March 2017 start; FOX 17, 2018-05-10 (https://fox17online.com/2018/05/10/riverfront-apartment-building-and-restaurant-opens) for completion in 2018; Zillow listing (https://www.zillow.com/apartments/grand-rapids-mi/the-homes-at-river's-edge/ChfJwL/) for the restaurant on the ground floor. Its full name is The Homes at River's Edge.
- Grand View Place: the developer, Woda Cooper Companies (https://www.wodagroup.com/community/grand-view-place/ and https://www.wodagroup.com/?p=2510) for 68 affordable apartments, four stories, LEED Silver and the rooftop deck; the FOX 17 2017 report above for the west bank; REBusinessOnline (https://rebusinessonline.com/the-woda-group-breaks-ground-on-apartment-building-in-grand-rapids-michigan/) for its place between the Sixth Street Bridge and Leonard. Sources differ on the year it opened, so the card gives none.
- Kids' Food Basket: the charity's own history page (https://kidsfoodbasket.org/our-story/) and FOX 17, 2019-10-03 (https://fox17online.com/2019/10/03/kids-food-basket-opens-new-hq-in-grand-rapids/) for 30,000 square feet, about 10 acres, greenhouse, learning barn and the 2019 opening. Reports from before it was finished said 27,000 square feet.
- Switch: Data Center Dynamics (https://www.datacenterdynamics.com/en/news/switch-begins-work-on-expanding-pyramid-campus-in-grand-rapids-michigan) for the seven-story pyramid, Steelcase, 1989, the 2017 reopening, and the 312,000 square foot second building begun in 2022; Baxtel (https://baxtel.com/data-center/switch-grr-nap01 and https://baxtel.com/data-center/switch-grr-nap02) for Gaines Township, south of Grand Rapids, and for the second building standing next to the pyramid. That building was reported as almost complete in mid-2026, so the card only says when work began.
- The Outfield: Michigan Economic Development Corporation project profile (https://www.miplace.org/project-profiles/region-7---knapps) and Ballpark Digest, 2016-04-29 (https://ballparkdigest.com/2016/04/29/outfield-ballpark-lofts-open-in-lansing) for 84 apartments, the 2016 opening and the Lansing Lugnuts. Sources call it three-story or four-story (three floors of apartments over a ground floor used by the ballpark), so the card gives no story count. The ballpark was called Cooley Law School Stadium then and is Jackson Field now.
- Marketplace Apartments: the Stadium District's own page (https://thestadiumdistrict.com/living) for 158 apartments on the river trail and Grand River; ForRent listing (https://www.forrent.com/mi/lansing/marketplace/qkt2elz) for four stories; Gillespie Group article (https://www.michiganbusinessnetwork.com/blog/residents-move-into-gillespie-groups-11m-marketplace-apartmentssupporting-lansings-revitalization) for the two phases. Sources disagree on the years, so the card gives none.
- Deerpath Apartments: Capital Gains (https://secondwavemedia.com/capitalgains/devnews/Deerpath0723.aspx) for 126 apartments, East Lansing, affordable housing, and the $5 million renovation finished in early 2013; ForRent listing (https://www.forrent.com/mi/east-lansing/deerpath/mbe694l) for two stories and built in 1979.
- Albert Kahn Building: REjournals, 2021-07-23 (https://rejournals.com/cre-entrepreneurs-complete-70-million-renovation-of-detroits-albert-kahn-building/) for the 1931 opening and 206 apartments; Urbanize Detroit (https://detroit.urbanize.city/node/13459) for 11 stories and New Center; ConnectCRE (https://www.connectcre.com/stories/art-deco-detroit-landmark-converted-to-apartments/) for "Art Deco" and "landmark".
- Richard A. Handlon Correctional Facility: Michigan Department of Corrections (https://www.michigan.gov/corrections/prisons/richard-a-handlon-correctional-facility) and the Michigan Auditor General's March 2025 report for the 1958 opening. One local-history site gives 1955; the card follows the state.
- Pro Gro: Lansing City Pulse (https://www.lansingcitypulse.com/stories/two-decadent-new-strains-from-the-newly-rebranded-pure-options,15563) and FOX 47 (https://www.fox47news.com/news/local-news/new-life-coming-to-former-lansing-bowling-alley) for the former Pro Bowl bowling alley and the grow licences. The card names no street.
- Dick's House of Sport: WXYZ (https://www.wxyz.com/news/dicks-house-of-sport-opens-in-novi-with-grand-opening-celebration-this-weekend) for the former Sears and "first in Michigan"; Invest Novi (https://investnovi.org/attraction/latest-news/dicks-sporting-goods-house-of-sport/) for the lower level.

**How it was checked.** In a test browser at phone and wide sizes: pins and labels do not overlap, the flight down and back, picking a building by tapping the model and by its button, turning the model, the keyboard, the "less motion" setting, the flat fallback, a graphics context that is lost and restored and one that is lost for good, and the axe-core accessibility rules. A second reviewer that had not written the code then looked for defects; each one it found was fixed and given a test. The test browser draws 3D in software, so real speed and feel on a phone were not measured.
