// Arcade mini-game: "Stack Sats". Catch falling Bitcoin, dodge gold bars and oil barrels.
// Self-contained and for fun only: it reads no prices and sends nothing anywhere. All artwork is drawn here from simple shapes.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game"), startBtn = $("gameStart");
  if (!canvas || !startBtn) return;
  const ctx = canvas.getContext("2d");
  const KEY = "qsew-arcade-best";
  const H = 420;                 // playfield height in CSS pixels
  const LIVES = 3;
  const SCORES_KEY = "qsew-arcade-scores", MAX_SCORES = 10;
  let W = 320, best = 0, state = "idle"; // idle | playing | over
  let scores = [], latest = null; // latest = the entry just saved, highlighted in the table
  let score, lives, items, wallet, spawnIn, elapsed, last = 0, raf = 0, flash = 0;
  const keys = { left: false, right: false };

  try { best = Math.max(0, Number(localStorage.getItem(KEY)) || 0); } catch { /* storage may be blocked */ }
  function saveBest() { try { localStorage.setItem(KEY, String(best)); } catch { /* ignore */ } }

  // ----- high score table (kept on this device) -----
  // Anything read back from storage is checked strictly, so a tampered entry can never be shown or break the table.
  const validEntry = e => e && typeof e.n === "string" && /^[A-Z]{3}$/.test(e.n) && Number.isInteger(e.s) && e.s > 0 && e.s < 1e9 && typeof e.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.d);
  function loadScores() {
    try {
      const raw = JSON.parse(localStorage.getItem(SCORES_KEY) || "[]");
      scores = Array.isArray(raw) ? raw.filter(validEntry).map(e => ({ n: e.n, s: e.s, d: e.d })) : [];
    } catch { scores = []; }
    scores.sort((a, b) => b.s - a.s); scores = scores.slice(0, MAX_SCORES);
    if (scores.length) best = Math.max(best, scores[0].s);
  }
  function saveScores() { try { localStorage.setItem(SCORES_KEY, JSON.stringify(scores)); } catch { /* storage may be blocked: the table still works until the page closes */ } }
  const qualifies = s => s > 0 && (scores.length < MAX_SCORES || s > scores[scores.length - 1].s);
  function renderScores() {
    const tb = $("scoreBody");
    tb.replaceChildren();
    if (!scores.length) {
      const tr = document.createElement("tr"), td = document.createElement("td");
      td.colSpan = 4; td.textContent = "No scores yet. Be the first."; tr.appendChild(td); tb.appendChild(tr);
      return;
    }
    scores.forEach((e, k) => {
      const tr = document.createElement("tr");
      if (e === latest) tr.className = "latest";
      for (const text of [String(k + 1), e.n, String(e.s), e.d]) { const td = document.createElement("td"); td.textContent = text; tr.appendChild(td); } // text only, never HTML
      tb.appendChild(tr);
    });
  }
  const form = $("scoreForm"), nameIn = $("scoreName"), saveBtn = $("scoreSave");
  let pending = 0; // the score waiting for its three letters
  const cleanName = () => nameIn.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
  nameIn.addEventListener("input", () => { nameIn.value = cleanName(); saveBtn.disabled = nameIn.value.length !== 3; });
  form.addEventListener("submit", e => {
    e.preventDefault();
    const n = cleanName();
    if (n.length !== 3 || !qualifies(pending)) return;
    latest = { n, s: pending, d: new Date().toISOString().slice(0, 10) };
    scores.push(latest); scores.sort((a, b) => b.s - a.s); scores = scores.slice(0, MAX_SCORES);
    saveScores(); pending = 0; form.hidden = true;
    best = Math.max(best, scores[0].s); saveBest(); hud(); renderScores();
  });
  function askName(s) {
    pending = s; nameIn.value = ""; saveBtn.disabled = true; form.hidden = false;
    $("scoreFormLabel").textContent = (scores.length === 0 || s > scores[0].s ? "New high score! " : "You made the table! ") + "Enter 3 letters:";
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(240, Math.round(canvas.clientWidth || 320));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (wallet) wallet.x = Math.min(Math.max(wallet.x, wallet.w / 2), W - wallet.w / 2);
    if (state !== "playing") draw();
  }

  function reset() {
    score = 0; lives = LIVES; items = []; elapsed = 0; spawnIn = 0.6; flash = 0;
    wallet = { x: W / 2, w: 70, h: 26, y: H - 44 };
    hud();
  }
  function hud() {
    $("gameScore").textContent = String(score || 0);
    $("gameLives").textContent = state === "idle" ? "—" : "♥".repeat(Math.max(lives, 0)) || "0";
    $("gameBest").textContent = String(best);
  }

  function spawn() {
    const level = 1 + elapsed / 20;                    // gets harder every 20 seconds
    const roll = Math.random();
    const kind = roll < 0.6 ? "btc" : roll < 0.82 ? "gold" : "oil";
    items.push({ kind, x: 22 + Math.random() * (W - 44), y: -20, r: 16, vy: (95 + Math.random() * 60) * Math.min(level, 3.2), spin: Math.random() * 6 });
    spawnIn = Math.max(0.28, 0.85 / Math.min(level, 3)) * (0.7 + Math.random() * 0.6);
  }

  // ----- drawing: simple original shapes -----
  function drawCoin(x, y, r) {
    ctx.fillStyle = "#f2a900"; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c98700"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "bold " + Math.round(r * 1.15) + "px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("B", x, y + 1);
  }
  function drawGold(x, y, r) {
    ctx.fillStyle = "#ffd65a"; ctx.strokeStyle = "#b8901f"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - r * 0.75, y - r * 0.55); ctx.lineTo(x + r * 0.75, y - r * 0.55); ctx.lineTo(x + r * 1.15, y + r * 0.55); ctx.lineTo(x - r * 1.15, y + r * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#8a6a10"; ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("GOLD", x, y + 1);
  }
  function drawOil(x, y, r) {
    ctx.fillStyle = "#3b4654"; ctx.strokeStyle = "#1c232c"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(x - r * 0.8, y - r, r * 1.6, r * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#8493a5"; ctx.beginPath(); ctx.moveTo(x - r * 0.8, y - r * 0.35); ctx.lineTo(x + r * 0.8, y - r * 0.35); ctx.moveTo(x - r * 0.8, y + r * 0.35); ctx.lineTo(x + r * 0.8, y + r * 0.35); ctx.stroke();
    ctx.fillStyle = "#e8eef8"; ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("OIL", x, y);
  }
  function drawWallet() {
    const { x, y, w, h } = wallet;
    ctx.fillStyle = flash > 0 ? "#ff6b6b" : "#1f6f4a"; ctx.strokeStyle = "#f2c14e"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(x - w / 2, y, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.arc(x + w / 2 - 12, y + h / 2, 4, 0, Math.PI * 2); ctx.fill();
  }
  function message(lines) {
    ctx.fillStyle = "rgba(10,21,18,.72)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
    lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 24 + k * 28); });
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#27463b"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, H - 14); ctx.lineTo(W, H - 14); ctx.stroke();
    if (state === "idle") { message(["Stack Sats", "Catch the Bitcoin. Dodge gold and oil.", "Drag, or use the arrow keys."]); return; }
    for (const it of items) (it.kind === "btc" ? drawCoin : it.kind === "gold" ? drawGold : drawOil)(it.x, it.y, it.r);
    drawWallet();
    if (state === "over") message(["Game over", "Score " + score + (score >= best && score > 0 ? " · new best!" : ""), "Tap Play again"]);
  }

  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; } // page hidden or another section showing: pause
    elapsed += dt; flash = Math.max(0, flash - dt);
    const move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    wallet.x = Math.min(Math.max(wallet.x + move * 360 * dt, wallet.w / 2), W - wallet.w / 2);
    spawnIn -= dt; if (spawnIn <= 0) spawn();
    for (const it of items) {
      it.y += it.vy * dt;
      const caught = it.y + it.r >= wallet.y && it.y - it.r <= wallet.y + wallet.h && Math.abs(it.x - wallet.x) <= wallet.w / 2 + it.r * 0.6;
      if (caught) {
        it.gone = true;
        if (it.kind === "btc") score += 10; else { lives -= 1; flash = 0.25; }
      } else if (it.y - it.r > H) it.gone = true;
    }
    items = items.filter(it => !it.gone);
    hud();
    if (lives <= 0) { end(); return; }
    draw();
    raf = requestAnimationFrame(step);
  }
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  function start() {
    form.hidden = true; pending = 0; // starting again skips an unsaved score
    resize(); reset(); state = "playing"; hud();
    startBtn.textContent = "Restart";
    stopLoop(); last = 0; raf = requestAnimationFrame(step);
  }
  function end() {
    state = "over"; stopLoop();
    if (score > best) { best = score; saveBest(); }
    hud(); draw();
    startBtn.textContent = "Play again";
    if (qualifies(score)) askName(score);
  }

  // ----- controls -----
  function pointerTo(e) {
    if (state !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    wallet.x = Math.min(Math.max(e.clientX - rect.left, wallet.w / 2), W - wallet.w / 2);
  }
  canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture?.(e.pointerId); pointerTo(e); });
  canvas.addEventListener("pointermove", e => { if (e.buttons || e.pointerType === "touch") pointerTo(e); });
  document.addEventListener("keydown", e => {
    if (state !== "playing" || !canvas.offsetParent) return;
    if (e.key === "ArrowLeft") { keys.left = true; e.preventDefault(); }
    if (e.key === "ArrowRight") { keys.right = true; e.preventDefault(); }
  });
  document.addEventListener("keyup", e => { if (e.key === "ArrowLeft") keys.left = false; if (e.key === "ArrowRight") keys.right = false; });
  startBtn.addEventListener("click", start);
  window.addEventListener("resize", resize);
  // Resume after the page or section comes back, and size the canvas once it is actually on screen.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && state === "playing" && !raf && canvas.offsetParent) { last = 0; raf = requestAnimationFrame(step); } });
  document.addEventListener("qsew:section", () => { resize(); if (state === "playing" && !raf && canvas.offsetParent) { last = 0; raf = requestAnimationFrame(step); } });

  loadScores(); renderScores();
  hud(); resize();
})();
