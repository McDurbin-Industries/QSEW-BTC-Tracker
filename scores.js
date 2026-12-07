// High score tables for the arcade games: one table per game, top 10, three-letter names.
// Two places hold scores:
//  1. This device (browser storage): the player's own record. It works with no network.
//  2. A shared online table (a Supabase database): the top 10 from all players, shown to everyone.
// When a name is saved, three things are sent to the shared table: the game, the three letters and the score. Nothing else.
(() => {
  "use strict";
  const MAX = 10;
  // The shared table. This address and key are public by design: the key can only read the table and call one
  // checked "submit a score" function. The database itself refuses everything else (Row Level Security).
  const REMOTE_URL = "https://dkvvbdijmhjkdlnoubwg.supabase.co";
  const REMOTE_KEY = "sb_publishable_ggRQMmR9Mxbi1BGGwx6Ulw_V9lHolxM";
  const TIMEOUT_MS = 8000;
  const NAME_RE = /^[A-Z]{3}$/, DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const DEFAULT_MAX_SCORE = 1000000;   // a game can ask for a higher limit (see "max" below); the database checks the same limits
  const okScoreUpTo = max => s => Number.isInteger(s) && s > 0 && s <= max;
  // Anything read back (from storage or the network) is checked strictly, so a bad entry can never be shown or break the table.
  const validWith = okScore => e => e && typeof e.n === "string" && NAME_RE.test(e.n) && okScore(e.s) && typeof e.d === "string" && DATE_RE.test(e.d);
  const rank = (a, b) => b.s - a.s || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0);

  async function call(path, options) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(REMOTE_URL + path, { ...options, signal: ctl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: { apikey: REMOTE_KEY, ...(options && options.headers) } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  }
  async function fetchShared(game, valid) {
    const rows = await call("/rest/v1/arcade_scores?select=name,score,created_at&game=eq." + encodeURIComponent(game) + "&order=score.desc,created_at.asc&limit=" + MAX);
    if (!Array.isArray(rows)) throw new Error("Unexpected reply");
    return rows.map(r => ({ n: r && r.name, s: r && r.score, d: r && typeof r.created_at === "string" ? r.created_at.slice(0, 10) : "" })).filter(valid).slice(0, MAX);
  }
  const sendShared = (game, n, s) => call("/rest/v1/rpc/submit_score", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ p_game: game, p_name: n, p_score: s }) });

  function create({ key, game, form, input, save, label, body, note, onChange, max }) {
    const $ = id => document.getElementById(id);
    const okScore = okScoreUpTo(Number.isInteger(max) && max > 0 ? max : DEFAULT_MAX_SCORE), valid = validWith(okScore);
    const bigScores = Number.isInteger(max) && max > DEFAULT_MAX_SCORE;   // such a game shows its scores with commas, so seven digits stay readable
    const formEl = $(form), inputEl = $(input), saveEl = $(save), labelEl = $(label), bodyEl = $(body), noteEl = $(note);
    let mine = [], shared = null, latest = null, pending = 0, busy = false; // shared = null until the online table has answered

    function load() {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || "[]");
        mine = Array.isArray(raw) ? raw.filter(valid).map(e => ({ n: e.n, s: e.s, d: e.d })) : [];
      } catch { mine = []; }
      mine.sort(rank); mine = mine.slice(0, MAX);
    }
    function store() { try { localStorage.setItem(key, JSON.stringify(mine)); } catch { /* storage may be blocked: the table still works until the page closes */ } }
    const best = () => (mine.length ? mine[0].s : 0);
    const fits = (list, s) => list.length < MAX || s > list[list.length - 1].s;
    // A score earns a name if it makes this device's top 10 or the shared top 10.
    const qualifies = s => okScore(s) && (fits(mine, s) || (shared !== null && fits(shared, s)));

    function render() {
      const list = shared !== null ? shared : mine;
      bodyEl.replaceChildren();
      if (noteEl) noteEl.textContent = shared !== null ? "Top 10 from all players. Your own best scores are also kept on this device." : "The shared table could not be reached, so this shows scores saved on this device.";
      if (!list.length) {
        const tr = document.createElement("tr"), td = document.createElement("td");
        td.colSpan = 4; td.textContent = "No scores yet. Be the first."; tr.appendChild(td); bodyEl.appendChild(tr);
        return;
      }
      list.forEach((e, k) => {
        const tr = document.createElement("tr");
        if (latest && e.n === latest.n && e.s === latest.s) tr.className = "latest";
        for (const text of [String(k + 1), e.n, bigScores ? e.s.toLocaleString("en-US") : String(e.s), e.d]) { const td = document.createElement("td"); td.textContent = text; tr.appendChild(td); } // text only, never HTML
        bodyEl.appendChild(tr);
      });
    }

    // Reads the shared table, then offers it any score on this device that would make the top 10 and is not there yet.
    async function refresh(sync) {
      if (busy) return; busy = true;
      try {
        shared = await fetchShared(game, valid);
        if (sync) {
          const missing = mine.filter(e => fits(shared, e.s) && !shared.some(g => g.n === e.n && g.s === e.s));
          if (missing.length) {
            for (const e of missing) { try { await sendShared(game, e.n, e.s); } catch { /* try again on a later visit */ } }
            shared = await fetchShared(game, valid);
          }
        }
      } catch { /* network or service problem: keep whatever we had */ }
      busy = false; render(); if (onChange) onChange(best());
    }

    const clean = () => inputEl.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
    inputEl.addEventListener("input", () => { inputEl.value = clean(); saveEl.disabled = inputEl.value.length !== 3; });
    formEl.addEventListener("submit", e => {
      e.preventDefault();
      const n = clean();
      if (n.length !== 3 || !qualifies(pending)) return;
      latest = { n, s: pending, d: new Date().toISOString().slice(0, 10) };
      if (fits(mine, latest.s)) { mine.push(latest); mine.sort(rank); mine = mine.slice(0, MAX); store(); }
      const sent = latest; pending = 0; formEl.hidden = true;
      render(); if (onChange) onChange(best());
      sendShared(game, sent.n, sent.s).catch(() => {}).then(() => refresh(false)); // if sending fails, the next visit tries again
    });

    load(); render(); refresh(true);
    return {
      best,
      // How many places on the shared table hold a score that was saved on this device (0 if the shared table is not loaded).
      spots: () => (shared === null ? 0 : shared.filter(g => mine.some(e => e.n === g.n && e.s === g.s)).length),
      // Call when a game ends: asks for three letters if the score makes a table.
      offer(s) {
        if (!qualifies(s)) return false;
        pending = s; inputEl.value = ""; saveEl.disabled = true; formEl.hidden = false;
        labelEl.textContent = (s > best() ? "New high score! " : "You made the table! ") + "Enter 3 letters:";
        return true;
      },
      // Call when a new game starts: drops a score that was never saved.
      cancel() { pending = 0; formEl.hidden = true; }
    };
  }

  window.QSEWScores = { create };
})();
