// Shared high score table for the arcade games: one table per game, top 10, three-letter names.
// Today each table is kept in the browser's storage on the device. All storage goes through load()/store() below,
// so a shared online table can replace them later without touching the games.
(() => {
  "use strict";
  const MAX = 10;
  // Anything read back is checked strictly, so a tampered entry can never be shown or break the table.
  const valid = e => e && typeof e.n === "string" && /^[A-Z]{3}$/.test(e.n) && Number.isInteger(e.s) && e.s > 0 && e.s < 1e9 && typeof e.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.d);

  function create({ key, form, input, save, label, body, onChange }) {
    const $ = id => document.getElementById(id);
    const formEl = $(form), inputEl = $(input), saveEl = $(save), labelEl = $(label), bodyEl = $(body);
    let scores = [], latest = null, pending = 0;

    function load() {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || "[]");
        scores = Array.isArray(raw) ? raw.filter(valid).map(e => ({ n: e.n, s: e.s, d: e.d })) : [];
      } catch { scores = []; }
      scores.sort((a, b) => b.s - a.s); scores = scores.slice(0, MAX);
    }
    function store() { try { localStorage.setItem(key, JSON.stringify(scores)); } catch { /* storage may be blocked: the table still works until the page closes */ } }
    const best = () => (scores.length ? scores[0].s : 0);
    const qualifies = s => Number.isInteger(s) && s > 0 && (scores.length < MAX || s > scores[scores.length - 1].s);

    function render() {
      bodyEl.replaceChildren();
      if (!scores.length) {
        const tr = document.createElement("tr"), td = document.createElement("td");
        td.colSpan = 4; td.textContent = "No scores yet. Be the first."; tr.appendChild(td); bodyEl.appendChild(tr);
        return;
      }
      scores.forEach((e, k) => {
        const tr = document.createElement("tr");
        if (e === latest) tr.className = "latest";
        for (const text of [String(k + 1), e.n, String(e.s), e.d]) { const td = document.createElement("td"); td.textContent = text; tr.appendChild(td); } // text only, never HTML
        bodyEl.appendChild(tr);
      });
    }

    const clean = () => inputEl.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
    inputEl.addEventListener("input", () => { inputEl.value = clean(); saveEl.disabled = inputEl.value.length !== 3; });
    formEl.addEventListener("submit", e => {
      e.preventDefault();
      const n = clean();
      if (n.length !== 3 || !qualifies(pending)) return;
      latest = { n, s: pending, d: new Date().toISOString().slice(0, 10) };
      scores.push(latest); scores.sort((a, b) => b.s - a.s); scores = scores.slice(0, MAX);
      store(); pending = 0; formEl.hidden = true;
      render(); if (onChange) onChange(best());
    });

    load(); render();
    return {
      best,
      // Call when a game ends: asks for three letters if the score makes the table.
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
