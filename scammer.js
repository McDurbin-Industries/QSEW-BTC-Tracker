// Arcade mini-game: "Catch the Scammer". Tap the scammers (Preserved Wooly) before they get away; leave the honest ones (Sumatran) alone.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The two characters are Roots Rhinos artwork from the site's owner, in img/. They are made-up characters, not based on any real person.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game2"), startBtn = $("game2Start"), pauseBtn = $("game2Pause");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const H = 420, COLS = 3, ROWS = 3, LIVES = 3;
  const PITCHES = ["2x your BTC!", "100x, guaranteed", "Send 1, get 2", "Free airdrop!", "Wallet support", "Act now!"];
  let W = 320, state = "idle", score = 0, lives = LIVES, elapsed = 0, spawnIn = 0, last = 0, raf = 0;
  const picture = src => { const i = new Image(); i.decoding = "async"; i.src = src; i.onload = () => { if (state !== "playing") draw(); }; return i; };
  const ART = { scam: picture("./img/preserved-wooly.webp"), honest: picture("./img/sumatran.webp") };
  let paused = false; // true while the player has pressed Pause: nobody pops up and taps do nothing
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
    if (state !== "playing" || paused) draw();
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

  // ----- drawing -----
  function drawWindow(b, c) {
    ctx.fillStyle = "#132720"; ctx.strokeStyle = "#27463b"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(b.x + 5, b.y + 5, b.w - 10, b.h - 10); ctx.fill(); ctx.stroke();
    if (!c) return;
    const cx = b.x + b.w / 2;
    const rise = Math.min(1, (c.total - c.left) / 0.12, c.left / 0.12);     // pops up and ducks back down
    ctx.save(); ctx.beginPath(); ctx.rect(b.x + 6, b.y + 6, b.w - 12, b.h - 12); ctx.clip();
    const art = ART[c.kind];
    const ah = Math.min((b.h - 12) * 0.86, (b.w - 12) * 370 / 400), aw = ah * 400 / 370; // the pictures are 400 x 370; fit the whole rhino in the window
    const top = b.y + b.h - 6 - ah + (1 - Math.max(0, rise)) * ah;          // rises from the bottom of the window
    if (art.complete && art.naturalWidth) ctx.drawImage(art, cx - aw / 2, top, aw, ah);
    ctx.fillStyle = "rgba(10,21,18,.78)"; ctx.fillRect(b.x + 6, b.y + 6, b.w - 12, 22);  // dark strip so the words stay readable
    ctx.fillStyle = c.kind === "scam" ? "#f2c14e" : "#4ade80"; ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(c.kind === "scam" ? c.pitch : "✓ just saying hi", cx, b.y + 17, b.w - 16);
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
    if (state === "idle") message(["Catch the Scammer", "Tap the skeleton rhinos (+10).", "Leave the brown rhinos alone."]);
    if (state === "over") message(["Game over", "Score " + score, "Tap Play again"]);
    if (state === "playing" && paused) { ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H); message(["Paused", "Press Resume to carry on."]); } // the windows are covered, so pausing gives no extra time to look
  }
  function setPaused(on) {
    paused = on && state === "playing";
    if (pauseBtn) {
      pauseBtn.disabled = state !== "playing";
      pauseBtn.textContent = paused ? "Resume" : "Pause";
      pauseBtn.setAttribute("aria-pressed", String(paused));
    }
    if (paused) { stopLoop(); draw(); }
    else if (state === "playing" && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); }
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
    state = "playing"; setPaused(false); hud(); startBtn.textContent = "Restart";
    stopLoop(); last = 0; raf = requestAnimationFrame(step);
  }
  function end() {
    state = "over"; stopLoop(); setPaused(false); hud(); draw();
    startBtn.textContent = "Play again";
    board.offer(score);
  }

  canvas.addEventListener("pointerdown", e => {
    if (state !== "playing" || paused) return;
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
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
  window.addEventListener("resize", resize);
  const resume = () => { resize(); if (state === "playing" && !paused && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } };
  document.addEventListener("visibilitychange", resume);
  document.addEventListener("qsew:section", resume);

  hud(); resize();
})();
