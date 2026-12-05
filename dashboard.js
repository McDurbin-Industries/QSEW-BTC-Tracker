(() => {
  "use strict";

  // Public market-data host. Read-only: no account, keys, or trading.
  const API = "https://data-api.binance.vision/api/v3";
  const SYMBOL = "BTCUSDT";
  const FIRST_DAY_MS = Date.UTC(2017, 7, 17); // first day of Binance BTC/USDT history
  const DAY_MS = 86_400_000;
  const PRICE_EVERY_MS = 30_000;
  const HISTORY_EVERY_MS = 5 * 60_000;
  const TIMEOUT_MS = 10_000;
  const SWING_WINDOW = 30;            // a turning point is the highest/lowest price within 30 days on each side
  const RANGE_DAYS = [7, 30, 90];     // horizons for the "past results" range table
  const LOW_PCT = 0.10, HIGH_PCT = 0.90; // 8 in 10 past periods ended between these

  const $ = id => document.getElementById(id);
  const state = { price: null, candles: [], days: 365, chart: null, levels: [], priceBusy: false, historyBusy: false };

  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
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

  async function refreshPrice() {
    if (state.priceBusy) return; // never stack requests
    state.priceBusy = true;
    try {
      const d = await getJSON("/ticker/24hr?symbol=" + SYMBOL);
      const price = toNum(d.lastPrice), high = toNum(d.highPrice), low = toNum(d.lowPrice);
      const change = Number(d.priceChangePercent);
      if (price === null || high === null || low === null || !Number.isFinite(change)) throw new Error("Unexpected data");
      state.price = price;
      setText("price", usdCents.format(price));
      setText("change24h", pct(change) + " in the last 24 hours", toneOf(change));
      setText("high24h", usd.format(high));
      setText("low24h", usd.format(low));
      setText("updatedAt", "Last updated " + new Date().toLocaleTimeString());
      setStatus(true, "Live");
      renderAll();
    } catch {
      setStatus(false, "Price unavailable");
      if (state.price === null) setText("price", "Unavailable"); // never leave "Loading…" up forever
      setText("change24h", "We couldn't reach the price feed. Trying again in 30 seconds.");
    } finally {
      state.priceBusy = false;
    }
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
    return [...byDay.values()].sort((a, b) => a.t - b.t);
  }

  async function loadFullHistory() {
    let all = [], start = FIRST_DAY_MS;
    for (let page = 0; page < 10; page++) { // 10 pages x 1000 days is far more than exists; stops runaway loops
      const batch = parseCandles(await getJSON("/klines?symbol=" + SYMBOL + "&interval=1d&limit=1000&startTime=" + start));
      all = mergeCandles(all, batch);
      if (batch.length < 1000) break;
      start = batch[batch.length - 1].t + DAY_MS;
    }
    return all;
  }

  async function refreshHistory() {
    if (state.historyBusy) return;
    state.historyBusy = true;
    try {
      const fresh = state.candles.length
        ? parseCandles(await getJSON("/klines?symbol=" + SYMBOL + "&interval=1d&limit=3"))
        : await loadFullHistory();
      const merged = mergeCandles(state.candles, fresh);
      if (merged.length < 400) throw new Error("Not enough data");
      state.candles = merged;
      renderAll();
      renderChart();
    } catch {
      $("chartNote").textContent = "Price history is unavailable right now. Trying again in 5 minutes.";
    } finally {
      state.historyBusy = false;
    }
  }

  // ---------- Calculations (all from daily spot prices) ----------

  const completed = () => state.candles.slice(0, -1); // drop today's unfinished candle

  function closeDaysAgo(n) {
    const i = state.candles.length - 1 - n;
    return i >= 0 ? state.candles[i].close : null;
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
    return { above, below };
  }

  function quantile(sorted, q) {
    const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  // Every past N-day stretch since 2017: how much did the price change? Apply those changes to today's price.
  function pastRange(price, n) {
    const c = completed(), ratios = [];
    for (let i = 0; i + n < c.length; i++) ratios.push(c[i + n].close / c[i].close);
    if (ratios.length < 100) return null;
    ratios.sort((a, b) => a - b);
    const up = ratios.filter(r => r > 1).length / ratios.length;
    return { low: price * quantile(ratios, LOW_PCT), mid: price * quantile(ratios, 0.5), high: price * quantile(ratios, HIGH_PCT), up, count: ratios.length };
  }

  // ---------- Rendering ----------

  function renderAll() {
    const p = state.price, c = state.candles;
    if (p === null || c.length < 400) return;
    renderStats(p);
    renderLevels(p);
    renderRanges(p);
    if (state.chart) state.chart.update("none"); // redraw level lines at the new price
  }

  function renderStats(p) {
    for (const [id, n] of [["change7d", 7], ["change30d", 30], ["change1y", 365]]) {
      const then = closeDaysAgo(n);
      if (then === null) { setText(id, "Not enough data"); continue; }
      const ch = (p - then) / then * 100;
      setText(id, pct(ch), toneOf(ch));
    }
    const year = state.candles.slice(-365);
    const high = Math.max(p, ...year.map(x => x.high));
    const low = Math.min(p, ...year.map(x => x.low));
    setText("high1y", usd.format(high));
    setText("low1y", usd.format(low));
    setText("fromHigh1y", pct((p - high) / high * 100) + " from there to now");
    setText("fromLow1y", pct((p - low) / low * 100) + " from there to now");
  }

  function addRow(tbody, cells, tone) {
    const tr = document.createElement("tr");
    cells.forEach((text, i) => {
      const td = document.createElement("td");
      td.textContent = text;
      if (i === cells.length - 1 && tone) td.className = tone;
      tr.appendChild(td);
    });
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
    if (!tp.below) levels.push({ name: "Last low below", short: null, price: null, kind: "sup", basis: "None: the price is below every turning-point low since 2017" });

    levels.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    state.levels = levels.filter(l => l.price !== null);

    const tbody = $("levelsBody");
    tbody.replaceChildren();
    for (const l of levels) {
      if (l.price === null) { addRow(tbody, [l.name, "—", l.basis, "—"]); continue; }
      const dist = (l.price - p) / p * 100;
      addRow(tbody, [l.name, usd.format(l.price), l.basis, pct(dist)]); // no colour: red/green here is kept for resistance/support
    }
  }

  function renderRanges(p) {
    const tbody = $("rangeBody");
    tbody.replaceChildren();
    let count = 0;
    for (const n of RANGE_DAYS) {
      const r = pastRange(p, n);
      if (!r) { addRow(tbody, [n + " days", "—", "—", "—", "—"]); continue; }
      count = r.count;
      addRow(tbody, [n + " days", usd.format(r.low), usd.format(r.mid), usd.format(r.high), Math.round(r.up * 100) + "%"]);
    }
    const first = state.candles[0];
    $("rangeNote").textContent = "Based on every 7-, 30- and 90-day stretch since " + dayFmt.format(new Date(first.t)) +
      " (about " + count.toLocaleString("en-US") + " stretches each), applied to today's price. Overlapping stretches share days, so they are not independent. The past does not guarantee the future.";
  }

  // Draws the support/resistance lines and their labels across the chart.
  const levelLines = {
    id: "levelLines",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: a, scales: { y } } = chart;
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
        ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
        if (py - lastLabelY < 14) continue; // skip a label that would overlap the one above it
        lastLabelY = py;
        const text = l.short + " " + usd.format(l.price);
        const w = ctx.measureText(text).width + 8;
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(8,13,24,.85)";
        ctx.fillRect(a.right - w, py - 8, w, 16);
        ctx.fillStyle = colors[l.kind];
        ctx.fillText(text, a.right - w + 4, py);
      }
      // Today's price line
      if (state.price !== null && state.price >= y.min && state.price <= y.max) {
        const py = y.getPixelForValue(state.price);
        ctx.setLineDash([]);
        ctx.strokeStyle = "#7ca8ff"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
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
      const { ctx, chartArea: a } = chart, x = act[0].element.x;
      ctx.save();
      ctx.strokeStyle = "rgba(232,238,248,.35)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke();
      ctx.restore();
    }
  };

  function renderChart() {
    if (!state.candles.length) return;
    if (!window.Chart) {
      $("chartNote").textContent = "The chart couldn't load. The numbers on this page are still current.";
      return;
    }
    const pts = state.days === "all" ? state.candles : state.candles.slice(-(state.days + 1));
    const useLog = state.days === "all" || state.days > 365; // equal steps for equal % moves on long views
    const shortView = state.days !== "all" && state.days <= 90;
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
          tooltip: { displayColors: false, titleFont: { size: 13 }, bodyFont: { size: 15, weight: "bold" }, padding: 10, callbacks: { title: items => dayFmt.format(new Date(Number(items[0].label))), label: ctx => "Close " + usd.format(ctx.parsed.y) } }
        },
        scales: {
          x: { ticks: { color: tick, maxTicksLimit: narrow ? 4 : 6, maxRotation: 0, autoSkipPadding: 12, font: { size: 12 }, callback(v) { return axisLabel(Number(this.getLabelForValue(v)), shortView); } }, grid: { color: grid } },
          y: { type: useLog ? "logarithmic" : "linear", position: "left", ticks: { color: tick, maxTicksLimit: 7, font: { size: 12 }, callback: v => usd.format(v) }, grid: { color: grid } }
        }
      }
    });
    $("chartNote").textContent = (useLog ? "Long views use a log scale: each step up the side is the same percentage change. " : "") +
      "The last point is today and changes until the day ends (midnight UTC).";
  }

  document.querySelectorAll("#rangeControls button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#rangeControls button").forEach(b => {
      b.classList.toggle("active", b === btn);
      b.setAttribute("aria-pressed", String(b === btn));
    });
    state.days = btn.dataset.days === "all" ? "all" : Number(btn.dataset.days);
    renderChart();
  }));

  refreshPrice();
  refreshHistory();
  setInterval(refreshPrice, PRICE_EVERY_MS);
  setInterval(refreshHistory, HISTORY_EVERY_MS);
})();
