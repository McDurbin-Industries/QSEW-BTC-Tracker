(() => {
  "use strict";

  // Public data sources. Read-only: no accounts, keys, or trading.
  const BINANCE = "https://data-api.binance.vision/api/v3";
  const FRANKFURTER = "https://api.frankfurter.dev/v2";
  const OIL_FILE = "./data/oil.json"; // written once a day by the site's GitHub job from EIA (US government) files
  const DAY_MS = 86_400_000;
  const HISTORY_START_MS = Date.UTC(2017, 7, 17); // ask from here; Binance returns each pair from its first trading day
  const PRICE_EVERY_MS = 30_000;
  const HISTORY_EVERY_MS = 5 * 60_000;
  const TIMEOUT_MS = 10_000;
  const SWING_WINDOW = 30;            // a turning point is the highest/lowest price within 30 days on each side
  const RANGE_DAYS = [7, 30, 90];     // horizons for the "past results" table
  const MIN_SEPARATE_PERIODS = 20;    // only show a horizon if history holds at least 20 non-overlapping periods of it
  const LOW_PCT = 0.10, HIGH_PCT = 0.90; // 8 in 10 past periods ended between these

  const ASSETS = {
    btc: {
      type: "binance", symbol: "BTCUSDT", name: "Bitcoin", short: "Bitcoin", title: "Bitcoin (BTC)",
      source: "Prices come from Binance public market data (BTC/USDT).", notice: null
    },
    nvda: {
      type: "binance", symbol: "NVDABUSDT", name: "NVIDIA (token)", short: "NVIDIA token", title: "NVIDIA token (NVDAB)",
      source: "Prices come from Binance public market data (NVDAB/USDT).",
      notice: "This is the price of NVDAB, a token on Binance that tracks NVIDIA shares (NASDAQ: NVDA). It trades around the clock and can differ from the official NVIDIA share price, especially when the stock market is closed. It started trading in June 2026, so there is less history than for Bitcoin."
    },
    antb: {
      type: "binance", symbol: "ANTBUSDT", name: "Anthropic (token)", short: "Anthropic token", title: "Anthropic token (ANTB)",
      source: "Prices come from Binance public market data (ANTB/USDT).",
      notice: "This is the price of ANTB, a token on Binance that tracks Anthropic shares (NASDAQ: ANT). It trades around the clock and can differ from the official Anthropic share price, especially when the stock market is closed. Anthropic started trading on Nasdaq on November 19, 2026, so most sections need more history before they can show anything."
    },
    wti: {
      type: "oil", series: "wti", name: "WTI crude oil", short: "WTI crude oil", title: "Crude oil (WTI)",
      source: "Oil and gas prices come from the U.S. Energy Information Administration (EIA), a U.S. government agency. Public domain.",
      notice: "WTI (West Texas Intermediate) is the main US crude oil price, in US dollars per barrel, at Cushing, Oklahoma. The EIA publishes one closing price per trading day, usually a day or two late. On weekends and holidays the last price carries forward. No highs or lows within the day are published, so the price levels use daily closing prices only."
    },
    brent: {
      type: "oil", series: "brent", name: "Brent crude oil", short: "Brent crude oil", title: "Crude oil (Brent)",
      source: "Oil and gas prices come from the U.S. Energy Information Administration (EIA), a U.S. government agency. Public domain.",
      notice: "Brent is the main international crude oil price, from the North Sea, in US dollars per barrel. The EIA publishes one closing price per trading day, usually a day or two late. On weekends and holidays the last price carries forward. No highs or lows within the day are published, so the price levels use daily closing prices only."
    },
    fx: { type: "fx", title: "World currencies", short: "world currency" }
  };
  for (const a of Object.values(ASSETS)) Object.assign(a, { price: null, candles: [], days: 365, priceBusy: false, historyBusy: false });

  // Groups come from the owner's chosen lists. "Hub" = home of a financial centre they named.
  const CURRENCIES = [
    ["USD", "US dollar", "United States", ["SDR", "G7", "Hub: New York"]],
    ["EUR", "Euro", "Euro area", ["SDR", "G7", "Hub: Frankfurt, Luxembourg, Amsterdam"]],
    ["CNY", "Chinese yuan", "China", ["SDR", "BRICS", "Hub: Shanghai"]],
    ["JPY", "Japanese yen", "Japan", ["SDR", "G7"]],
    ["GBP", "British pound", "United Kingdom", ["SDR", "G7", "Hub: London"]],
    ["CAD", "Canadian dollar", "Canada", ["G7"]],
    ["BRL", "Brazilian real", "Brazil", ["BRICS", "G20-EM", "Hub: São Paulo"]],
    ["RUB", "Russian ruble", "Russia", ["BRICS", "Hub: Moscow, St Petersburg"]],
    ["INR", "Indian rupee", "India", ["BRICS", "G20-EM"]],
    ["ZAR", "South African rand", "South Africa", ["BRICS", "G20-EM", "Hub: Johannesburg, Cape Town"]],
    ["SAR", "Saudi riyal", "Saudi Arabia", ["BRICS (status disputed)", "G20-EM", "Hub: Riyadh"]],
    ["AED", "UAE dirham", "United Arab Emirates", ["BRICS", "Hub: Dubai, Abu Dhabi"]],
    ["EGP", "Egyptian pound", "Egypt", ["BRICS"]],
    ["ETB", "Ethiopian birr", "Ethiopia", ["BRICS"]],
    ["IRR", "Iranian rial", "Iran", ["BRICS"]],
    ["IDR", "Indonesian rupiah", "Indonesia", ["BRICS", "G20-EM"]],
    ["MXN", "Mexican peso", "Mexico", ["G20-EM"]],
    ["TRY", "Turkish lira", "Turkey", ["G20-EM"]],
    ["ARS", "Argentine peso", "Argentina", ["G20-EM"]],
    ["KRW", "South Korean won", "South Korea", ["G20-EM"]],
    ["HKD", "Hong Kong dollar", "Hong Kong", ["Hub: Hong Kong"]],
    ["SGD", "Singapore dollar", "Singapore", ["Hub: Singapore"]],
    ["CHF", "Swiss franc", "Switzerland", ["Hub: Zurich, Geneva"]],
    ["ILS", "Israeli shekel", "Israel", ["Hub: Tel Aviv"]],
    ["MAD", "Moroccan dirham", "Morocco", ["Hub: Casablanca"]],
    ["RWF", "Rwandan franc", "Rwanda", ["Hub: Kigali"]],
    ["KES", "Kenyan shilling", "Kenya", ["Hub: Nairobi"]],
    ["NGN", "Nigerian naira", "Nigeria", ["Hub: Lagos"]],
    ["CLP", "Chilean peso", "Chile", ["Hub: Santiago"]],
    ["COP", "Colombian peso", "Colombia", ["Hub: Bogotá"]],
    ["KZT", "Kazakhstani tenge", "Kazakhstan", ["Hub: Astana"]]
  ];
  const CRYPTO = [["BTCUSDT", "Bitcoin (BTC)"], ["ETHUSDT", "Ether (ETH)"], ["BNBUSDT", "BNB"], ["XRPUSDT", "XRP"], ["SOLUSDT", "Solana (SOL)"]];

  const $ = id => document.getElementById(id);
  const state = { active: "btc", chart: null, levels: [], oil: null, oilBusy: false, fx: null, fxBusy: false, fxSelected: "EUR", fxChart: null, cryptoBusy: false };
  const A = () => ASSETS[state.active];

  const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = v => (Math.abs(v) >= 1000 ? usd0 : usd2).format(v); // cents matter for a $60 barrel, not a $90,000 coin
  const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const monthFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  // Short axis labels so they don't overlap on a phone: "Mar 7" for short views, "Mar '26" for long ones.
  const axisLabel = (t, short) => short ? shortDay.format(new Date(t)) : shortMonth.format(new Date(t)) + " '" + String(new Date(t).getUTCFullYear()).slice(2);
  // Currency amounts span 0.0001 to 100,000+, so keep about 5 significant figures.
  const rateFmt = v => v.toLocaleString("en-US", v >= 100 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 5 });

  const pct = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1) + "%";
  const toNum = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
  const toneOf = n => (n > 0 ? "up" : n < 0 ? "down" : undefined);
  const dayMs = iso => { // "YYYY-MM-DD" -> UTC midnight, or NaN if malformed
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
    return Date.parse(iso + "T00:00:00Z");
  };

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

  // ---------- Live price (Binance) ----------

  async function refreshPrice(key = state.active) {
    const a = ASSETS[key];
    if (a.type !== "binance" || a.priceBusy) return; // never stack requests
    a.priceBusy = true;
    try {
      const d = await getJSON(BINANCE + "/ticker/24hr?symbol=" + a.symbol);
      const price = toNum(d.lastPrice), high = toNum(d.highPrice), low = toNum(d.lowPrice);
      const change = Number(d.priceChangePercent);
      if (price === null || high === null || low === null || !Number.isFinite(change)) throw new Error("Unexpected data");
      Object.assign(a, { price, high24: high, low24: low, change24: change, updated: new Date() });
      if (key === state.active) { renderPrice(); renderAll(); } // ignore answers for a tab no longer showing
    } catch {
      if (key !== state.active) return;
      setStatus(false, "Price unavailable");
      if (a.price === null) setText("price", "Unavailable"); // never leave "Loading…" up forever
      setText("change24h", "We couldn't reach the price feed. Trying again in 30 seconds.");
    } finally {
      a.priceBusy = false;
    }
  }

  // ---------- Daily history (Binance) ----------

  // One candle per UTC day: [openTime, open, high, low, close, ...]. The newest one is today (not finished).
  function parseCandles(rows) {
    if (!Array.isArray(rows)) throw new Error("Unexpected data");
    return rows.map(r => {
      const t = Number(r?.[0]), high = toNum(r?.[2]), low = toNum(r?.[3]), close = toNum(r?.[4]);
      if (!Number.isFinite(t) || high === null || low === null || close === null) throw new Error("Unexpected data");
      return { t, high, low, close };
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

  async function refreshHistory(key = state.active) {
    const a = ASSETS[key];
    if (a.type !== "binance" || a.historyBusy) return;
    a.historyBusy = true;
    try {
      const fresh = a.candles.length
        ? parseCandles(await getJSON(BINANCE + "/klines?symbol=" + a.symbol + "&interval=1d&limit=3"))
        : await loadFullHistory(a.symbol);
      const merged = mergeCandles(a.candles, fresh);
      if (merged.length < 2) throw new Error("Not enough data");
      a.candles = merged;
      if (key === state.active) { renderAll(); renderChart(); }
    } catch {
      if (key === state.active) $("chartNote").textContent = "Price history is unavailable right now. Trying again in 5 minutes.";
    } finally {
      a.historyBusy = false;
    }
  }

  // ---------- Oil (EIA file published with the site) ----------

  // Points arrive as [["YYYY-MM-DD", value], ...] on trading days only. WTI briefly went below zero in April 2020,
  // so negative prices are valid here. Weekends and holidays are filled with the last price so "N days" means calendar days.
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
    for (let i = 0; i < actual.length; i++) {
      const cur = actual[i], next = actual[i + 1];
      const end = next ? next.t : cur.t + DAY_MS;
      for (let t = cur.t; t < end; t += DAY_MS) candles.push({ t, high: cur.v, low: cur.v, close: cur.v });
    }
    return candles;
  }

  async function loadOil(key) {
    if (state.oilBusy) return;
    state.oilBusy = true;
    try {
      if (!state.oil) {
        const d = await getJSON(OIL_FILE);
        state.oil = {
          generated: d.generated,
          wti: parseSeries(d?.series?.wti?.points),
          brent: parseSeries(d?.series?.brent?.points),
          gas: parseSeries(d?.series?.gasoline?.points)
        };
      }
      for (const k of ["wti", "brent"]) {
        const a = ASSETS[k], actual = state.oil[a.series];
        const last = actual[actual.length - 1], prev = actual[actual.length - 2];
        a.actual = actual;
        a.candles = fillCalendarDays(actual);
        Object.assign(a, { price: last.v, priceDate: last.t, change24: prev.v !== 0 ? (last.v - prev.v) / Math.abs(prev.v) * 100 : 0 });
      }
      if (key === state.active) { renderPrice(); renderAll(); renderChart(); }
    } catch {
      if (key !== state.active) return;
      setStatus(false, "Data unavailable");
      setText("price", "Unavailable");
      setText("change24h", "The oil price file couldn't be loaded. It is updated once a day.");
      $("chartNote").textContent = "Oil price history is unavailable right now.";
    } finally {
      state.oilBusy = false;
    }
  }

  // ---------- Price card ----------

  function renderPrice() {
    const a = A();
    const isOil = a.type === "oil";
    setText("high24Label", isOil ? "US gas price (weekly)" : "Highest in last 24 hours");
    setText("low24Label", isOil ? "Gas price vs week before" : "Lowest in last 24 hours");
    setText("high24Note", ""); setText("low24Note", "");
    if (a.price === null) {
      setText("price", "Loading…"); setText("change24h", ""); setText("updatedAt", "");
      setText("high24h", "—"); setText("low24h", "—"); setStatus(true, "Loading…");
      return;
    }
    if (isOil) {
      setText("price", usd2.format(a.price) + " per barrel");
      setText("change24h", pct(a.change24) + " since the previous trading day", toneOf(a.change24));
      setText("updatedAt", "Latest EIA closing price: " + dayFmt.format(new Date(a.priceDate)));
      const g = state.oil.gas, gl = g[g.length - 1], gp = g[g.length - 2];
      const gch = (gl.v - gp.v) / gp.v * 100;
      setText("high24h", usd2.format(gl.v) + " / gal");
      setText("high24Note", "US average, regular, week of " + dayFmt.format(new Date(gl.t)));
      setText("low24h", pct(gch), toneOf(gch));
      setText("low24Note", "Week of " + dayFmt.format(new Date(gp.t)) + ": " + usd2.format(gp.v));
      setStatus(true, "Updated daily");
      return;
    }
    setText("price", usd2.format(a.price));
    setText("change24h", pct(a.change24) + " in the last 24 hours", toneOf(a.change24));
    setText("high24h", money(a.high24));
    setText("low24h", money(a.low24));
    setText("updatedAt", "Last updated " + a.updated.toLocaleTimeString());
    setStatus(true, "Live");
  }

  // ---------- Calculations (all from daily prices) ----------

  // Binance's newest candle is today and not finished; oil files only hold finished days.
  const completed = () => (A().type === "binance" ? A().candles.slice(0, -1) : A().candles);

  function closeDaysAgo(n) {
    const c = A().candles, i = c.length - 1 - n;
    return i >= 0 ? c[i].close : null;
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
    for (let i = w; i < c.length - w; i++) {
      let isHigh = true, isLow = true;
      for (let j = i - w; j <= i + w && (isHigh || isLow); j++) {
        if (c[j].high > c[i].high) isHigh = false;
        if (c[j].low < c[i].low) isLow = false;
      }
      if (isHigh && c[i].high > price && (above === null || c[i].high < above.price)) above = { price: c[i].high, t: c[i].t };
      if (isLow && c[i].low < price && (below === null || c[i].low > below.price)) below = { price: c[i].low, t: c[i].t };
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
    for (let i = 0; i + n < c.length; i++) {
      if (c[i].close > 0 && c[i + n].close > 0) ratios.push(c[i + n].close / c[i].close); // a % change from a price at or below zero has no meaning
    }
    if (ratios.length < 2) return null;
    ratios.sort((x, y) => x - y);
    const up = ratios.filter(r => r > 1).length / ratios.length;
    return { low: price * quantile(ratios, LOW_PCT), mid: price * quantile(ratios, 0.5), high: price * quantile(ratios, HIGH_PCT), up };
  }

  // ---------- Rendering ----------

  function renderAll() {
    const a = A();
    if (a.price === null || a.candles.length < 2) return;
    renderStats(a.price);
    renderLevels(a.price);
    renderRanges(a.price);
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
    const c = A().candles, year = c.slice(-365);
    const fullYear = c.length >= 365;
    const since = fullYear ? "" : " (since " + dayFmt.format(new Date(c[0].t)) + ")";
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
      if (cells.length === 1) td.colSpan = 7;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
    return tr;
  }

  function renderLevels(p) {
    const levels = [];
    const piv = monthlyPivots();
    const closesOnly = A().type === "oil" ? " Oil has no published daily highs and lows, so these use daily closing prices." : "";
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
    if (tp.above) levels.push({ name: "Last peak above", short: "Peak", price: tp.above.price, kind: "res", basis: "Turning point, " + dayFmt.format(new Date(tp.above.t)) });
    if (tp.below) levels.push({ name: "Last low below", short: "Low", price: tp.below.price, kind: "sup", basis: "Turning point, " + dayFmt.format(new Date(tp.below.t)) });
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
    $("rangeNote").textContent = "Based on every past 7-, 30- and 90-day stretch since " + dayFmt.format(new Date(A().candles[0].t)) +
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
        ctx.fillStyle = "rgba(8,13,24,.85)";
        ctx.fillRect(area.right - w, py - 8, w, 16);
        ctx.fillStyle = colors[l.kind];
        ctx.fillText(text, area.right - w + 4, py);
      }
      const price = A().price; // today's price line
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
    const a = A(), available = a.candles.length - 1, buttons = [...document.querySelectorAll("#rangeControls button")];
    for (const b of buttons) b.disabled = daysOf(b) !== "all" && daysOf(b) > available;
    if (!buttons.some(b => !b.disabled && daysOf(b) === a.days)) a.days = "all";
    for (const b of buttons) {
      const on = daysOf(b) === a.days;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    }
  }

  const gridColor = "#243249", tickColor = "#a8b5c8";

  function renderChart() {
    const a = A();
    if (a.type === "fx" || !a.candles.length) return;
    if (!window.Chart) {
      $("chartNote").textContent = "The chart couldn't load. The numbers on this page are still current.";
      return;
    }
    updateRangeButtons();
    const pts = a.days === "all" ? a.candles : a.candles.slice(-(a.days + 1));
    const spanDays = pts.length - 1;
    const hasNonPositive = pts.some(x => x.close <= 0);
    const useLog = spanDays > 365 && !hasNonPositive; // equal steps for equal % moves on long views; impossible with prices at or below zero
    const shortView = spanDays <= 90;
    const narrow = window.innerWidth < 650;
    if (state.chart) state.chart.destroy(); // the scale type can change, so rebuild
    const unit = a.type === "oil" ? " per barrel" : "";
    state.chart = new window.Chart($("priceChart"), {
      type: "line",
      data: {
        labels: pts.map(x => x.t),
        datasets: [{ label: "Daily close", data: pts.map(x => x.close), borderColor: "#e8eef8", backgroundColor: "#e8eef8", borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, tension: 0 }]
      },
      plugins: [levelLines, crosshair],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { right: 4 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, titleFont: { size: 13 }, bodyFont: { size: 15, weight: "bold" }, padding: 10, callbacks: { title: items => dayFmt.format(new Date(Number(items[0].label))), label: ctx => "Close " + money(ctx.parsed.y) + unit } }
        },
        scales: {
          x: { ticks: { color: tickColor, maxTicksLimit: narrow ? 4 : 6, maxRotation: 0, autoSkipPadding: 12, font: { size: 12 }, callback(v) { return axisLabel(Number(this.getLabelForValue(v)), shortView); } }, grid: { color: gridColor } },
          y: { type: useLog ? "logarithmic" : "linear", position: "left", ticks: { color: tickColor, maxTicksLimit: 7, font: { size: 12 }, callback: v => money(v) }, grid: { color: gridColor } }
        }
      }
    });
    $("chartNote").textContent = (useLog ? "Long views use a log scale: each step up the side is the same percentage change. " : "") +
      (spanDays > 365 && hasNonPositive ? "This view includes a price at or below zero (April 2020), so it can't use a log scale. " : "") +
      "History starts " + dayFmt.format(new Date(a.candles[0].t)) + "." +
      (a.type === "binance" ? " The last point is today and changes until the day ends (midnight UTC)." : "");
  }

  // ---------- Currencies (Frankfurter) and major crypto (Binance) ----------

  // Latest rate on or before a given day. rows are sorted by date.
  function rateOnOrBefore(rows, t) {
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].t <= t) return rows[i];
    return null;
  }

  async function loadFx() {
    if (state.fxBusy || state.fx) { if (state.fx) renderFx(); return; }
    state.fxBusy = true;
    try {
      const from = new Date(Date.now() - 372 * DAY_MS).toISOString().slice(0, 10); // a year plus a week, so "1 year ago" lands on a business day
      const quotes = CURRENCIES.map(c => c[0]).filter(c => c !== "USD").join(",");
      const rows = await getJSON(FRANKFURTER + "/rates?base=USD&quotes=" + quotes + "&from=" + from);
      if (!Array.isArray(rows)) throw new Error("Unexpected data");
      const byCode = new Map();
      for (const r of rows) {
        const t = dayMs(r?.date), rate = toNum(r?.rate);
        if (r?.base !== "USD" || typeof r?.quote !== "string" || !Number.isFinite(t) || rate === null) continue; // skip anything malformed
        if (!byCode.has(r.quote)) byCode.set(r.quote, []);
        byCode.get(r.quote).push({ t, rate });
      }
      for (const list of byCode.values()) list.sort((x, y) => x.t - y.t);
      state.fx = byCode;
      if (state.active === "fx") renderFx();
    } catch {
      if (state.active !== "fx") return;
      const tb = $("fxBody"); tb.replaceChildren();
      addRow(tb, ["Currency rates are unavailable right now. Please try again later."]);
      setStatus(false, "Rates unavailable");
    } finally {
      state.fxBusy = false;
    }
  }

  // "Change vs dollar": how much the currency's value in dollars moved. If 1 USD bought 100 then and 110 now, the currency lost about 9.1%.
  const strengthChange = (thenRate, nowRate) => (thenRate / nowRate - 1) * 100;

  function renderFx() {
    const tb = $("fxBody");
    tb.replaceChildren();
    let latestDate = 0;
    for (const [code, name, area, groups] of CURRENCIES) {
      const tr = document.createElement("tr");
      const first = document.createElement("td");
      const strong = document.createElement("b"); strong.textContent = code + " · " + name;
      const sub = document.createElement("span"); sub.className = "muted small"; sub.textContent = area;
      const tags = document.createElement("div"); tags.className = "tags";
      for (const g of groups) { const s = document.createElement("span"); s.className = "tag"; s.textContent = g; tags.appendChild(s); }
      first.append(strong, sub, tags); // groups sit under the name so the numbers stay on screen on a phone
      tr.append(first);
      const cell = (text, tone) => { const td = document.createElement("td"); td.textContent = text; if (tone) td.className = tone; tr.appendChild(td); };

      if (code === "USD") {
        cell("1 (base)"); cell("—"); cell("—"); cell("—"); cell("Base");
      } else {
        const list = state.fx.get(code);
        if (!list || list.length < 2) {
          cell("No daily rate available"); cell("—"); cell("—"); cell("—"); cell("—");
        } else {
          const last = list[list.length - 1], prev = list[list.length - 2];
          const m30 = rateOnOrBefore(list, last.t - 30 * DAY_MS), y1 = rateOnOrBefore(list, last.t - 365 * DAY_MS);
          latestDate = Math.max(latestDate, last.t);
          cell(rateFmt(last.rate) + " " + code);
          const d1 = strengthChange(prev.rate, last.rate); cell(pct(d1), toneOf(d1));
          if (m30) { const c = strengthChange(m30.rate, last.rate); cell(pct(c), toneOf(c)); } else cell("—");
          if (y1) { const c = strengthChange(y1.rate, last.rate); cell(pct(c), toneOf(c)); } else cell("—");
          cell(dayFmt.format(new Date(last.t)));
          tr.tabIndex = 0;
          tr.setAttribute("aria-label", "Show chart for " + name);
          const pick = () => { state.fxSelected = code; renderFx(); };
          tr.addEventListener("click", pick);
          tr.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
          if (code === state.fxSelected) tr.classList.add("selected");
        }
      }
      tb.appendChild(tr);
    }
    setStatus(true, latestDate ? "Rates of " + dayFmt.format(new Date(latestDate)) : "Updated daily");
    renderFxChart();
  }

  function renderFxChart() {
    const code = state.fxSelected, list = state.fx?.get(code), meta = CURRENCIES.find(c => c[0] === code);
    if (!list || !meta || !window.Chart) return;
    setText("fxChartTitle", meta[1] + ": 1 US dollar buys, last year");
    if (state.fxChart) state.fxChart.destroy();
    const narrow = window.innerWidth < 650;
    state.fxChart = new window.Chart($("fxChart"), {
      type: "line",
      data: { labels: list.map(x => x.t), datasets: [{ data: list.map(x => x.rate), borderColor: "#e8eef8", borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0 }] },
      plugins: [crosshair],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { title: items => dayFmt.format(new Date(Number(items[0].label))), label: ctx => "1 USD = " + rateFmt(ctx.parsed.y) + " " + code } } },
        scales: {
          x: { ticks: { color: tickColor, maxTicksLimit: narrow ? 4 : 6, maxRotation: 0, callback(v) { return axisLabel(Number(this.getLabelForValue(v)), false); } }, grid: { color: gridColor } },
          y: { ticks: { color: tickColor, maxTicksLimit: 6, callback: v => rateFmt(v) }, grid: { color: gridColor } }
        }
      }
    });
  }

  async function loadCrypto() {
    if (state.cryptoBusy) return;
    state.cryptoBusy = true;
    try {
      const symbols = encodeURIComponent(JSON.stringify(CRYPTO.map(c => c[0])));
      const rows = await getJSON(BINANCE + "/ticker/24hr?symbols=" + symbols);
      if (!Array.isArray(rows)) throw new Error("Unexpected data");
      const bySym = new Map(rows.map(r => [r?.symbol, r]));
      if (state.active !== "fx") return;
      const tb = $("cryptoBody"); tb.replaceChildren();
      for (const [sym, name] of CRYPTO) {
        const r = bySym.get(sym), price = toNum(r?.lastPrice), ch = Number(r?.priceChangePercent);
        const tr = addRow(tb, [name, price === null ? "—" : money(price), Number.isFinite(ch) ? pct(ch) : "—"]);
        if (Number.isFinite(ch) && toneOf(ch)) tr.lastChild.className = toneOf(ch);
      }
      setText("cryptoNote", "Last updated " + new Date().toLocaleTimeString() + ". Refreshes every 30 seconds.");
    } catch {
      if (state.active === "fx") setText("cryptoNote", "Crypto prices are unavailable right now. Trying again in 30 seconds.");
    } finally {
      state.cryptoBusy = false;
    }
  }

  // ---------- Tabs ----------

  function clearSections() {
    for (const id of ["levelsBody", "rangeBody"]) { const tb = $(id); tb.replaceChildren(); addRow(tb, ["Loading…"]); }
    for (const id of ["change7d", "change30d", "change1y", "high1y", "low1y"]) setText(id, "—");
    for (const id of ["fromHigh1y", "fromLow1y", "pivotNote", "rangeNote"]) setText(id, "");
    $("chartNote").textContent = "Loading price history…";
  }

  function showAsset(key) {
    if (!Object.hasOwn(ASSETS, key)) key = "btc"; // only known tabs; ignore anything else in the link
    state.active = key;
    const a = A();
    document.querySelectorAll(".tabs [role=tab]").forEach(t => t.setAttribute("aria-selected", String(t.dataset.asset === key)));
    setText("assetTitle", a.title);
    document.title = a.title + " | QSEW Foundation"; // browser tab shows what is being tracked
    const isFx = a.type === "fx";
    $("assetView").hidden = isFx;
    $("fxView").hidden = !isFx;
    $("usdtNote").hidden = a.type === "oil";
    state.levels = [];
    if (state.chart) { state.chart.destroy(); state.chart = null; }

    if (isFx) {
      setText("subtitle", "Official daily exchange rates for major and rising currencies, plus live prices for major crypto.");
      setText("sourceNote", "Currency rates: Frankfurter (frankfurter.dev), from central-bank reference rates. Crypto: Binance public market data.");
      $("assetNotice").hidden = true;
      setStatus(true, "Loading…");
      loadFx();
      loadCrypto();
      return;
    }

    setText("subtitle", a.type === "oil"
      ? "The latest " + a.short + " price, updated once a day from US government data."
      : "The current " + a.short + " price, updated every 30 seconds.");
    setText("priceLabel", a.type === "oil" ? a.name + " price (latest close)" : a.name + " price now");
    setText("sourceNote", a.source);
    $("assetNotice").hidden = !a.notice;
    $("assetNotice").textContent = a.notice || "";
    clearSections();
    renderPrice();
    if (a.candles.length) { renderAll(); renderChart(); }
    if (a.type === "oil") { loadOil(key); return; }
    refreshPrice(key);
    refreshHistory(key);
  }

  document.querySelectorAll(".tabs [role=tab]").forEach(t => t.addEventListener("click", () => {
    if (t.dataset.asset === state.active) return;
    history.replaceState(null, "", "#" + t.dataset.asset); // shareable link to this tab
    showAsset(t.dataset.asset);
  }));

  document.querySelectorAll("#rangeControls button").forEach(btn => btn.addEventListener("click", () => {
    if (btn.disabled) return;
    A().days = daysOf(btn);
    renderChart();
  }));

  showAsset(location.hash.slice(1));
  setInterval(() => { if (A().type === "fx") loadCrypto(); else refreshPrice(); }, PRICE_EVERY_MS);
  setInterval(() => refreshHistory(), HISTORY_EVERY_MS);
})();
