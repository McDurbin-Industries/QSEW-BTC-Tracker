(() => {
  "use strict";

  // Public market-data host. Read-only: no account, keys, or trading.
  const API = "https://data-api.binance.vision/api/v3";
  const SYMBOL = "BTCUSDT";
  const PRICE_EVERY_MS = 30_000;       // live price refresh
  const HISTORY_EVERY_MS = 5 * 60_000; // daily history refresh
  const TIMEOUT_MS = 10_000;

  const $ = id => document.getElementById(id);
  const state = { price: null, candles: [], days: 365, chart: null, priceBusy: false, historyBusy: false };

  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  const pct = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1) + "%";
  const toNum = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

  // Write text only (never HTML) so nothing from the network can inject code.
  function setText(id, text, tone) {
    const el = $(id);
    el.textContent = text;
    el.classList.remove("up", "down");
    if (tone) el.classList.add(tone);
  }
  const toneOf = n => (n > 0 ? "up" : n < 0 ? "down" : undefined);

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
      renderHistoryStats();
    } catch {
      setStatus(false, "Price unavailable");
      if (state.price === null) setText("price", "Unavailable"); // never leave "Loading…" up forever
      setText("change24h", "We couldn't reach the price feed. Trying again in 30 seconds.");
    } finally {
      state.priceBusy = false;
    }
  }

  async function refreshHistory() {
    if (state.historyBusy) return;
    state.historyBusy = true;
    try {
      // One candle per UTC day: [openTime, open, high, low, close, ...]. The last one is today (not finished).
      const rows = await getJSON("/klines?symbol=" + SYMBOL + "&interval=1d&limit=366");
      if (!Array.isArray(rows)) throw new Error("Unexpected data");
      const candles = [];
      for (const r of rows) {
        const t = Number(r?.[0]), high = toNum(r?.[2]), low = toNum(r?.[3]), close = toNum(r?.[4]);
        if (!Number.isFinite(t) || high === null || low === null || close === null) throw new Error("Unexpected data");
        candles.push({ t, high, low, close });
      }
      if (candles.length < 2) throw new Error("Not enough data");
      state.candles = candles;
      renderHistoryStats();
      renderChart();
    } catch {
      $("chartNote").textContent = "Price history is unavailable right now. Trying again in 5 minutes.";
    } finally {
      state.historyBusy = false;
    }
  }

  // Close from N days ago, counting back from today's (unfinished) candle.
  function closeDaysAgo(n) {
    const i = state.candles.length - 1 - n;
    return i >= 0 ? state.candles[i].close : null;
  }

  function renderHistoryStats() {
    const p = state.price, c = state.candles;
    if (p === null || c.length < 2) return;

    for (const [id, n] of [["change7d", 7], ["change30d", 30], ["change1y", 365]]) {
      const then = closeDaysAgo(n);
      if (then === null) { setText(id, "Not enough data"); continue; }
      const ch = (p - then) / then * 100;
      setText(id, pct(ch), toneOf(ch));
    }

    // Past year = the last 365 daily candles, plus the live price.
    const year = c.slice(-365);
    const high = Math.max(p, ...year.map(x => x.high));
    const low = Math.min(p, ...year.map(x => x.low));
    setText("high1y", usd.format(high));
    setText("low1y", usd.format(low));
    setText("fromHigh1y", pct((p - high) / high * 100) + " from there to now");
    setText("fromLow1y", pct((p - low) / low * 100) + " from there to now");
  }

  function renderChart() {
    const pts = state.candles.slice(-(state.days + 1));
    const labels = pts.map(x => day.format(new Date(x.t)));
    const data = pts.map(x => x.close);
    if (!window.Chart) {
      $("chartNote").textContent = "The chart couldn't load. The numbers above are still current.";
      return;
    }
    if (state.chart) {
      state.chart.data.labels = labels;
      state.chart.data.datasets[0].data = data;
      state.chart.update("none");
      return;
    }
    const grid = "#243249", tick = "#8495ac";
    state.chart = new window.Chart($("priceChart"), {
      type: "line",
      data: { labels, datasets: [{ label: "Daily close", data, borderColor: "#7ca8ff", backgroundColor: "#7ca8ff", borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.1 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => usd.format(ctx.parsed.y) } } },
        scales: {
          x: { ticks: { color: tick, maxTicksLimit: 6, maxRotation: 0 }, grid: { color: grid } },
          y: { ticks: { color: tick, callback: v => usd.format(v) }, grid: { color: grid } }
        }
      }
    });
  }

  document.querySelectorAll("#rangeControls button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#rangeControls button").forEach(b => b.classList.toggle("active", b === btn));
    state.days = Number(btn.dataset.days);
    if (state.candles.length) renderChart();
  }));

  refreshPrice();
  refreshHistory();
  setInterval(refreshPrice, PRICE_EVERY_MS);
  setInterval(refreshHistory, HISTORY_EVERY_MS);
})();
