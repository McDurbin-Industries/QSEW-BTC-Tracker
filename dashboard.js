(() => {
  "use strict";

  // Public market-data host. Read-only: no account, keys, or trading.
  const API = "https://data-api.binance.vision/api/v3";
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
      symbol: "BTCUSDT", name: "Bitcoin", short: "Bitcoin", title: "Bitcoin (BTC)",
      source: "Prices come from Binance public market data (BTC/USDT).",
      notice: null
    },
    nvda: {
      symbol: "NVDABUSDT", name: "NVIDIA (token)", short: "NVIDIA token", title: "NVIDIA token (NVDAB)",
      source: "Prices come from Binance public market data (NVDAB/USDT).",
      notice: "This is the price of NVDAB, a token on Binance that tracks NVIDIA shares (NASDAQ: NVDA). It trades around the clock and can differ from the official NVIDIA share price, especially when the stock market is closed. It started trading in June 2026, so there is less history than for Bitcoin."
    },
    antb: {
      symbol: "ANTBUSDT", name: "Anthropic (token)", short: "Anthropic token", title: "Anthropic token (ANTB)",
      source: "Prices come from Binance public market data (ANTB/USDT).",
      notice: "This is the price of ANTB, a token on Binance that tracks Anthropic shares (NASDAQ: ANT). It trades around the clock and can differ from the official Anthropic share price, especially when the stock market is closed. Anthropic started trading on Nasdaq on November 19, 2026, so most sections need more history before they can show anything."
    }
  };
  for (const a of Object.values(ASSETS)) Object.assign(a, { price: null, candles: [], days: 365, priceBusy: false, historyBusy: false });

  const $ = id => document.getElementById(id);
  const state = { active: "btc", chart: null, levels: [] };
  const A = () => ASSETS[state.active];

  const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = v => (Math.abs(v) >= 1000 ? usd0 : usd2).format(v); // cents matter for a $200 share, not a $90,000 coin
  const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const monthFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  // Short axis labels so they don't overlap on a phone: "Mar 7" for short views, "Mar '26" for long ones.
  const axisLabel = (t, short) => short ? shortDay.format(new Date(t)) : shortMonth.format(new Date(t)) + " '" + String(new Date(t).getUTCFullYear()).slice(2);

  const pct = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1) + "%";
  const toNum = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
  const toneOf = n => (n > 0 ? "up" : n < 0 ? "down" : undefined);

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

  async function getJSON(path) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(API + path, { cache: "no-store", signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- Live price ----------

  async function refreshPrice(key = state.active) {
    const a = ASSETS[key];
    if (a.priceBusy) return; // never stack requests
    a.priceBusy = true;
    try {
      const d = await getJSON("/ticker/24hr?symbol=" + a.symbol);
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

  function renderPrice() {
    const a = A();
    if (a.price === null) {
      setText("price", "Loading…"); setText("change24h", ""); setText("updatedAt", "");
      setText("high24h", "—"); setText("low24h", "—"); setStatus(true, "Loading…");
      return;
    }
    setText("price", usd2.format(a.price));
    setText("change24h", pct(a.change24) + " in the last 24 hours", toneOf(a.change24));
    setText("high24h", money(a.high24));
    setText("low24h", money(a.low24));
    setText("updatedAt", "Last updated " + a.updated.toLocaleTimeString());
    setStatus(true, "Live");
  }

  // ---------- Daily history ----------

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
      const batch = parseCandles(await getJSON("/klines?symbol=" + symbol + "&interval=1d&limit=1000&startTime=" + start));
      all = mergeCandles(all, batch);
      if (batch.length < 1000) break;
      start = batch[batch.length - 1].t + DAY_MS;
    }
    return all;
  }

  async function refreshHistory(key = state.active) {
    const a = ASSETS[key];
    if (a.historyBusy) return;
    a.historyBusy = true;
    try {
      const fresh = a.candles.length
        ? parseCandles(await getJSON("/klines?symbol=" + a.symbol + "&interval=1d&limit=3"))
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

  // ---------- Calculations (all from daily spot prices) ----------

  const completed = () => A().candles.slice(0, -1); // drop today's unfinished candle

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
    for (let i = 0; i + n < c.length; i++) ratios.push(c[i + n].close / c[i].close);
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
    setText("fromHigh1y", pct((p - high) / high * 100) + " from there to now" + since);
    setText("fromLow1y", pct((p - low) / low * 100) + " from there to now" + since);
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
    if (piv) {
      levels.push({ name: "Resistance 2", short: "R2", price: piv.R2, kind: "res", basis: "Monthly pivot" });
      levels.push({ name: "Resistance 1", short: "R1", price: piv.R1, kind: "res", basis: "Monthly pivot" });
      levels.push({ name: "Pivot (middle)", short: "P", price: piv.P, kind: "pivot", basis: "Monthly pivot" });
      levels.push({ name: "Support 1", short: "S1", price: piv.S1, kind: "sup", basis: "Monthly pivot" });
      levels.push({ name: "Support 2", short: "S2", price: piv.S2, kind: "sup", basis: "Monthly pivot" });
      $("pivotNote").textContent = "Monthly pivots use the high, low and close of " + piv.month + ". They update on the 1st of each month.";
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
      addRow(tbody, [l.name, money(l.price), l.basis, pct((l.price - p) / p * 100)]); // no colour: red/green here is kept for resistance/support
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

  function renderChart() {
    const a = A();
    if (!a.candles.length) return;
    if (!window.Chart) {
      $("chartNote").textContent = "The chart couldn't load. The numbers on this page are still current.";
      return;
    }
    updateRangeButtons();
    const pts = a.days === "all" ? a.candles : a.candles.slice(-(a.days + 1));
    const spanDays = pts.length - 1;
    const useLog = spanDays > 365; // equal steps for equal % moves on long views
    const shortView = spanDays <= 90;
    const narrow = window.innerWidth < 650;
    if (state.chart) state.chart.destroy(); // the scale type can change, so rebuild
    const grid = "#243249", tick = "#a8b5c8";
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
          tooltip: { displayColors: false, titleFont: { size: 13 }, bodyFont: { size: 15, weight: "bold" }, padding: 10, callbacks: { title: items => dayFmt.format(new Date(Number(items[0].label))), label: ctx => "Close " + money(ctx.parsed.y) } }
        },
        scales: {
          x: { ticks: { color: tick, maxTicksLimit: narrow ? 4 : 6, maxRotation: 0, autoSkipPadding: 12, font: { size: 12 }, callback(v) { return axisLabel(Number(this.getLabelForValue(v)), shortView); } }, grid: { color: grid } },
          y: { type: useLog ? "logarithmic" : "linear", position: "left", ticks: { color: tick, maxTicksLimit: 7, font: { size: 12 }, callback: v => money(v) }, grid: { color: grid } }
        }
      }
    });
    $("chartNote").textContent = (useLog ? "Long views use a log scale: each step up the side is the same percentage change. " : "") +
      "History starts " + dayFmt.format(new Date(a.candles[0].t)) + ". The last point is today and changes until the day ends (midnight UTC).";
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
    document.title = a.title + " | QSEW Foundation"; // browser tab shows the asset being tracked
    setText("subtitle", "The current " + a.short + " price, updated every 30 seconds.");
    setText("priceLabel", a.name + " price now");
    setText("sourceNote", a.source);
    $("assetNotice").hidden = !a.notice;
    $("assetNotice").textContent = a.notice || "";
    state.levels = [];
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    clearSections();
    renderPrice();
    if (a.candles.length) { renderAll(); renderChart(); }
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
  setInterval(() => refreshPrice(), PRICE_EVERY_MS);
  setInterval(() => refreshHistory(), HISTORY_EVERY_MS);
})();
