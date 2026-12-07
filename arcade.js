// Arcade mini-game: "Stack Sats". Catch falling Bitcoin, dodge gold bars and oil barrels.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js). All artwork is drawn here from simple shapes.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game"), startBtn = $("gameStart");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const KEY = "qsew-arcade-best";
  const H = 420;                 // playfield height in CSS pixels
  const LIVES = 3;
  const SCORES_KEY = "qsew-arcade-scores", MAX_SCORES = 10;
  let W = 320, best = 0, state = "idle"; // idle | playing | over
  let score, lives, items, wallet, spawnIn, elapsed, last = 0, raf = 0, flash = 0;
  const keys = { left: false, right: false };

  try { best = Math.max(0, Number(localStorage.getItem(KEY)) || 0); } catch { /* storage may be blocked */ }
  function saveBest() { try { localStorage.setItem(KEY, String(best)); } catch { /* ignore */ } }

  // High score table (shared code in scores.js). Keeps this game's own top 10.
  const board = window.QSEWScores.create({
    key: SCORES_KEY, game: "stack", note: "scoreNote", form: "scoreForm", input: "scoreName", save: "scoreSave", label: "scoreFormLabel", body: "scoreBody",
    onChange: top => { best = Math.max(best, top); saveBest(); hud(); }
  });
  best = Math.max(best, board.best());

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
    board.cancel(); // starting again skips an unsaved score
    resize(); reset(); state = "playing"; hud();
    startBtn.textContent = "Restart";
    stopLoop(); last = 0; raf = requestAnimationFrame(step);
  }
  function end() {
    state = "over"; stopLoop();
    if (score > best) { best = score; saveBest(); }
    hud(); draw();
    startBtn.textContent = "Play again";
    board.offer(score);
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

  hud(); resize();
})();
