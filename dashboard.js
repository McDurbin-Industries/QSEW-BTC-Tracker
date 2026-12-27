(() => {
  "use strict";

  // Public data sources. Read-only: no accounts, keys, or trading.
  const BINANCE = "https://data-api.binance.vision/api/v3";
  const FRANKFURTER = "https://api.frankfurter.dev/v2";
  const TOKEN_FILE = "./data/token_history.json"; // optional: older tokenized-stock prices fetched daily from CoinGecko
  const OIL_FILE = "./data/oil.json"; // written once a day by the site's GitHub job from EIA (US government) files
  const DAY_MS = 86_400_000;
  const HISTORY_START_MS = Date.UTC(2017, 7, 17); // ask from here; Binance returns each pair from its first trading day
  const FX_START = "1999-01-01";                   // ask from here; Frankfurter returns each currency from its first rate
  const PRICE_EVERY_MS = 30_000;
  const HISTORY_EVERY_MS = 5 * 60_000;
  const TIMEOUT_MS = 15_000;
  const SWING_WINDOW = 30;            // a turning point is the highest/lowest price within 30 days on each side
  const RANGE_DAYS = [7, 30, 90];     // horizons for the "past results" table
  const MIN_SEPARATE_PERIODS = 20;    // only show a horizon if history holds at least 20 non-overlapping periods of it
  const LOW_PCT = 0.10, HIGH_PCT = 0.90; // 8 in 10 past periods ended between these

  const BINANCE_SOURCE = pair => "Prices come from Binance public market data (" + pair + "). Prices are in USDT, a digital token designed to stay worth about one US dollar, so they are close to, but not exactly, US dollar prices.";
  const EIA_SOURCE = "Prices come from the U.S. Energy Information Administration (EIA), a U.S. government agency. Public domain.";
  const FX_SOURCE = "Rates come from Frankfurter (frankfurter.dev), which combines official central-bank reference rates.";

  // ---------- What can be tracked ----------
  // Every instrument fills the same layout. Fields: type, title, name, notice, source, unit, and where its data comes from.

  const INSTRUMENTS = {
    btc: { type: "binance", symbol: "BTCUSDT", title: "Bitcoin (BTC)", name: "Bitcoin", source: BINANCE_SOURCE("BTC/USDT"), notice: null },
    nvda: {
      type: "binance", symbol: "NVDABUSDT", title: "NVIDIA token (NVDAB)", name: "NVIDIA token", source: BINANCE_SOURCE("NVDAB/USDT"),
      notice: "This is the price of NVDAB, a token on Binance that tracks NVIDIA shares (NASDAQ: NVDA). It trades around the clock and can differ from the official NVIDIA share price, especially when the stock market is closed. It started trading in June 2026. Where available, prices from before then come from NVDAx, a different NVIDIA token, using one daily price from CoinGecko; they are shown for history only and can differ slightly."
    },
    antb: {
      type: "binance", symbol: "ANTBUSDT", title: "Anthropic token (ANTB)", name: "Anthropic token", source: BINANCE_SOURCE("ANTB/USDT"),
      notice: "This is the price of ANTB, a token on Binance that tracks Anthropic shares (NASDAQ: ANT). It trades around the clock and can differ from the official Anthropic share price, especially when the stock market is closed. Anthropic started trading on Nasdaq on November 19, 2026, so most sections need more history before they can show anything."
    },
    wti: {
      type: "eia", series: "wti", unit: " per barrel", title: "Crude oil (WTI)", name: "WTI crude oil", source: EIA_SOURCE,
      notice: "WTI (West Texas Intermediate) is the main US crude oil price, in US dollars per barrel, at Cushing, Oklahoma. The EIA publishes one closing price per trading day, usually a day or two late. On weekends and holidays the last price carries forward."
    },
    brent: {
      type: "eia", series: "brent", unit: " per barrel", title: "Crude oil (Brent)", name: "Brent crude oil", source: EIA_SOURCE,
      notice: "Brent is the main international crude oil price, from the North Sea, in US dollars per barrel. The EIA publishes one closing price per trading day, usually a day or two late. On weekends and holidays the last price carries forward."
    },
    gold: {
      type: "binance", symbol: "PAXGUSDT", title: "Gold (PAXG token)", name: "Gold", source: BINANCE_SOURCE("PAXG/USDT"),
      notice: "This is the price of PAXG, a token on Binance backed by one troy ounce of real gold held in vaults, so it follows the gold price closely. It trades around the clock and can differ slightly from the official gold price, especially on weekends when gold markets are closed."
    },
    gas: {
      type: "eia", series: "gasoline", unit: " per gallon", weekly: true, title: "US gasoline (regular)", name: "US gasoline", source: EIA_SOURCE,
      notice: "The US average retail price of regular gasoline, in US dollars per gallon, from the EIA's weekly survey of gas stations. One price per week, usually published on Mondays. Between weeks the last price carries forward."
    }
  };

  // Groups come from the owner's chosen lists. "Hub" = home of a financial centre they named.
  const CURRENCIES = [
    ["EUR", "Euro", "Euro area", "SDR, G7, Hub: Frankfurt, Luxembourg, Amsterdam"],
    ["CNY", "Chinese yuan", "China", "SDR, BRICS, Hub: Shanghai"],
    ["JPY", "Japanese yen", "Japan", "SDR, G7"],
    ["GBP", "British pound", "United Kingdom", "SDR, G7, Hub: London"],
    ["CAD", "Canadian dollar", "Canada", "G7"],
    ["BRL", "Brazilian real", "Brazil", "BRICS, G20 emerging, Hub: São Paulo"],
    ["RUB", "Russian ruble", "Russia", "BRICS, Hub: Moscow, St Petersburg"],
    ["INR", "Indian rupee", "India", "BRICS, G20 emerging"],
    ["ZAR", "South African rand", "South Africa", "BRICS, G20 emerging, Hub: Johannesburg, Cape Town"],
    ["SAR", "Saudi riyal", "Saudi Arabia", "BRICS (status disputed), G20 emerging, Hub: Riyadh"],
    ["AED", "UAE dirham", "United Arab Emirates", "BRICS, Hub: Dubai, Abu Dhabi"],
    ["EGP", "Egyptian pound", "Egypt", "BRICS"],
    ["ETB", "Ethiopian birr", "Ethiopia", "BRICS"],
    ["IRR", "Iranian rial", "Iran", "BRICS"],
    ["IDR", "Indonesian rupiah", "Indonesia", "BRICS, G20 emerging"],
    ["MXN", "Mexican peso", "Mexico", "G20 emerging"],
    ["TRY", "Turkish lira", "Turkey", "G20 emerging"],
    ["ARS", "Argentine peso", "Argentina", "G20 emerging"],
    ["KRW", "South Korean won", "South Korea", "G20 emerging"],
    ["HKD", "Hong Kong dollar", "Hong Kong", "Hub: Hong Kong"],
    ["SGD", "Singapore dollar", "Singapore", "Hub: Singapore"],
    ["CHF", "Swiss franc", "Switzerland", "Hub: Zurich, Geneva"],
    ["ILS", "Israeli shekel", "Israel", "Hub: Tel Aviv"],
    ["MAD", "Moroccan dirham", "Morocco", "Hub: Casablanca"],
    ["RWF", "Rwandan franc", "Rwanda", "Hub: Kigali"],
    ["KES", "Kenyan shilling", "Kenya", "Hub: Nairobi"],
    ["NGN", "Nigerian naira", "Nigeria", "Hub: Lagos"],
    ["CLP", "Chilean peso", "Chile", "Hub: Santiago"],
    ["COP", "Colombian peso", "Colombia", "Hub: Bogotá"],
    ["KZT", "Kazakhstani tenge", "Kazakhstan", "Hub: Astana"]
  ];
  // Government crypto holdings: only figures a government body has stated itself, with who said it and when.
  // Checked 6 Dec 2026. Tracker estimates are deliberately left out because they disagree with each other.
  const HOLDINGS = {
    GBP: "UK authorities hold more than 61,000 bitcoin seized by the Metropolitan Police in a fraud case. A court has not yet decided who it belongs to (High Court, DPP v Qian, October 2026).",
    KZT: "The National Bank of Kazakhstan says about $190 million of its roughly $700 million crypto reserve has been invested, through funds and ETFs rather than coins held directly (Deputy Governor, November 2026)."
  };
  for (const [code, name, area, groups] of CURRENCIES) {
    INSTRUMENTS["fx-" + code] = {
      type: "fx", code, title: name + " (" + code + ")", name, option: code + " · " + name + " (" + area + ")", source: FX_SOURCE,
      notice: "The value of 1 " + name + " in US dollars, from official central-bank reference rates. One rate per business day; weekends and holidays carry the last rate forward. " +
        "In countries with currency controls, the rate people actually pay can be very different. Groups: " + groups + "." +
        (HOLDINGS[code] ? " Government crypto holdings: " + HOLDINGS[code] : "") // say nothing where no official figure exists
    };
  }

  // The four largest cryptocurrencies by market value after Bitcoin (which has its own tab), not counting stablecoins.
  for (const [code, name] of [["ETH", "Ether"], ["BNB", "BNB"], ["XRP", "XRP"], ["SOL", "Solana"]]) {
    INSTRUMENTS["crypto-" + code] = {
      type: "binance", symbol: code + "USDT", title: name === code ? code : name + " (" + code + ")", name, option: name === code ? code : code + " · " + name, source: BINANCE_SOURCE(code + "/USDT"), notice: null
    };
  }

  const TABS = {
    btc: { items: ["btc"] }, nvda: { items: ["nvda"] }, antb: { items: ["antb"] },
    wti: { items: ["wti"] }, brent: { items: ["brent"] }, gas: { items: ["gas"] }, gold: { items: ["gold"] },
    fx: { items: CURRENCIES.map(c => "fx-" + c[0]), pickerLabel: "Currency" },
    crypto: { items: ["crypto-ETH", "crypto-BNB", "crypto-XRP", "crypto-SOL"], pickerLabel: "Coin" }
  };
  for (const t of Object.values(TABS)) t.selected = t.items[0];
  for (const i of Object.values(INSTRUMENTS)) Object.assign(i, { price: null, candles: [], days: 365, priceBusy: false, historyBusy: false, loaded: false });

  const $ = id => document.getElementById(id);
  const state = { tab: "btc", chart: null, levels: [], oil: null, oilBusy: false, fxChecked: false, fxCheckBusy: false, section: "liquidity", liq: "money", projChart: null, flowMode: "flow", flowDays: 90, flow: null, flowBusy: false, flowFailed: false, flowAll: false, flowChart: null };
  const FX_FRESH_DAYS = 10; // a currency whose newest official rate is older than this counts as having no price
  const curKey = () => TABS[state.tab].selected;
  const I = () => INSTRUMENTS[curKey()];

  // ---------- Formatting ----------

  const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usdSig = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 4 });
  // $90,000 coins, $60 barrels and $0.000024 currencies all need a sensible number of digits.
  const money = v => Math.abs(v) >= 1000 ? usd0.format(v) : Math.abs(v) >= 1 || v === 0 ? usd2.format(v) : usdSig.format(v);
  const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const monthFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  // Short axis labels so they don't overlap on a phone: "Mar 7" for short views, "Mar '26" for long ones.
  const axisLabel = (t, short) => short ? shortDay.format(new Date(t)) : shortMonth.format(new Date(t)) + " '" + String(new Date(t).getUTCFullYear()).slice(2);
  const fmtDay = t => dayFmt.format(new Date(t));

  const pct = n => { const r = Math.round(n * 10) / 10; return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r).toFixed(1) + "%"; }; // rounds first so a tiny fall never shows as "−0.0%"
  const toNum = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
  const toneOf = n => (n > 0 ? "up" : n < 0 ? "down" : undefined);
  const dayMs = iso => { // "YYYY-MM-DD" -> UTC midnight, or NaN if malformed
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
    return Date.parse(iso + "T00:00:00Z");
  };
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // Write text only (never HTML) so nothing from the network can inject code.
  function setText(id, text, tone) {
    const el = $(id);
    el.textContent = text;
    el.classList.remove("up", "down");
    if (tone) el.classList.add(tone);
  }

  function setStatus(ok, text) {
    const el = $("status");
    el.textContent = text;
    el.className = "pill " + (ok ? "ok" : "warn");
  }

  async function getJSON(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { cache: "no-store", signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function showLoadError(key, message) {
    if (key !== curKey()) return; // a tab no longer showing
    const i = INSTRUMENTS[key];
    setStatus(false, "Unavailable");
    if (i.price === null) setText("price", "Unavailable");
    setText("changePrev", message);
    if (!i.candles.length) {
      $("chartNote").textContent = "Price history is unavailable right now.";
      for (const id of ["levelsBody", "rangeBody"]) { const tb = $(id); tb.replaceChildren(); addRow(tb, ["Not available right now"]); } // never leave "Loading…" up forever
    }
  }

  // ---------- Binance (live) ----------

  async function refreshPrice(key = curKey()) {
    const i = INSTRUMENTS[key];
    if (i.type !== "binance" || i.priceBusy) return; // never stack requests
    i.priceBusy = true;
    try {
      const d = await getJSON(BINANCE + "/ticker/price?symbol=" + i.symbol);
      const price = toNum(d?.price);
      if (price === null) throw new Error("Unexpected data");
      Object.assign(i, { price, updated: new Date() });
      if (key === curKey()) { renderPrice(); renderAll(); }
      if (key === state.liq) renderProjection();
      if (key === "btc") renderDoom();
    } catch {
      showLoadError(key, "We couldn't reach the price feed. Trying again in 30 seconds.");
      if (key === state.liq && i.price === null) { i.projFailed = true; renderProjection(); } // never leave "Loading…" up forever
    } finally {
      i.priceBusy = false;
    }
  }

  // One candle per UTC day: [openTime, open, high, low, close, ...]. The newest one is today (not finished).
  function parseCandles(rows) {
    if (!Array.isArray(rows)) throw new Error("Unexpected data");
    return rows.map(r => {
      const t = Number(r?.[0]), high = toNum(r?.[2]), low = toNum(r?.[3]), close = toNum(r?.[4]);
      if (!Number.isFinite(t) || high === null || low === null || close === null) throw new Error("Unexpected data");
      // Field 7 = dollars (USDT) traded that day; field 10 = the part bought by takers ("buy now" orders). The rest was sold by takers.
      const quote = Number(r?.[7]), takerBuy = Number(r?.[10]);
      const ok = Number.isFinite(quote) && Number.isFinite(takerBuy) && quote >= 0 && takerBuy >= 0 && takerBuy <= quote * 1.000001;
      return { t, high, low, close, net: ok ? 2 * takerBuy - quote : null };
    });
  }

  // Merge by day so a refresh replaces today's unfinished candle instead of adding a duplicate.
  function mergeCandles(base, extra) {
    const byDay = new Map(base.map(c => [c.t, c]));
    for (const c of extra) byDay.set(c.t, c);
    return [...byDay.values()].sort((x, y) => x.t - y.t);
  }

  async function loadFullHistory(symbol) {
    let all = [], start = HISTORY_START_MS;
    for (let page = 0; page < 10; page++) { // 10 pages x 1000 days is far more than exists; stops runaway loops
      const batch = parseCandles(await getJSON(BINANCE + "/klines?symbol=" + symbol + "&interval=1d&limit=1000&startTime=" + start));
      all = mergeCandles(all, batch);
      if (batch.length < 1000) break;
      start = batch[batch.length - 1].t + DAY_MS;
    }
    return all;
  }

  // Older daily prices for a token that Binance listed only recently. Optional: any problem just means no older history.
  const OLDER_HISTORY = { nvda: "nvda" }; // tracker key -> key in the token history file
  async function olderCandles(key, before) {
    try {
      const d = await getJSON(TOKEN_FILE);
      return parseSeries(d?.tokens?.[OLDER_HISTORY[key]]?.points)
        .filter(p => p.t < before && p.v > 0)
        .map(p => ({ t: p.t, high: p.v, low: p.v, close: p.v, net: null, older: true })); // one price a day: no highs, lows or flow
    } catch { return []; }
  }

  async function refreshHistory(key = curKey()) {
    const i = INSTRUMENTS[key];
    if (i.type !== "binance" || i.historyBusy) return;
    i.historyBusy = true;
    try {
      const fresh = i.candles.length
        ? parseCandles(await getJSON(BINANCE + "/klines?symbol=" + i.symbol + "&interval=1d&limit=3"))
        : await loadFullHistory(i.symbol);
      let merged = mergeCandles(i.candles, fresh);
      if (merged.length < 2) throw new Error("Not enough data");
      if (!i.olderTried && hasOwn(OLDER_HISTORY, key)) { i.olderTried = true; merged = mergeCandles(await olderCandles(key, merged[0].t), merged); }
      i.candles = merged;
      // Previous close = the close of the last finished day (the newest candle is today, still changing).
      const prev = merged[merged.length - 2];
      Object.assign(i, { prevClose: prev.close, prevDate: prev.t });
      if (key === curKey()) { renderPrice(); renderAll(); renderChart(); }
      if (key === state.liq) renderProjection();
    } catch {
      if (key === state.liq && !i.candles.length) { i.projFailed = true; renderProjection(); }
      if (key === curKey()) $("chartNote").textContent = "Price history is unavailable right now. Trying again in 5 minutes.";
    } finally {
      i.historyBusy = false;
    }
  }

  // ---------- Daily or weekly series (EIA oil and gas, Frankfurter currencies) ----------

  // Points arrive as [["YYYY-MM-DD", value], ...] on trading days only. WTI briefly went below zero in April 2020,
  // so negative prices are valid here. Gaps are filled with the last price so "N days" always means calendar days.
  function parseSeries(points) {
    if (!Array.isArray(points) || points.length < 2) throw new Error("Unexpected data");
    const out = [];
    for (const p of points) {
      const t = dayMs(p?.[0]), v = Number(p?.[1]);
      if (!Number.isFinite(t) || !Number.isFinite(v)) throw new Error("Unexpected data");
      out.push({ t, v });
    }
    out.sort((x, y) => x.t - y.t);
    return out;
  }

  function fillCalendarDays(actual) {
    const candles = [];
    for (let k = 0; k < actual.length; k++) {
      const cur = actual[k], next = actual[k + 1];
      const end = next ? next.t : cur.t + DAY_MS;
      for (let t = cur.t; t < end; t += DAY_MS) candles.push({ t, high: cur.v, low: cur.v, close: cur.v });
    }
    return candles;
  }

  function applySeries(i, actual) {
    const last = actual[actual.length - 1], prev = actual[actual.length - 2];
    i.candles = fillCalendarDays(actual);
    Object.assign(i, { price: last.v, priceDate: last.t, prevClose: prev.v, prevDate: prev.t, loaded: true, actual });
  }

  async function loadOil(key) {
    if (state.oilBusy) return;
    state.oilBusy = true;
    try {
      if (!state.oil) {
        const d = await getJSON(OIL_FILE);
        state.oil = { wti: parseSeries(d?.series?.wti?.points), brent: parseSeries(d?.series?.brent?.points), gasoline: parseSeries(d?.series?.gasoline?.points) };
      }
      for (const k of ["wti", "brent", "gas"]) applySeries(INSTRUMENTS[k], state.oil[INSTRUMENTS[k].series]);
      if (key === curKey()) { renderPrice(); renderAll(); renderChart(); }
    } catch {
      showLoadError(key, "The price file couldn't be loaded. It is updated once a day.");
    } finally {
      state.oilBusy = false;
    }
  }

  async function loadFx(key) {
    const i = INSTRUMENTS[key];
    if (i.historyBusy || i.loaded) { if (i.loaded && key === curKey()) { renderPrice(); renderAll(); renderChart(); } return; }
    i.historyBusy = true;
    try {
      const rows = await getJSON(FRANKFURTER + "/rates?base=USD&quotes=" + i.code + "&from=" + FX_START);
      if (!Array.isArray(rows)) throw new Error("Unexpected data");
      const points = [];
      for (const r of rows) {
        const rate = toNum(r?.rate);
        if (r?.base !== "USD" || r?.quote !== i.code || rate === null || !Number.isFinite(dayMs(r?.date))) continue; // skip anything malformed
        points.push([r.date, 1 / rate]); // value of 1 unit in US dollars, so "up" means the currency got stronger, like every other tab
      }
      if (points.length < 2) { removeItems("fx", [key]); return; } // the feed answered but has no price: take it off the list
      applySeries(i, parseSeries(points));
      if (key === curKey()) { renderPrice(); renderAll(); renderChart(); }
    } catch {
      showLoadError(key, "No daily official rate is available for this currency right now.");
    } finally {
      i.historyBusy = false;
    }
  }

  // Take trackers with no price off a tab's list. Never empties a list completely.
  function removeItems(tab, keys) {
    const t = TABS[tab], left = t.items.filter(k => !keys.includes(k));
    if (!keys.length || left.length === t.items.length || left.length === 0) return;
    const changed = !left.includes(t.selected);
    t.items = left;
    if (changed) t.selected = left[0];
    if (state.tab !== tab) return;
    fillPicker(tab);
    if (changed) show();
  }

  // One request for the newest rate of every listed currency. Any currency with no rate, or only an old one, is removed.
  async function checkCurrencies() {
    if (state.fxChecked || state.fxCheckBusy) return;
    state.fxCheckBusy = true;
    try {
      const codes = TABS.fx.items.map(k => INSTRUMENTS[k].code);
      const rows = await getJSON(FRANKFURTER + "/rates?base=USD&quotes=" + codes.join(","));
      if (!Array.isArray(rows)) throw new Error("Unexpected data");
      const have = new Set();
      for (const r of rows) {
        const age = (Date.now() - dayMs(r?.date)) / DAY_MS;
        if (r?.base === "USD" && typeof r?.quote === "string" && toNum(r?.rate) !== null && age <= FX_FRESH_DAYS) have.add(r.quote);
      }
      if (have.size === 0) throw new Error("Feed problem"); // nothing at all means the feed is down, not that every currency vanished
      state.fxChecked = true;
      removeItems("fx", TABS.fx.items.filter(k => !have.has(INSTRUMENTS[k].code)));
    } catch { /* leave the list as it is and try again next time the tab opens */ }
    finally { state.fxCheckBusy = false; }
  }

  function load(key) {
    const i = INSTRUMENTS[key];
    if (i.type === "binance") { refreshPrice(key); refreshHistory(key); }
    else if (i.type === "eia") loadOil(key);
    else if (i.type === "fx") { checkCurrencies(); loadFx(key); }
  }

  // ---------- Price card and summary cards (the same for every tab) ----------

  function renderPrice() {
    const i = I(), unit = i.unit || "";
    const live = i.type === "binance";
    setText("priceLabel", i.name + (live ? " price now" : " price (latest)"));
    setText("prevLabel", i.weekly ? "Previous week" : "Previous close");
    if (i.price === null) {
      setText("price", "Loading…"); setText("changePrev", ""); setText("updatedAt", "");
      setText("prevClose", "—"); setText("prevNote", ""); setStatus(true, "Loading…");
      return;
    }
    setText("price", money(i.price) + unit);
    if (i.prevClose !== undefined && i.prevClose !== 0) {
      const ch = (i.price - i.prevClose) / Math.abs(i.prevClose) * 100;
      setText("changePrev", pct(ch) + (i.weekly ? " since the previous week" : " since the previous close"), toneOf(ch));
      setText("prevClose", money(i.prevClose) + unit);
      setText("prevNote", fmtDay(i.prevDate));
    } else {
      setText("changePrev", ""); setText("prevClose", "—"); setText("prevNote", "");
    }
    if (live) { setText("updatedAt", "Last updated " + i.updated.toLocaleTimeString()); setStatus(true, "Live"); }
    else { setText("updatedAt", "Latest " + (i.type === "fx" ? "official rate" : "published price") + ": " + fmtDay(i.priceDate)); setStatus(true, i.weekly ? "Updated weekly" : "Updated daily"); }
  }

  // ---------- Calculations (all from daily prices) ----------

  // Binance's newest candle is today and not finished; the other sources only hold finished days.
  const completed = () => (I().type === "binance" ? I().candles.slice(0, -1) : I().candles);

  function closeDaysAgo(n) {
    const c = I().candles, k = c.length - 1 - n;
    return k >= 0 ? c[k].close : null;
  }

  // Classic pivot points from last calendar month (UTC): P=(H+L+C)/3, R1=2P−L, S1=2P−H, R2=P+(H−L), S2=P−(H−L).
  function monthlyPivots() {
    const now = new Date();
    const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
    const month = completed().filter(c => c.t >= start && c.t < end);
    if (month.length < 20) return null;
    const H = Math.max(...month.map(c => c.high));
    const L = Math.min(...month.map(c => c.low));
    const C = month[month.length - 1].close;
    const P = (H + L + C) / 3;
    return { month: monthFmt.format(new Date(start)), P, R1: 2 * P - L, S1: 2 * P - H, R2: P + (H - L), S2: P - (H - L) };
  }

  // Turning points: a day whose high (or low) is the most extreme within SWING_WINDOW days on both sides.
  function nearestTurningPoints(price) {
    const c = completed(), w = SWING_WINDOW;
    let above = null, below = null;
    for (let k = w; k < c.length - w; k++) {
      let isHigh = true, isLow = true;
      for (let j = k - w; j <= k + w && (isHigh || isLow); j++) {
        if (c[j].high > c[k].high) isHigh = false;
        if (c[j].low < c[k].low) isLow = false;
      }
      if (isHigh && c[k].high > price && (above === null || c[k].high < above.price)) above = { price: c[k].high, t: c[k].t };
      if (isLow && c[k].low < price && (below === null || c[k].low > below.price)) below = { price: c[k].low, t: c[k].t };
    }
    return { above, below, enough: c.length > 2 * w };
  }

  function quantile(sorted, q) {
    const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  // Every past N-day stretch: how much did the price change? Apply those changes to today's price.
  function pastRange(price, n) {
    const c = completed();
    if (Math.floor(c.length / n) < MIN_SEPARATE_PERIODS) return null; // too little history to say anything useful
    const ratios = [];
    for (let k = 0; k + n < c.length; k++) {
      if (c[k].close > 0 && c[k + n].close > 0) ratios.push(c[k + n].close / c[k].close); // a % change from a price at or below zero has no meaning
    }
    if (ratios.length < 2) return null;
    ratios.sort((x, y) => x - y);
    const up = ratios.filter(r => r > 1).length / ratios.length;
    return { low: price * quantile(ratios, LOW_PCT), mid: price * quantile(ratios, 0.5), high: price * quantile(ratios, HIGH_PCT), up };
  }

  // ---------- Rendering ----------

  function renderAll() {
    const i = I();
    if (i.price === null || i.candles.length < 2) return;
    renderStats(i.price);
    renderLevels(i.price);
    renderRanges(i.price);
    if (state.chart) state.chart.update("none"); // redraw level lines at the new price
  }

  function renderStats(p) {
    for (const [id, n] of [["change7d", 7], ["change30d", 30], ["change1y", 365]]) {
      const then = closeDaysAgo(n);
      if (then === null) { setText(id, "Not enough history yet"); continue; }
      if (then <= 0) { setText(id, "Not meaningful"); continue; }
      const ch = (p - then) / then * 100;
      setText(id, pct(ch), toneOf(ch));
    }
    const c = I().candles, year = c.slice(-365);
    const fullYear = c.length >= 365;
    const since = fullYear ? "" : " (since " + fmtDay(c[0].t) + ")";
    setText("high1yLabel", fullYear ? "Highest in last year" : "Highest so far");
    setText("low1yLabel", fullYear ? "Lowest in last year" : "Lowest so far");
    const high = Math.max(p, ...year.map(x => x.high));
    const low = Math.min(p, ...year.map(x => x.low));
    setText("high1y", money(high));
    setText("low1y", money(low));
    setText("fromHigh1y", (high > 0 ? pct((p - high) / high * 100) + " from there to now" : "") + since);
    setText("fromLow1y", (low > 0 ? pct((p - low) / low * 100) + " from there to now" : "") + since);
  }

  function addRow(tbody, cells) {
    const tr = document.createElement("tr");
    for (const text of cells) {
      const td = document.createElement("td");
      td.textContent = text;
      if (cells.length === 1) td.colSpan = 5;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  function renderLevels(p) {
    const levels = [];
    const piv = monthlyPivots();
    const closesOnly = I().type === "binance" ? "" : " This source publishes one price per " + (I().weekly ? "week" : "day") + " with no highs or lows, so these use those prices only.";
    if (piv) {
      levels.push({ name: "Resistance 2", short: "R2", price: piv.R2, kind: "res", basis: "Monthly pivot" });
      levels.push({ name: "Resistance 1", short: "R1", price: piv.R1, kind: "res", basis: "Monthly pivot" });
      levels.push({ name: "Pivot (middle)", short: "P", price: piv.P, kind: "pivot", basis: "Monthly pivot" });
      levels.push({ name: "Support 1", short: "S1", price: piv.S1, kind: "sup", basis: "Monthly pivot" });
      levels.push({ name: "Support 2", short: "S2", price: piv.S2, kind: "sup", basis: "Monthly pivot" });
      $("pivotNote").textContent = "Monthly pivots use the high, low and close of " + piv.month + ". They update on the 1st of each month." + closesOnly;
    } else {
      $("pivotNote").textContent = "Monthly pivots need a full month of data and aren't available right now.";
    }
    const tp = nearestTurningPoints(p);
    if (tp.above) levels.push({ name: "Last peak above", short: "Peak", price: tp.above.price, kind: "res", basis: "Turning point, " + fmtDay(tp.above.t) });
    if (tp.below) levels.push({ name: "Last low below", short: "Low", price: tp.below.price, kind: "sup", basis: "Turning point, " + fmtDay(tp.below.t) });
    if (tp.enough && !tp.above) levels.push({ name: "Last peak above", price: null, basis: "None: the price is above every turning-point peak so far" });
    if (tp.enough && !tp.below) levels.push({ name: "Last low below", price: null, basis: "None: the price is below every turning-point low so far" });
    if (!tp.enough) levels.push({ name: "Turning points", price: null, basis: "Not enough history yet (needs about 2 months)" });

    levels.sort((x, y) => (y.price ?? -Infinity) - (x.price ?? -Infinity));
    state.levels = levels.filter(l => l.price !== null);

    const tbody = $("levelsBody");
    tbody.replaceChildren();
    for (const l of levels) {
      if (l.price === null) { addRow(tbody, [l.name, "—", l.basis, "—"]); continue; }
      addRow(tbody, [l.name, money(l.price), l.basis, pct((l.price - p) / Math.abs(p) * 100)]); // no colour: red/green here is kept for resistance/support
    }
  }

  function renderRanges(p) {
    const tbody = $("rangeBody");
    tbody.replaceChildren();
    for (const n of RANGE_DAYS) {
      const r = pastRange(p, n);
      if (!r) { addRow(tbody, [n + " days", "Not enough history yet", "—", "—", "—"]); continue; }
      addRow(tbody, [n + " days", money(r.low), money(r.mid), money(r.high), Math.round(r.up * 100) + "%"]);
    }
    $("rangeNote").textContent = "Based on every past 7-, 30- and 90-day stretch since " + fmtDay(I().candles[0].t) +
      ", applied to today's price. A row only shows once there are at least " + MIN_SEPARATE_PERIODS + " separate periods of that length. " +
      "Overlapping stretches share days, so they are not independent. The past does not guarantee the future.";
  }

  // Draws the support/resistance lines and their labels across the chart.
  const levelLines = {
    id: "levelLines",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: area, scales: { y } } = chart;
      const colors = { res: "#ff647c", sup: "#3dd598", pivot: "#a8b5c8" };
      ctx.save();
      ctx.font = "600 11px system-ui, -apple-system, sans-serif";
      ctx.textBaseline = "middle";
      let lastLabelY = -Infinity;
      for (const l of [...state.levels].sort((m, n) => n.price - m.price)) {
        if (l.price < y.min || l.price > y.max) continue; // off the visible scale; still listed in the table
        const py = y.getPixelForValue(l.price);
        ctx.strokeStyle = colors[l.kind];
        ctx.setLineDash(l.short === "Peak" || l.short === "Low" ? [2, 3] : [6, 4]);
        ctx.lineWidth = 1.25;
        ctx.beginPath(); ctx.moveTo(area.left, py); ctx.lineTo(area.right, py); ctx.stroke();
        if (py - lastLabelY < 14) continue; // skip a label that would overlap the one above it
        lastLabelY = py;
        const text = l.short + " " + money(l.price);
        const w = ctx.measureText(text).width + 8;
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(10,21,18,.85)";
        ctx.fillRect(area.right - w, py - 8, w, 16);
        ctx.fillStyle = colors[l.kind];
        ctx.fillText(text, area.right - w + 4, py);
      }
      const price = I().price; // today's price line
      if (price !== null && price >= y.min && price <= y.max) {
        const py = y.getPixelForValue(price);
        ctx.setLineDash([]);
        ctx.strokeStyle = "#7ca8ff"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(area.left, py); ctx.lineTo(area.right, py); ctx.stroke();
      }
      ctx.restore();
    }
  };

  // Vertical line under your finger or mouse, so the readout is easy to match to the chart.
  const crosshair = {
    id: "crosshair",
    afterDatasetsDraw(chart) {
      const act = chart.tooltip?.getActiveElements?.();
      if (!act || !act.length) return;
      const { ctx, chartArea: area } = chart, x = act[0].element.x;
      ctx.save();
      ctx.strokeStyle = "rgba(232,238,248,.35)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, area.top); ctx.lineTo(x, area.bottom); ctx.stroke();
      ctx.restore();
    }
  };

  const daysOf = b => (b.dataset.days === "all" ? "all" : Number(b.dataset.days));

  // Grey out views longer than the history we have, and fall back to "All" if the chosen one is too long.
  function updateRangeButtons() {
    const i = I(), available = i.candles.length - 1, buttons = [...document.querySelectorAll("#rangeControls button")];
    for (const b of buttons) b.disabled = daysOf(b) !== "all" && daysOf(b) > available;
    if (!buttons.some(b => !b.disabled && daysOf(b) === i.days)) i.days = "all";
    for (const b of buttons) {
      const on = daysOf(b) === i.days;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    }
  }

  function renderChart() {
    const i = I();
    if (!i.candles.length) return;
    if (!window.Chart) {
      $("chartNote").textContent = "The chart couldn't load. The numbers on this page are still current.";
      return;
    }
    updateRangeButtons();
    const pts = i.days === "all" ? i.candles : i.candles.slice(-(i.days + 1));
    const spanDays = pts.length - 1;
    const hasNonPositive = pts.some(x => x.close <= 0);
    const useLog = spanDays > 365 && !hasNonPositive; // equal steps for equal % moves on long views; impossible with prices at or below zero
    const shortView = spanDays <= 90;
    const narrow = window.innerWidth < 650;
    if (state.chart) state.chart.destroy(); // the scale type can change, so rebuild
    const unit = i.unit || "", grid = "#27463b", tick = "#b3c4ba";
    state.chart = new window.Chart($("priceChart"), {
      type: "line",
      data: {
        labels: pts.map(x => x.t),
        datasets: [{ label: "Close", data: pts.map(x => x.close), borderColor: "#e8eef8", backgroundColor: "#e8eef8", borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, tension: 0 }]
      },
      plugins: [levelLines, crosshair],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { right: 4 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, titleFont: { size: 13 }, bodyFont: { size: 15, weight: "bold" }, padding: 10, callbacks: { title: items => fmtDay(Number(items[0].label)), label: ctx => "Close " + money(ctx.parsed.y) + unit } }
        },
        scales: {
          x: { ticks: { color: tick, maxTicksLimit: narrow ? 4 : 6, maxRotation: 0, autoSkipPadding: 12, font: { size: 12 }, callback(v) { return axisLabel(Number(this.getLabelForValue(v)), shortView); } }, grid: { color: grid } },
          y: { type: useLog ? "logarithmic" : "linear", position: "left", ticks: { color: tick, maxTicksLimit: 7, font: { size: 12 }, callback: v => money(v) }, grid: { color: grid } }
        }
      }
    });
    $("chartNote").textContent = (useLog ? "Long views use a log scale: each step up the side is the same percentage change. " : "") +
      (spanDays > 365 && hasNonPositive ? "This view includes a price at or below zero (April 2020), so it can't use a log scale. " : "") +
      "History starts " + fmtDay(i.candles[0].t) + "." +
      (i.type === "binance" ? " The last point is today and changes until the day ends (midnight UTC)." : "");
  }

  // ---------- Follow the money graph (BTC page only) ----------

  // Gather about 400 days of real daily prices for every tracker: [{t, v}] sorted by day. Loaded once.
  async function loadFlowData() {
    if (state.flow || state.flowBusy) return;
    state.flowBusy = true;
    const out = new Map(), jobs = [];
    try {
      for (const [key, i] of Object.entries(INSTRUMENTS)) {
        if (i.type !== "binance") continue;
        jobs.push((async () => {
          const c = i.candles.length ? i.candles : parseCandles(await getJSON(BINANCE + "/klines?symbol=" + i.symbol + "&interval=1d&limit=400"));
          out.set(key, c.slice(0, -1).filter(x => !x.older).map(x => ({ t: x.t, v: x.close, net: x.net }))); // drop today's unfinished day
        })());
      }
      jobs.push((async () => {
        if (!state.oil) {
          const d = await getJSON(OIL_FILE);
          state.oil = { wti: parseSeries(d?.series?.wti?.points), brent: parseSeries(d?.series?.brent?.points), gasoline: parseSeries(d?.series?.gasoline?.points) };
        }
        for (const k of ["wti", "brent", "gas"]) out.set(k, state.oil[INSTRUMENTS[k].series]);
      })());
      jobs.push((async () => {
        const from = new Date(Date.now() - 400 * DAY_MS).toISOString().slice(0, 10);
        const codes = TABS.fx.items.map(k => INSTRUMENTS[k].code);
        const rows = await getJSON(FRANKFURTER + "/rates?base=USD&quotes=" + codes.join(",") + "&from=" + from);
        if (!Array.isArray(rows)) throw new Error("Unexpected data");
        for (const r of rows) {
          const rate = toNum(r?.rate), tt = dayMs(r?.date), key = "fx-" + r?.quote;
          if (r?.base !== "USD" || rate === null || !Number.isFinite(tt) || !hasOwn(INSTRUMENTS, key)) continue;
          if (!out.has(key)) out.set(key, []);
          out.get(key).push({ t: tt, v: 1 / rate });
        }
        for (const k of TABS.fx.items) if (out.has(k)) out.get(k).sort((x, y) => x.t - y.t);
      })());
      // Extra members of an asset class on the flow map (for example a second gold token). They have no tracker tab of their own.
      const extra = new Map();
      for (const g of Object.values(FLOW_GROUPS)) for (const m of g.extra) {
        jobs.push((async () => { extra.set(m.symbol, parseCandles(await getJSON(BINANCE + "/klines?symbol=" + m.symbol + "&interval=1d&limit=400")).slice(0, -1).map(x => ({ t: x.t, v: x.close, net: x.net }))); })());
      }
      // OUTSIDE: a running daily tally written by the publish job (each day's own 10 busiest coins the site does not follow).
      let outside = null;
      jobs.push((async () => { outside = parseOutside(await getJSON(OUTSIDE_FILE)); })());
      // Oro GOLD (Solana): one saved figure per day, written by the daily job. Missing or malformed: the map simply goes without it.
      jobs.push((async () => { state.flowOro = parseOro(await getJSON(ORO_FILE)); })());
      // Coin-to-coin markets for the flow map. Any market Binance does not answer for is simply left out.
      const crossRaw = new Map();
      for (const [symbol, base, quote] of CROSS) {
        if (!hasOwn(INSTRUMENTS, base) || !hasOwn(INSTRUMENTS, quote)) continue;
        jobs.push((async () => { crossRaw.set(symbol, { base, quote, candles: parseCandles(await getJSON(BINANCE + "/klines?symbol=" + symbol + "&interval=1d&limit=400")).slice(0, -1) }); })());
      }
      await Promise.allSettled(jobs); // one source failing leaves the others usable
      if (out.size === 0) throw new Error("No data");
      // A coin-to-coin market is counted in the second coin (ETHBTC is counted in BTC), so each day is turned into dollars
      // with that coin's dollar price on the same day.
      const cross = [];
      for (const { base, quote, candles } of crossRaw.values()) {
        const usd = new Map((out.get(quote) || []).map(p => [p.t, p.v]));
        cross.push({ base, quote, points: candles.map(c => ({ t: c.t, net: c.net === null || !usd.has(c.t) ? null : c.net * usd.get(c.t) })) });
      }
      state.flowCross = cross;
      state.flowExtra = extra;
      state.flowOutside = outside;
      state.flow = out;
    } catch { state.flow = null; state.flowFailed = true; }
    finally { state.flowBusy = false; renderFlow(); }
  }

  // Price change from the last price on or before the start of the period to the newest price.
  function periodChange(points, since) {
    const last = points[points.length - 1];
    let start = null;
    for (const p of points) { if (p.t <= since) start = p; else break; }
    if (!start || start.v <= 0 || !last) return null; // not enough history to cover the whole period
    return (last.v - start.v) / start.v * 100;
  }

  // Net taker flow in dollars over the period. Needs a net figure for every day and history covering the whole period.
  function periodFlow(points, since) {
    if (!points.length || points[0].t > since + DAY_MS) return null;
    let sum = 0;
    for (const p of points) { if (p.t <= since) continue; if (p.net === null || p.net === undefined) return null; sum += p.net; }
    return sum;
  }
  const usdCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
  const flowMoney = v => (v > 0 ? "+" : v < 0 ? "−" : "") + usdCompact.format(Math.abs(v));

  const FLOW_TOP = 6; // biggest risers and biggest fallers shown before "Show all"
  const shortName = key => { const i = INSTRUMENTS[key]; return i.code || (i.symbol ? i.symbol.replace("USDT", "") : key.toUpperCase()); };

  // ---------- Flow map: circles are assets, arrows show which way the money leaned ----------
  // Coin-to-coin markets on Binance spot: [market, coin being bought or sold, coin it is priced in].
  const CROSS = [
    ["ETHBTC", "crypto-ETH", "btc"], ["SOLBTC", "crypto-SOL", "btc"], ["BNBBTC", "crypto-BNB", "btc"], ["XRPBTC", "crypto-XRP", "btc"], ["PAXGBTC", "gold", "btc"], ["XAUTBTC", "gold", "btc"],
    ["SOLETH", "crypto-SOL", "crypto-ETH"], ["BNBETH", "crypto-BNB", "crypto-ETH"], ["XRPETH", "crypto-XRP", "crypto-ETH"]
  ];
  // Assets of the same class share one circle. The circle is the tracker named here plus the extra tokens listed, added together.
  // Only tokens that Binance spot trades can be added, because that is where the buy and sell figures come from.
  const FLOW_GROUPS = {
    gold: { name: "Gold tokens", extra: [{ symbol: "XAUTUSDT", code: "XAUT" }] } // PAXG (Paxos) + XAUT (Tether): both are backed by vaulted gold
  };
  // Oro GOLD does not trade on Binance. Its figures come from GeckoTerminal, which only reports the latest 24 hours, so the daily job
  // saves one figure a day. All gold-backed tokens share the GOLD circle, so Oro's saved days are always added in, and the page
  // says how many of the period's days have been saved so far.
  const ORO_FILE = "./data/gold_flow.json", ORO_CODE = "Oro GOLD";
  // OUTSIDE circle: money leaning into assets this site has no circle for.
  const OUTSIDE_FILE = "./data/outside.json";
  function parseOutside(d) {
    const points = [];
    let own = 0;
    for (const r of Array.isArray(d?.days) ? d.days : []) {
      const tt = dayMs(r?.d);
      if (!Number.isFinite(tt) || typeof r.net !== "number" || !Number.isFinite(r.net)) continue;
      points.push({ t: tt, net: r.net, own: r.own === true });
    }
    points.sort((a, b) => a.t - b.t);
    const today = (Array.isArray(d?.today) ? d.today : []).filter(s => typeof s === "string" && /^[A-Z0-9]{2,15}$/.test(s)).slice(0, 10);
    return points.length ? { points, today } : null;
  }
  function parseOro(d) {
    const num = v => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const days = new Map();
    for (const r of Array.isArray(d?.days) ? d.days : []) {
      const t = dayMs(r?.d), usd = num(r?.usd), sol = num(r?.sol), other = num(r?.other);
      if (Number.isFinite(t) && usd !== null && sol !== null && other !== null) days.set(t, { usd, sol, other });
    }
    const l = d?.latest, lt = Date.parse(l?.t), lusd = num(l?.usd), lsol = num(l?.sol), lother = num(l?.other);
    return { days, latest: Number.isFinite(lt) && lusd !== null && lsol !== null && lother !== null ? { t: lt, net: lusd + lsol + lother, usd: lusd, sol: lsol, other: lother } : null };
  }
  // Saved days inside the period, and their totals.
  function oroPeriod(since, newest) {
    const o = state.flowOro, need = Math.round((newest - since) / DAY_MS);
    let have = 0, usd = 0, sol = 0, other = 0;
    if (o) for (const [t, v] of o.days) if (t > since && t <= newest) { have += 1; usd += v.usd; sol += v.sol; other += v.other; }
    return { have, need, usd, sol, other };
  }
  const SVG_NS = "http://www.w3.org/2000/svg", MAP_W = 360, MAP_H = 360, NODE_R = 22;
  const svgEl = (name, attrs, text) => {
    const el = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    if (text !== undefined) el.textContent = text; // text only, never markup
    return el;
  };
  const mapShort = key => (key === "usd" ? "USD" : key === "outside" ? "OUT" : key === "gold" ? "GOLD" : shortName(key));
  // A grouped circle names the tokens that were added together for the period on screen.
  const mapName = key => {
    if (key === "usd") return "US dollars (USDT)";
    if (key === "outside") return "Outside (assets this site does not follow)";
    const used = state.flowUsed && state.flowUsed[key];
    return hasOwn(FLOW_GROUPS, key) && used ? FLOW_GROUPS[key].name + " (" + used.join(" + ") + ")" : INSTRUMENTS[key].title;
  };

  // One arrow per pair of assets: every day in the period is added into a single total.
  // ---------- Live view: the last 24 hours, built from hourly figures and refreshed while it is on screen ----------
  const LIVE_EVERY_MS = 60_000, LIVE_HOURS = 24;
  const isLive = () => state.flowDays === 1;
  async function loadFlowLive() {
    if (state.liveBusy) return;
    state.liveBusy = true;
    try {
      const hourly = async symbol => parseCandles(await getJSON(BINANCE + "/klines?symbol=" + symbol + "&interval=1h&limit=" + LIVE_HOURS));
      const sum = candles => { let v = 0; for (const c of candles) { if (c.net === null) return null; v += c.net; } return v; };
      const dollar = new Map(), raw = new Map(), jobs = [];
      const want = (symbol, into) => jobs.push((async () => { const c = await hourly(symbol); raw.set(symbol, c); into.set(symbol, sum(c)); })());
      for (const [key, i] of Object.entries(INSTRUMENTS)) if (i.type === "binance") want(i.symbol, dollar);
      for (const g of Object.values(FLOW_GROUPS)) for (const m of g.extra) want(m.symbol, dollar);
      const outside = new Map();
      for (const code of (state.flowOutside && state.flowOutside.today) || []) want(code + "USDT", outside);
      const cross = new Map();
      for (const [symbol] of CROSS) jobs.push((async () => { cross.set(symbol, await hourly(symbol)); })());
      await Promise.allSettled(jobs); // a market that does not answer is left out
      if (dollar.size === 0) throw new Error("No data");
      // Coin-to-coin markets are counted in the second coin, so each hour is turned into dollars with that coin's price in the same hour.
      const pairs = new Map();
      for (const [symbol, base, quote] of CROSS) {
        const c = cross.get(symbol), q = hasOwn(INSTRUMENTS, quote) ? raw.get(INSTRUMENTS[quote].symbol) : null;
        if (!c || !q) continue;
        const usd = new Map(q.map(x => [x.t, x.close]));
        let v = 0, ok = true;
        for (const x of c) { if (x.net === null || !usd.has(x.t)) { ok = false; break; } v += x.net * usd.get(x.t); }
        if (ok) pairs.set(base + "|" + quote, (pairs.get(base + "|" + quote) || 0) + v);
      }
      state.flowLive = { at: Date.now(), dollar, outside, pairs };
      state.liveFailed = false;
    } catch { state.liveFailed = true; }
    finally { state.liveBusy = false; renderFlow(); }
  }
  function liveEdges() {
    const L = state.flowLive, edges = [], used = {}, skipped = {}, oro = state.flowOro && state.flowOro.latest;
    const arrow = (a, b, v) => { if (v) edges.push(v > 0 ? { from: a, to: b, amt: v } : { from: b, to: a, amt: -v }); };
    for (const [key, i] of Object.entries(INSTRUMENTS)) {
      if (i.type !== "binance") continue;
      const members = [{ code: shortName(key), symbol: i.symbol }];
      if (hasOwn(FLOW_GROUPS, key)) for (const m of FLOW_GROUPS[key].extra) members.push({ code: m.code, symbol: m.symbol });
      let v = 0; const inc = [], out = [];
      for (const m of members) { const f = L.dollar.get(m.symbol); if (f === null || f === undefined) out.push(m.code); else { v += f; inc.push(m.code); } }
      if (key === "gold" && oro) { v += oro.usd; inc.push(ORO_CODE); } // all gold shares one circle; Oro's figure is its latest published 24 hours
      if (!inc.length) continue;
      used[key] = inc; skipped[key] = out; arrow("usd", key, v);
    }
    let ov = 0; const oin = [];
    for (const [symbol, f] of L.outside) if (f !== null) { ov += f; oin.push(symbol.slice(0, -4)); }
    if (oin.length) { used.outside = oin; skipped.outside = []; arrow("usd", "outside", ov); }
    const have = new Set(edges.flatMap(e => [e.from, e.to]));
    const pairs = new Map(L.pairs);
    if (oro && have.has("gold")) {
      if (have.has("crypto-SOL") && oro.sol) pairs.set("gold|crypto-SOL", (pairs.get("gold|crypto-SOL") || 0) + oro.sol);
      if (oro.other) { pairs.set("gold|outside", (pairs.get("gold|outside") || 0) + oro.other); used.outside = used.outside || []; have.add("outside"); }
    }
    for (const [id, v] of pairs) { const [base, quote] = id.split("|"); if (have.has(base) && have.has(quote)) arrow(quote, base, v); }
    state.flowUsed = used; state.flowSkipped = skipped;
    return edges.sort((a, b) => b.amt - a.amt);
  }

  function flowEdges(since, newest) {
    if (isLive()) return liveEdges();
    const edges = [], used = {}, skipped = {}, oro = oroPeriod(since, newest);
    for (const [key, i] of Object.entries(INSTRUMENTS)) {
      if (i.type !== "binance") continue;
      // A circle's dollar arrow is the sum over its members. A member without trading history for the whole period is left out and named.
      const members = [{ code: shortName(key), pts: state.flow.get(key) }];
      if (hasOwn(FLOW_GROUPS, key)) for (const m of FLOW_GROUPS[key].extra) members.push({ code: m.code, pts: state.flowExtra ? state.flowExtra.get(m.symbol) : null });
      let v = 0; const inc = [], out = [];
      for (const m of members) {
        const f = m.pts && m.pts.length ? periodFlow(m.pts, since) : null;
        if (f === null || !Number.isFinite(f)) out.push(m.code); else { v += f; inc.push(m.code); }
      }
      if (key === "gold" && oro.have > 0) { v += oro.usd; inc.push(ORO_CODE); } // all gold shares one circle
      if (!inc.length) continue;
      used[key] = inc; skipped[key] = out;
      if (v !== 0) edges.push(v > 0 ? { from: "usd", to: key, amt: v } : { from: key, to: "usd", amt: -v }); // more buying = dollars leaned into the asset
    }
    // OUTSIDE against dollars: the saved daily tally added up over the period.
    const o = state.flowOutside, ov = o ? periodFlow(o.points.filter(p => p.t <= newest), since) : null;
    if (ov !== null && Number.isFinite(ov)) { used.outside = o.today; skipped.outside = []; if (ov !== 0) edges.push(ov > 0 ? { from: "usd", to: "outside", amt: ov } : { from: "outside", to: "usd", amt: -ov }); }
    const have = new Set(edges.flatMap(e => [e.from, e.to]));
    // Coin-to-coin: markets joining the same two circles are added into one arrow.
    const pairs = new Map();
    for (const c of state.flowCross || []) {
      if (!have.has(c.base) || !have.has(c.quote)) continue;
      const f = c.points.length ? periodFlow(c.points, since) : null;
      if (f === null || !Number.isFinite(f)) continue;
      const id = c.base + "|" + c.quote;
      pairs.set(id, (pairs.get(id) || 0) + f);
    }
    if (oro.have > 0 && have.has("gold") && have.has("crypto-SOL") && oro.sol !== 0) pairs.set("gold|crypto-SOL", (pairs.get("gold|crypto-SOL") || 0) + oro.sol); // GOLD bought with SOL
    // Oro GOLD traded against anything that is not USDC or SOL is gold against OUTSIDE.
    if (oro.have > 0 && have.has("gold") && oro.other !== 0) { pairs.set("gold|outside", (pairs.get("gold|outside") || 0) + oro.other); used.outside = used.outside || []; }
    for (const [id, v] of pairs) {
      const [base, quote] = id.split("|");
      if (v !== 0) edges.push(v > 0 ? { from: quote, to: base, amt: v } : { from: base, to: quote, amt: -v });
    }
    state.flowUsed = used; state.flowSkipped = skipped;
    return edges.sort((a, b) => b.amt - a.amt);
  }

  function renderFlowMap(since, newest) {
    const svg = $("flowMap"), edges = flowEdges(since, newest);
    // Oro GOLD's own line: where its figure comes from, and how much of this view it covers.
    const oroNow = state.flowOro && state.flowOro.latest, oroP = oroPeriod(since, newest);
    const oroWhen = oroNow ? new Date(oroNow.t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    setText("flowOroNote", "Oro GOLD on Solana is part of the GOLD circle (separate source, GeckoTerminal). " +
      (oroNow ? "Its latest figure: net " + usdCompact.format(Math.abs(oroNow.net)) + (oroNow.net < 0 ? " sold" : " bought") + " in the 24 hours to " + oroWhen + ". " : "No fresh figure right now. ") +
      (isLive() ? "That figure only updates when the site is published, so it is not live." : oroP.have + " of " + oroP.need + " days in this view have been saved so far, so its share grows as more days are saved."));
    svg.replaceChildren();
    if (!edges.length) { state.flowEdges = []; setText("flowNote", "No tracker has enough trading data for this period right now."); setText("flowMapInfo", ""); $("flowListBody").replaceChildren(); return; }
    state.flowEdges = edges;
    const keys = ["usd", ...Object.keys(INSTRUMENTS).filter(k => edges.some(e => e.from === k || e.to === k))];
    if (edges.some(e => e.from === "outside" || e.to === "outside")) keys.splice(Math.ceil(keys.length / 2), 0, "outside"); // opposite the dollars, so its arrow has room
    // Starting places: everything on one ring with dollars at the top, so no arrow starts out hidden behind a circle.
    // Places are kept while the same circles are showing, so a dragged circle stays put.
    const signature = keys.join(",");
    if (state.flowSig !== signature) {
      state.flowSig = signature; state.flowPos = {};
      keys.forEach((k, n) => { const a = -Math.PI / 2 + n * 2 * Math.PI / keys.length; state.flowPos[k] = { x: MAP_W / 2 + 148 * Math.cos(a), y: MAP_H / 2 + 148 * Math.sin(a) }; });
      if (!keys.includes(state.flowSel)) state.flowSel = null;
    }
    const sel = state.flowSel, pos = state.flowPos, top = edges[0].amt;
    const kind = e => (sel ? (e.to === sel ? "in" : e.from === sel ? "out" : "dim") : e.from === "usd" ? "in" : e.to === "usd" ? "out" : "flat");
    // Arrows first, so the circles sit on top of them. Faded ones go underneath, and thin ones are drawn last so a thick arrow never hides them.
    const labels = [], hub = sel || "usd";
    for (const e of [...edges.filter(x => kind(x) === "dim"), ...edges.filter(x => kind(x) !== "dim")]) {
      const a = pos[e.from], b = pos[e.to], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < NODE_R * 2 + 14) continue; // circles dragged on top of each other: no room for an arrow
      const ux = dx / len, uy = dy / len, w = 1.5 + 11 * Math.sqrt(e.amt / top), head = Math.max(9, w * 1.5), half = Math.max(5, w * 0.95), k = kind(e);
      const sx = a.x + ux * (NODE_R + 2), sy = a.y + uy * (NODE_R + 2), tx = b.x - ux * (NODE_R + 3), ty = b.y - uy * (NODE_R + 3), bx = tx - ux * head, by = ty - uy * head;
      svg.appendChild(svgEl("line", { x1: sx.toFixed(1), y1: sy.toFixed(1), x2: bx.toFixed(1), y2: by.toFixed(1), "stroke-width": w.toFixed(1), class: "edge " + k }));
      svg.appendChild(svgEl("polygon", { points: [[tx, ty], [bx - uy * half, by + ux * half], [bx + uy * half, by - ux * half]].map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" "), class: "head " + k }));
      const touchesSel = sel && (e.from === sel || e.to === sel), dollarArrow = e.from === "usd" || e.to === "usd";
      // The amount is written near the far end from the shared circle, where the arrows are spread apart and the numbers do not pile up.
      const at = e.from === hub ? 0.7 : 0.3;
      if (sel ? touchesSel : dollarArrow) labels.push(svgEl("text", { x: (sx + (bx - sx) * at).toFixed(1), y: (sy + (by - sy) * at).toFixed(1), class: "elabel" }, usdCompact.format(e.amt)));
    }
    for (const l of labels) svg.appendChild(l);
    for (const k of keys) {
      let inn = 0, out = 0;
      for (const e of edges) { if (e.to === k) inn += e.amt; if (e.from === k) out += e.amt; }
      const g = svgEl("g", { class: "node" + (k === "usd" ? " usd" : k === "btc" ? " btc" : k === "outside" ? " outside" : "") + (k === sel ? " sel" : ""), "data-key": k, tabindex: 0, role: "button", "aria-pressed": String(k === sel),
        "aria-label": mapName(k) + ": " + usdCompact.format(inn) + " in, " + usdCompact.format(out) + " out" });
      g.appendChild(svgEl("circle", { cx: pos[k].x.toFixed(1), cy: pos[k].y.toFixed(1), r: NODE_R }));
      g.appendChild(svgEl("text", { x: pos[k].x.toFixed(1), y: pos[k].y.toFixed(1) }, mapShort(k)));
      svg.appendChild(g);
    }
    // The words under the map, and the same arrows as a plain list.
    const shown = sel ? edges.filter(e => e.from === sel || e.to === sel) : edges;
    if (sel) {
      let inn = 0, out = 0;
      for (const e of shown) { if (e.to === sel) inn += e.amt; else out += e.amt; }
      const left = (state.flowSkipped && state.flowSkipped[sel]) || [];
      let members = "";
      if (sel === "outside" && state.flowOutside) { // how much of this view is built from each day's own list
        const inView = state.flowOutside.points.filter(p => p.t > since && p.t <= newest), ownDays = inView.filter(p => p.own).length;
        members = isLive() ? (state.flowUsed.outside && state.flowUsed.outside.length ? "The busiest other coins on Binance right now: " + state.flowUsed.outside.join(", ") + ". " : "") : ownDays + " of " + inView.length + " days in this view use that day's own 10 busiest coins; the rest use the list from when the tally started. " +
          (state.flowOutside.today.length ? "Today's list: " + state.flowOutside.today.join(", ") + ". " : "");
      }
      setText("flowMapInfo", members + (left.length ? left.join(", ") + " left out: no trading data covering this whole period yet. " : "") + mapName(sel) + ": " + usdCompact.format(inn) + " leaned in (green), " + usdCompact.format(out) + " leaned out (red). Net " + flowMoney(inn - out) + ". Tap it again to show everything.");
    } else setText("flowMapInfo", "Tap a circle to see only its arrows. Drag a circle to move it.");
    const body = $("flowListBody"); body.replaceChildren();
    for (const e of shown) {
      const tr = document.createElement("tr");
      for (const text of [mapShort(e.from), mapShort(e.to), usdCompact.format(e.amt)]) { const td = document.createElement("td"); td.textContent = text; tr.appendChild(td); }
      body.appendChild(tr);
    }
    setText("flowNote", "Each arrow is net buying on Binance spot added up over " + (isLive() ? "the last 24 hours" : state.flowDays + " days") + ", in dollars. Thicker means more. Green is dollars leaning into a coin, red is leaning out to dollars, grey is coin to coin. " + (isLive() ? "Updated " + new Date(state.flowLive.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + ", and about once a minute while this is open." : "Data up to " + fmtDay(newest) + "."));
  }

  // Tap a circle to pick it, drag it to move it. Listeners sit on the map itself because the circles are redrawn while dragging.
  function wireFlowMap() {
    const svg = $("flowMap");
    let drag = null;
    const point = e => { const r = svg.getBoundingClientRect(); return { x: (e.clientX - r.left) * MAP_W / r.width, y: (e.clientY - r.top) * MAP_H / r.height }; };
    const pick = key => { state.flowSel = state.flowSel === key ? null : key; renderFlow(); };
    svg.addEventListener("pointerdown", e => {
      const g = e.target.closest ? e.target.closest(".node") : null;
      if (!g) { if (state.flowSel) { state.flowSel = null; renderFlow(); } return; }
      const p = point(e);
      drag = { key: g.dataset.key, id: e.pointerId, x: p.x, y: p.y, moved: false };
      try { svg.setPointerCapture(e.pointerId); } catch { /* not supported: dragging still works while the finger stays on the map */ }
    });
    svg.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id || !state.flowPos || !state.flowPos[drag.key]) return;
      const p = point(e);
      if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 6) return; // a small wobble is still a tap
      drag.moved = true;
      state.flowPos[drag.key] = { x: Math.min(Math.max(p.x, NODE_R + 2), MAP_W - NODE_R - 2), y: Math.min(Math.max(p.y, NODE_R + 2), MAP_H - NODE_R - 2) };
      renderFlow();
    });
    const finish = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.moved && e.type === "pointerup") pick(d.key);
    };
    svg.addEventListener("pointerup", finish);
    svg.addEventListener("pointercancel", finish);
    svg.addEventListener("keydown", e => {
      const g = e.target.closest ? e.target.closest(".node") : null;
      if (!g || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault(); const key = g.dataset.key; pick(key);
      const again = svg.querySelector('.node[data-key="' + key + '"]'); if (again) again.focus(); // keep the keyboard on the same circle after the redraw
    });
  }

  function renderFlow() {
    if (state.section !== "liquidity" || state.liq !== "money") return; // a hidden chart can't size itself; it is drawn when shown
    const flowMode = state.flowMode === "flow";
    $("modeFlow").setAttribute("aria-selected", String(flowMode));
    $("modePrice").setAttribute("aria-selected", String(!flowMode));
    $("flowAll").hidden = flowMode; // the flow map has no "show all"
    $("flowWrap").hidden = flowMode; $("flowMapWrap").hidden = !flowMode; // money flow is the map; price change is the bar chart
    if (!flowMode && isLive()) state.flowDays = 30; // the price view has no live figures: oil and currencies are daily
    document.querySelectorAll("#flowControls button").forEach(b => {
      if (b.dataset.days === "1") b.hidden = !flowMode;
      const on = Number(b.dataset.days) === state.flowDays;
      b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on));
    });
    if (!state.flow) {
      setText("flowNote", state.flowFailed ? "Price histories are unavailable right now." : "Loading…");
      if (!state.flowFailed) loadFlowData();
      return;
    }
    if (flowMode) { // the flow map: built from the Binance trackers only, and it does not need the chart library
      const ends = Object.entries(INSTRUMENTS).filter(([k, i]) => i.type === "binance" && (state.flow.get(k) || []).length).map(([k]) => { const p = state.flow.get(k); return p[p.length - 1].t; });
      if (!ends.length) { $("flowMap").replaceChildren(); setText("flowMapInfo", ""); setText("flowNote", "Trading data is unavailable right now."); return; }
      if (isLive()) {
        if (!state.flowLive) { $("flowMap").replaceChildren(); setText("flowMapInfo", ""); $("flowListBody").replaceChildren(); setText("flowNote", state.liveFailed ? "Live figures are unavailable right now." : "Loading the last 24 hours…"); if (!state.liveFailed) loadFlowLive(); return; }
        renderFlowMap(state.flowLive.at - DAY_MS, state.flowLive.at);
        return;
      }
      const newestFlow = Math.max(...ends);
      renderFlowMap(newestFlow - state.flowDays * DAY_MS, newestFlow);
      return;
    }
    if (!window.Chart) { setText("flowNote", "The chart couldn't load."); return; }
    const newest = Math.max(...[...state.flow.values()].filter(p => p.length).map(p => p[p.length - 1].t));
    const since = newest - state.flowDays * DAY_MS;
    let rows = [];
    for (const tab of Object.values(TABS)) for (const key of tab.items) {
      const pts = state.flow.get(key);
      if (flowMode && INSTRUMENTS[key].type !== "binance") continue; // real flow data only exists for the Binance trackers
      const change = !pts || pts.length < 2 ? null : flowMode ? periodFlow(pts, since) : periodChange(pts, since);
      if (change !== null) rows.push({ key, change }); // no history for the whole period: leave it out
    }
    rows.sort((x, y) => y.change - x.change);
    const total = rows.length;
    if (!flowMode && !state.flowAll && rows.length > FLOW_TOP * 2) {
      const pick = new Set([...rows.slice(0, FLOW_TOP), ...rows.slice(-FLOW_TOP)].map(r => r.key));
      pick.add("btc"); // Bitcoin always shows on its own page
      rows = rows.filter(r => pick.has(r.key));
    }
    if (!rows.length) { if (state.flowChart) { state.flowChart.destroy(); state.flowChart = null; } setText("flowNote", "No tracker has enough data for this period right now."); return; }
    const fmt = flowMode ? flowMoney : pct;
    $("flowWrap").classList.toggle("all", !flowMode && state.flowAll);
    $("flowAll").textContent = state.flowAll ? "Show fewer" : "Show all trackers";
    $("flowAll").setAttribute("aria-pressed", String(state.flowAll));
    if (state.flowChart) state.flowChart.destroy();
    state.flowChart = new window.Chart($("flowChart"), {
      type: "bar",
      data: {
        labels: rows.map(r => shortName(r.key)),
        datasets: [{ data: rows.map(r => r.change), backgroundColor: rows.map(r => r.key === "btc" ? "#f2c14e" : r.change >= 0 ? "#4ade80" : "#ff6b6b"), borderRadius: 3, barPercentage: 0.8 }]
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, callbacks: { title: items => INSTRUMENTS[rows[items[0].dataIndex].key].title, label: ctx => fmt(ctx.parsed.x) + (flowMode ? " net buying over " : " over ") + (state.flowDays === 365 ? "1 year" : state.flowDays + " days") } }
        },
        scales: {
          x: { ticks: { color: "#b3c4ba", maxTicksLimit: 6, callback: v => flowMode ? flowMoney(Number(v)) : pct(Number(v)).replace(".0%", "%") }, grid: { color: "#27463b" } },
          y: { ticks: { color: "#f3f6f1", autoSkip: false, font: { size: 12, weight: "bold" } }, grid: { display: false } }
        }
      }
    });
    setText("flowNote", flowMode
      ? "Net dollars bought (+) or sold (−) by takers on Binance spot, for the " + total + " crypto and token trackers with enough history. Data up to " + fmtDay(newest) + ". Bitcoin is gold. Tap a bar for details."
      : (state.flowAll ? "All " + total : "Top risers and fallers of " + total) + " trackers with enough history. Prices up to " + fmtDay(newest) + ". Bitcoin is gold. Tap a bar for its name.");
  }

  // ---------- Tabs and picker ----------

  function clearSections() {
    for (const id of ["levelsBody", "rangeBody"]) { const tb = $(id); tb.replaceChildren(); addRow(tb, ["Loading…"]); }
    for (const id of ["change7d", "change30d", "change1y", "high1y", "low1y"]) setText(id, "—");
    for (const id of ["fromHigh1y", "fromLow1y", "pivotNote", "rangeNote"]) setText(id, "");
    $("chartNote").textContent = "Loading price history…";
  }

  function fillPicker(tab) {
    const t = TABS[tab], sel = $("picker");
    $("pickerRow").hidden = t.items.length < 2;
    if (t.items.length < 2) return;
    setText("pickerLabel", t.pickerLabel);
    sel.replaceChildren();
    for (const key of t.items) {
      const o = document.createElement("option");
      o.value = key; o.textContent = INSTRUMENTS[key].option;
      sel.appendChild(o);
    }
    sel.value = t.selected;
  }

  function show() {
    const i = I();
    document.querySelectorAll("#trackerView .tabs [role=tab]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.asset === state.tab)));
    setText("assetTitle", i.title);
    if (state.section === "tracker") document.title = i.title + " | QSEW Foundation"; // browser tab shows what is being tracked
    setText("subtitle", i.type === "binance" ? "The current " + i.name + " price, updated every 30 seconds."
      : "The latest " + i.name + " price, updated once a " + (i.weekly ? "week" : "day") + " from official data.");
    setText("sourceNote", i.source);
    $("assetNotice").hidden = !i.notice;
    $("assetNotice").textContent = i.notice || "";
    $("about").open = false; // descriptions start collapsed on every tracker
    state.levels = [];
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    clearSections();
    renderPrice();
    if (i.candles.length) { renderAll(); renderChart(); }
    load(curKey());
  }

  // ---------- Projections (Liquidity section) ----------
  // Not a model: for each number of days ahead, take every past stretch of that length in the coin's own history,
  // and apply the 10th, 50th and 90th percentile of those changes to today's price.

  const PROJ_DAYS = 90, PROJ_STEP = 3, PROJ_BACK = 90;

  function projectionQuantiles(closes, n) {
    const ratios = [];
    for (let k = 0; k + n < closes.length; k++) ratios.push(closes[k + n] / closes[k]);
    if (Math.floor(closes.length / n) < MIN_SEPARATE_PERIODS || ratios.length < 2) return null; // too little history to say anything useful
    ratios.sort((x, y) => x - y);
    return { low: quantile(ratios, LOW_PCT), mid: quantile(ratios, 0.5), high: quantile(ratios, HIGH_PCT), up: ratios.filter(r => r > 1).length / ratios.length };
  }

  function renderProjection() {
    if (state.section !== "liquidity" || state.liq === "money") return;
    const key = state.liq, i = INSTRUMENTS[key];
    const coin = i.symbol.replace("USDT", "");
    setText("projTitle", i.name + " (" + coin + "): where past moves would put the price");
    const tb = $("projBody");
    const fail = msg => {
      if (state.projChart) { state.projChart.destroy(); state.projChart = null; }
      tb.replaceChildren(); addRow(tb, [msg]);
      setText("projNote", "");
    };
    if (i.price === null || i.candles.length < 2) {
      const el = $("projStatus"); el.textContent = i.projFailed ? "Unavailable" : "Loading…"; el.className = "pill " + (i.projFailed ? "warn" : "ok");
      setText("projPrice", i.projFailed ? "Unavailable" : "Loading…"); setText("projSub", "");
      fail(i.projFailed ? "Price history is unavailable right now." : "Loading…");
      return;
    }
    const st = $("projStatus"); st.textContent = "Live"; st.className = "pill ok";
    setText("projPrice", money(i.price));
    setText("projSub", i.name + " price now · last updated " + i.updated.toLocaleTimeString());

    const done = i.candles.slice(0, -1); // finished days only
    const closes = done.map(c => c.close);
    const lastT = i.candles[i.candles.length - 1].t; // today
    // Table: the same three horizons as the tracker pages.
    tb.replaceChildren();
    for (const n of RANGE_DAYS) {
      const q = projectionQuantiles(closes, n);
      if (!q) { addRow(tb, [n + " days", "Not enough history yet", "—", "—", "—"]); continue; }
      addRow(tb, [n + " days", money(i.price * q.low), money(i.price * q.mid), money(i.price * q.high), Math.round(q.up * 100) + "%"]);
    }
    // Chart: last 90 days, then the band and typical path for the next 90.
    const past = i.candles.slice(-(PROJ_BACK + 1)).map((c, k, arr) => ({ t: c.t, v: k === arr.length - 1 ? i.price : c.close }));
    const future = [];
    for (let n = PROJ_STEP; n <= PROJ_DAYS; n += PROJ_STEP) {
      const q = projectionQuantiles(closes, n);
      if (!q) break;
      future.push({ t: lastT + n * DAY_MS, low: i.price * q.low, mid: i.price * q.mid, high: i.price * q.high });
    }
    setText("projNote", "Based on " + closes.length.toLocaleString("en-US") + " days of " + coin + " prices on Binance since " + fmtDay(done[0].t) + ". Not a prediction and not financial advice.");
    if (!window.Chart) return;
    if (!future.length) { if (state.projChart) { state.projChart.destroy(); state.projChart = null; } return; }
    const labels = [...past.map(p => p.t), ...future.map(f => f.t)];
    const pad = past.length - 1, blanks = n => Array(n).fill(null);
    const fromNow = sel => [...blanks(pad), i.price, ...future.map(sel)]; // every future line starts at today's price
    if (state.projChart) state.projChart.destroy();
    const narrow = window.innerWidth < 650, grid = "#27463b", tick = "#b3c4ba";
    state.projChart = new window.Chart($("projChart"), {
      type: "line",
      data: {
        labels,
        datasets: [
          { label: "Price so far", data: [...past.map(p => p.v), ...blanks(future.length)], borderColor: "#7ca8ff", borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0 },
          { label: "High end", data: fromNow(f => f.high), borderColor: "rgba(143,183,163,.7)", borderWidth: 1, pointRadius: 0, tension: 0.2, fill: "+1", backgroundColor: "rgba(143,183,163,.16)" },
          { label: "Low end", data: fromNow(f => f.low), borderColor: "rgba(143,183,163,.7)", borderWidth: 1, pointRadius: 0, tension: 0.2 },
          { label: "Typical", data: fromNow(f => f.mid), borderColor: "#f2c14e", borderWidth: 2, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 4, tension: 0.2 }
        ]
      },
      plugins: [crosshair],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, filter: item => item.parsed.y !== null, callbacks: { title: items => fmtDay(Number(items[0].label)), label: ctx => ctx.dataset.label + ": " + money(ctx.parsed.y) } }
        },
        scales: {
          x: { ticks: { color: tick, maxTicksLimit: narrow ? 4 : 6, maxRotation: 0, autoSkipPadding: 12, font: { size: 12 }, callback(v) { return axisLabel(Number(this.getLabelForValue(v)), false); } }, grid: { color: grid } },
          y: { ticks: { color: tick, maxTicksLimit: 7, font: { size: 12 }, callback: v => money(v) }, grid: { color: grid } }
        }
      }
    });
  }

  function setLiq(view) {
    state.liq = view === "money" || (hasOwn(INSTRUMENTS, view) && INSTRUMENTS[view].type === "binance") ? view : "money";
    const money_ = state.liq === "money";
    document.querySelectorAll("#liqTabs [role=tab]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.liq === state.liq)));
    $("flowPanel").hidden = !money_;
    $("projPanel").hidden = money_;
    if (money_) { renderFlow(); return; }
    renderProjection();
    refreshPrice(state.liq); refreshHistory(state.liq); // loads the coin's full history the first time
  }

  // ---------- Arcade page: mint countdown, and Bitcoin's total value against gold's ----------
  // Satire with real arithmetic. Sources and estimates:
  //  - Gold above ground: 224,200 tonnes (World Gold Council estimate, end of Q3 2026). Updated by hand.
  //  - Gold price: PAXG on Binance, a token backed by one troy ounce of gold, so it tracks the gold price closely.
  //  - Bitcoin in existence: 19,687,500 at the April 2024 halving plus about 450 new coins a day (3.125 per block, about 144 blocks a day).
  const GOLD_TONNES = 224_200, OZ_PER_TONNE = 32_150.7466;
  const HALVING_MS = Date.UTC(2024, 3, 20), SUPPLY_AT_HALVING = 19_687_500, BTC_PER_DAY = 450, SUPPLY_NEXT_HALVING = 20_343_750;
  const btcSupply = () => Math.min(SUPPLY_AT_HALVING + BTC_PER_DAY * Math.max(0, (Date.now() - HALVING_MS) / DAY_MS), SUPPLY_NEXT_HALVING);
  const usdBig = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

  // The countdown target, given by the site's owner: the Roots Rhinos mint start, March 19, 2027 at 8:00 AM New York time.
  // New York is on daylight time (UTC−4) from March 14, 2027, so that is 12:00 UTC.
  const MINT_TARGET_MS = Date.UTC(2027, 2, 19, 12, 0, 0);
  const pad2 = n => String(n).padStart(2, "0");
  function renderTimer() {
    if (state.section !== "rhinos") return;
    const left = MINT_TARGET_MS - Date.now();
    if (left <= 0) { setText("doomTimer", "00 : 00 : 00 : 00"); setText("doomTarget", "The Roots Rhinos mint start time (March 19, 2027, 8:00 AM Eastern) has passed."); return; }
    const s = Math.floor(left / 1000);
    setText("doomTimer", Math.floor(s / 86400) + " : " + pad2(Math.floor(s % 86400 / 3600)) + " : " + pad2(Math.floor(s % 3600 / 60)) + " : " + pad2(s % 60));
    const local = new Date(MINT_TARGET_MS).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
    setText("doomTarget", "Counting down to the start of the Roots Rhinos mint: March 19, 2027, 8:00 AM Eastern (New York). In your time zone: " + local + ".");
  }

  async function refreshDoom() {
    if (state.section !== "arcade" || state.doomBusy) return;
    state.doomBusy = true;
    try {
      const d = await getJSON(BINANCE + "/ticker/price?symbol=PAXGUSDT");
      const gold = toNum(d?.price);
      if (gold === null) throw new Error("Unexpected data");
      state.goldPrice = gold;
    } catch { state.goldFailed = state.goldPrice === undefined; }
    finally { state.doomBusy = false; renderDoom(); }
  }

  function renderDoom() {
    if (state.section !== "arcade") return;
    const btc = INSTRUMENTS.btc.price, gold = state.goldPrice;
    if (btc === null || gold === undefined) {
      const failed = state.goldFailed;
      setText("doomGap", failed ? "Unavailable" : "Loading…");
      setText("doomLine", failed ? "The price feed couldn't be reached. Trying again in 30 seconds." : "");
      return;
    }
    const supply = btcSupply();
    const btcCap = btc * supply, goldCap = gold * GOLD_TONNES * OZ_PER_TONNE;
    const share = btcCap / goldCap * 100;           // how much of gold's value Bitcoin has reached
    const need = goldCap / supply;                  // Bitcoin price at which the two are equal
    if (share >= 100) {
      setText("doomGap", "0.0% to go");
      setText("doomLine", "It happened: all Bitcoin is worth more than all gold.");
    } else {
      setText("doomGap", (100 - share).toFixed(1) + "% to go");
      setText("doomLine", "Bitcoin would have to multiply " + (goldCap / btcCap).toFixed(1) + " times to catch gold.");
    }
    $("doomFill").style.width = Math.min(100, Math.max(0, share)).toFixed(2) + "%"; // set from script so the page's style rules stay locked down
    setText("doomBarNote", "Bitcoin's total value is " + share.toFixed(1) + "% of gold's.");
    setText("doomBtc", usdBig.format(btcCap));
    setText("doomGold", usdBig.format(goldCap));
    setText("doomNeed", money(need));
    setText("doomSources", "Bitcoin price " + money(btc) + " and gold price " + money(gold) + " per ounce (PAXG, a gold-backed token) from Binance. About " +
      Math.round(supply).toLocaleString("en-US") + " bitcoin exist (estimated from the mining schedule). Gold above ground: " +
      GOLD_TONNES.toLocaleString("en-US") + " tonnes (World Gold Council estimate, September 2026).");
  }

  // ---------- Pages: Liquidity | Asset tracker | Arcade | Projects | Roots Rhinos ----------
  // The site is one long scroll (trail.js). Only the page on screen is switched on; the rest wait, hidden, so their charts and games do no work.

  // Sections that have their own link (#arcade, #projects, #rhinos). The asset tracker uses the asset's name instead (#btc, #fx ...).
  const PLAIN_SECTIONS = ["liquidity", "arcade", "projects", "rhinos"];
  // Old links that now open another section. Root.S (About the builder) moved into Roots Rhinos on 2026-12-23.
  const MOVED = { roots: "rhinos" };

  function setSection(section) {
    if (hasOwn(MOVED, section)) section = MOVED[section];
    state.section = section === "tracker" || section === "none" || PLAIN_SECTIONS.includes(section) ? section : "liquidity";   // "none": between pages, while the rhino walks
    const liq = state.section === "liquidity", arcade = state.section === "arcade", projects = state.section === "projects", rhinos = state.section === "rhinos";
    $("liquidityView").hidden = !liq;
    $("trackerView").hidden = state.section !== "tracker";
    $("arcadeView").hidden = !arcade;
    $("projectsView").hidden = !projects;
    $("rhinosView").hidden = !rhinos;
    document.dispatchEvent(new Event("qsew:section")); // lets the game size itself or pause, and the slideshow start or stop
    if (state.section === "none") return;
    if (liq) { document.title = "Follow the money | QSEW Foundation"; setLiq(state.liq); }
    else if (arcade) { document.title = "Arcade | QSEW Foundation"; renderDoom(); refreshDoom(); refreshPrice("btc"); }
    else if (projects) { document.title = "Projects | QSEW Foundation"; }
    else if (rhinos) { document.title = "Roots Rhinos | QSEW Foundation"; renderTimer(); }
    else { document.title = I().title + " | QSEW Foundation"; if (I().candles.length) renderChart(); } // redraw: the chart can't size itself while hidden
  }

  // Link format: #btc, #fx, #fx-JPY, #crypto-SOL. Anything unknown falls back to Bitcoin.
  function openFromHash(hash) {
    let h = String(hash || "").replace(/^#/, "");
    if (hasOwn(MOVED, h)) { h = MOVED[h]; history.replaceState(null, "", "#" + h); }
    const wantTracker = h !== "" && !PLAIN_SECTIONS.includes(h) && (hasOwn(TABS, h) || hasOwn(INSTRUMENTS, h));
    if (hasOwn(TABS, h)) { state.tab = h; }
    else if (hasOwn(INSTRUMENTS, h)) {
      const tab = Object.keys(TABS).find(k => TABS[k].items.includes(h));
      state.tab = tab; TABS[tab].selected = h;
    } else { state.tab = "btc"; }
    fillPicker(state.tab);
    show();
    setSection(PLAIN_SECTIONS.includes(h) ? h : wantTracker ? "tracker" : "liquidity");
  }

  // trail.js says which page has scrolled into view ("none" between pages). The address keeps up, so a copied link opens the same page.
  document.addEventListener("qsew:page", e => {
    const s = e.detail && e.detail.section;
    if (s !== "none" && s !== "tracker" && !PLAIN_SECTIONS.includes(s)) return;   // only known pages
    if (s === state.section) return;
    if (s !== "none") history.replaceState(null, "", s === "tracker" ? "#" + curKey() : "#" + s);
    setSection(s);
  });
  // A link clicked on the page itself (the jump links, or an address typed by hand): open that page, then ask trail.js to scroll to it.
  window.addEventListener("hashchange", () => { openFromHash(location.hash); document.dispatchEvent(new Event("qsew:jump")); });
  document.querySelectorAll("#liqTabs [role=tab]").forEach(b => b.addEventListener("click", () => setLiq(b.dataset.liq)));
  document.querySelectorAll("#flowPanel .views [role=tab]").forEach(b => b.addEventListener("click", () => { state.flowMode = b.dataset.mode === "price" ? "price" : "flow"; renderFlow(); }));

  document.querySelectorAll("#trackerView .tabs [role=tab]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.asset === state.tab) return;
    state.tab = b.dataset.asset;
    history.replaceState(null, "", "#" + state.tab); // shareable link to this tab
    fillPicker(state.tab);
    show();
  }));

  $("picker").addEventListener("change", e => {
    const key = e.target.value;
    if (!TABS[state.tab].items.includes(key)) return; // only known choices
    TABS[state.tab].selected = key;
    history.replaceState(null, "", "#" + key);
    show();
  });

  document.querySelectorAll("#rangeControls button").forEach(btn => btn.addEventListener("click", () => {
    if (btn.disabled) return;
    I().days = daysOf(btn);
    renderChart();
  }));

  document.querySelectorAll("#flowControls button").forEach(b => b.addEventListener("click", () => { state.flowDays = Number(b.dataset.days); renderFlow(); }));
  wireFlowMap();
  $("flowAll").addEventListener("click", () => { state.flowAll = !state.flowAll; renderFlow(); });

  openFromHash(location.hash);
  setInterval(() => { if (state.section === "liquidity" && state.liq !== "money") refreshPrice(state.liq); }, PRICE_EVERY_MS);
  setInterval(() => { if (state.section === "liquidity" && state.liq === "money" && state.flowMode === "flow" && isLive() && !document.hidden && state.flow) { state.liveFailed = false; loadFlowLive(); } }, LIVE_EVERY_MS);
  setInterval(renderTimer, 1000); // only does anything while the Roots Rhinos page is showing
  setInterval(() => { if (state.section === "arcade") { refreshDoom(); refreshPrice("btc"); } }, PRICE_EVERY_MS);
  setInterval(() => refreshPrice(), PRICE_EVERY_MS);   // only does anything on live (Binance) tabs
  setInterval(() => refreshHistory(), HISTORY_EVERY_MS);
})();
