// Arcade mini-game: "Catch the Scammer". Tap the scammers before they get away; leave the honest people alone.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js). All artwork is drawn here from simple shapes,
// and the characters are made up: they are not based on any real person.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game2"), startBtn = $("game2Start");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const H = 420, COLS = 3, ROWS = 3, LIVES = 3;
  const PITCHES = ["2x your BTC!", "100x, guaranteed", "Send 1, get 2", "Free airdrop!", "Wallet support", "Act now!"];
  let W = 320, state = "idle", score = 0, lives = LIVES, elapsed = 0, spawnIn = 0, last = 0, raf = 0;
  let cells = []; // one slot per window: null, or { kind, left, total, pitch, hit }

  const board = window.QSEWScores.create({ key: "qsew-scores-scammer", game: "scammer", note: "score2Note", form: "score2Form", input: "score2Name", save: "score2Save", label: "score2FormLabel", body: "score2Body", onChange: () => hud() });

  function hud() {
    $("game2Score").textContent = String(score);
    $("game2Lives").textContent = state === "idle" ? "—" : "♥".repeat(Math.max(lives, 0)) || "0";
    $("game2Best").textContent = String(board.best());
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(240, Math.round(canvas.clientWidth || 320));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state !== "playing") draw();
  }
  const cellBox = k => { const cw = W / COLS, ch = H / ROWS; return { x: (k % COLS) * cw, y: Math.floor(k / COLS) * ch, w: cw, h: ch }; };

  function spawn() {
    const free = cells.map((c, k) => (c ? -1 : k)).filter(k => k >= 0);
    if (!free.length) return;
    const level = Math.min(1 + elapsed / 18, 3.2);        // faster every 18 seconds, up to a limit
    const k = free[Math.floor(Math.random() * free.length)];
    const total = Math.max(0.65, 1.7 / level) * (0.85 + Math.random() * 0.3);
    cells[k] = { kind: Math.random() < 0.7 ? "scam" : "honest", left: total, total, pitch: PITCHES[Math.floor(Math.random() * PITCHES.length)], hit: 0 };
    spawnIn = Math.max(0.3, 0.9 / level) * (0.7 + Math.random() * 0.6);
  }

  // ----- drawing: simple original shapes -----
  function drawWindow(b, c) {
    ctx.fillStyle = "#132720"; ctx.strokeStyle = "#27463b"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(b.x + 5, b.y + 5, b.w - 10, b.h - 10); ctx.fill(); ctx.stroke();
    if (!c) return;
    const cx = b.x + b.w / 2, cy = b.y + b.h * 0.5, r = Math.min(b.w, b.h) * 0.2;
    const rise = Math.min(1, (c.total - c.left) / 0.12, c.left / 0.12);     // pops up and ducks back down
    const y = cy + (1 - Math.max(0, rise)) * r * 1.6;
    ctx.save(); ctx.beginPath(); ctx.rect(b.x + 6, b.y + 6, b.w - 12, b.h - 12); ctx.clip();
    if (c.kind === "scam") {
      ctx.fillStyle = "#7a1f27"; ctx.beginPath(); ctx.arc(cx, y, r * 1.25, Math.PI, 0); ctx.lineTo(cx + r * 1.25, y + r * 1.2); ctx.lineTo(cx - r * 1.25, y + r * 1.2); ctx.closePath(); ctx.fill(); // hood
      ctx.fillStyle = "#e9c9a8"; ctx.beginPath(); ctx.arc(cx, y, r * 0.8, 0, Math.PI * 2); ctx.fill();                                             // face
      ctx.fillStyle = "#16181d"; ctx.fillRect(cx - r * 0.85, y - r * 0.32, r * 1.7, r * 0.42);                                                    // eye mask
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx - r * 0.33, y - r * 0.11, r * 0.09, 0, Math.PI * 2); ctx.arc(cx + r * 0.33, y - r * 0.11, r * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#16181d"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, y + r * 0.2, r * 0.38, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); // grin
      ctx.fillStyle = "#f2c14e"; ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(c.pitch, cx, b.y + 18, b.w - 16);
    } else {
      ctx.fillStyle = "#2f6fb0"; ctx.beginPath(); ctx.arc(cx, y + r * 1.25, r * 1.1, Math.PI, 0); ctx.closePath(); ctx.fill();                       // shoulders
      ctx.fillStyle = "#e9c9a8"; ctx.beginPath(); ctx.arc(cx, y, r * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#16181d"; ctx.beginPath(); ctx.arc(cx - r * 0.3, y - r * 0.12, r * 0.08, 0, Math.PI * 2); ctx.arc(cx + r * 0.3, y - r * 0.12, r * 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#16181d"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, y + r * 0.12, r * 0.36, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.fillStyle = "#4ade80"; ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("✓ just saying hi", cx, b.y + 18, b.w - 16);
    }
    ctx.restore();
    if (c.hit) { ctx.fillStyle = c.hit > 0 ? "rgba(74,222,128,.28)" : "rgba(255,107,107,.32)"; ctx.fillRect(b.x + 5, b.y + 5, b.w - 10, b.h - 10); }
  }
  function message(lines) {
    ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
    lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 24 + k * 28, W - 20); });
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < COLS * ROWS; k++) drawWindow(cellBox(k), state === "idle" ? null : cells[k]);
    if (state === "idle") message(["Catch the Scammer", "Tap the masked scammers (+10).", "Don't tap honest people. Don't let scammers escape."]);
    if (state === "over") message(["Game over", "Score " + score, "Tap Play again"]);
  }

  function loseLife() { lives -= 1; }
  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; } // page hidden or another view showing: pause
    elapsed += dt;
    spawnIn -= dt; if (spawnIn <= 0) spawn();
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k]; if (!c) continue;
      c.left -= dt;
      if (c.left <= 0) { if (c.kind === "scam" && !c.hit) loseLife(); cells[k] = null; } // an untouched scammer got away
    }
    hud();
    if (lives <= 0) { end(); return; }
    draw();
    raf = requestAnimationFrame(step);
  }
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  function start() {
    board.cancel();
    resize(); score = 0; lives = LIVES; elapsed = 0; spawnIn = 0.5; cells = Array(COLS * ROWS).fill(null);
    state = "playing"; hud(); startBtn.textContent = "Restart";
    stopLoop(); last = 0; raf = requestAnimationFrame(step);
  }
  function end() {
    state = "over"; stopLoop(); hud(); draw();
    startBtn.textContent = "Play again";
    board.offer(score);
  }

  canvas.addEventListener("pointerdown", e => {
    if (state !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const col = Math.floor((e.clientX - rect.left) / (rect.width / COLS)), row = Math.floor((e.clientY - rect.top) / (rect.height / ROWS));
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return;
    const c = cells[row * COLS + col];
    if (!c || c.hit) return;                       // empty window, or already tapped
    if (c.kind === "scam") { score += 10; c.hit = 1; } else { loseLife(); c.hit = -1; }
    c.left = Math.min(c.left, 0.18);               // caught: ducks away quickly
    hud();
  });
  startBtn.addEventListener("click", start);
  window.addEventListener("resize", resize);
  const resume = () => { resize(); if (state === "playing" && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } };
  document.addEventListener("visibilitychange", resume);
  document.addEventListener("qsew:section", resume);

  hud(); resize();
})();
