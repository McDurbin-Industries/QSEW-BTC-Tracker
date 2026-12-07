// Arcade mini-game: "Stack Sats". Catch falling Rhino Buck (RB) coins, dodge gold bars and oil barrels.
// Three rhinos slide back and forth across the top. Each one drops one kind of thing from wherever it is at that moment.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The coin, gold bar, oil barrel and wallet are drawn here from simple shapes. The three rhinos are Roots Rhinos artwork from the site's owner, in img/.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game"), startBtn = $("gameStart"), pauseBtn = $("gamePause");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const KEY = "qsew-arcade-best";
  const H = 420;                 // playfield height in CSS pixels
  const LIVES = 3;
  const FALL_SCALE = ((H - 44) - (4 + 54 + 6)) / ((H - 44) + 20);  // new fall distance / old fall distance, to the top of the wallet
  const SCORES_KEY = "qsew-arcade-scores", MAX_SCORES = 10;
  let W = 320, best = 0, state = "idle"; // idle | playing | over
  let score, lives, items, wallet, spawnIn, elapsed, last = 0, raf = 0, flash = 0;
  const keys = { left: false, right: false };
  let paused = false;   // true while the player has pressed Pause: nothing moves and nothing can be caught

  // The droppers. "p" is how far across the top a rhino is (0 = left edge, 1 = right edge), "dir" is which way it is heading,
  // and "cross" is how many seconds one trip across takes. Each has its own speed and start so they do not move as a pack.
  const DROP_H = 54, DROP_W = DROP_H * 400 / 370, DROP_TOP = 4;   // the pictures are 400 x 370
  const DROP_Y = DROP_TOP + DROP_H + 6;                              // things start falling from just under the rhinos
  const picture = src => { const i = new Image(); i.decoding = "async"; i.src = src; i.onload = () => { if (state !== "playing") draw(); }; return i; };
  const DROPPERS = {
    btc:  { art: picture("./img/stack-rb.webp"),   p: 0.5,  dir: 1,  cross: 2.6 },   // purple jacket: drops the Rhino Buck coins ("btc" is only the old internal name)
    gold: { art: picture("./img/stack-gold.webp"), p: 0.15, dir: 1,  cross: 4.1 },   // pinstripe suit: drops gold bars
    oil:  { art: picture("./img/stack-oil.webp"),  p: 0.85, dir: -1, cross: 3.3 }    // leather jacket: drops oil barrels
  };
  const START = { btc: [0.5, 1], gold: [0.15, 1], oil: [0.85, -1] };
  const dropperX = d => DROP_W / 2 + d.p * (W - DROP_W);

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
    if (state !== "playing" || paused) draw();
  }

  function reset() {
    score = 0; lives = LIVES; items = []; elapsed = 0; spawnIn = 0.6; flash = 0;
    for (const k in DROPPERS) { DROPPERS[k].p = START[k][0]; DROPPERS[k].dir = START[k][1]; }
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
    // The thing falls from where its rhino is right now. It starts lower than before (under the rhino instead of above the screen),
    // so the speed is scaled down by the same share: the time it takes to reach the wallet is unchanged.
    const x = Math.min(Math.max(dropperX(DROPPERS[kind]), 22), W - 22);
    items.push({ kind, x, y: DROP_Y, r: 16, vy: (95 + Math.random() * 60) * Math.min(level, 3.2) * FALL_SCALE, spin: Math.random() * 6 });
    spawnIn = Math.max(0.28, 0.85 / Math.min(level, 3)) * (0.7 + Math.random() * 0.6);
  }

  // ----- drawing: simple original shapes -----
  function drawCoin(x, y, r) {
    // A Rhino Buck: the site's own made-up points coin, purple fading to green, marked "RB". An original design, not any real coin's logo.
    const g = ctx.createLinearGradient(x - r, y + r, x + r, y - r);
    g.addColorStop(0, "#8b3fe0"); g.addColorStop(1, "#1fd6a0");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.stroke();
    ctx.font = "bold " + Math.round(r * 0.9) + "px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(10,21,18,.55)"; ctx.strokeText("RB", x, y + 1);   // dark edge so the letters read on both colours
    ctx.fillStyle = "#fff"; ctx.fillText("RB", x, y + 1);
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
  function drawDroppers() {
    for (const k of ["gold", "oil", "btc"]) {
      const d = DROPPERS[k];
      if (!d.art.complete || !d.art.naturalWidth) continue;
      ctx.save(); ctx.translate(dropperX(d), DROP_TOP); ctx.scale(d.dir, 1);     // the artwork faces right; mirror it when heading left
      ctx.drawImage(d.art, -DROP_W / 2, 0, DROP_W, DROP_H); ctx.restore();
    }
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
    if (state === "idle") { drawDroppers(); message(["Stack Sats", "Catch the Rhino Bucks. Dodge gold and oil.", "Drag, or use the arrow keys."]); return; }
    drawDroppers();
    for (const it of items) (it.kind === "btc" ? drawCoin : it.kind === "gold" ? drawGold : drawOil)(it.x, it.y, it.r);
    drawWallet();
    if (state === "over") message(["Game over", "Score " + score + (score >= best && score > 0 ? " · new best!" : ""), "Tap Play again"]);
    if (state === "playing" && paused) message(["Paused", "Press Resume to carry on."]);
  }
  function setPaused(on) {
    paused = on && state === "playing";
    if (pauseBtn) {
      pauseBtn.disabled = state !== "playing";
      pauseBtn.textContent = paused ? "Resume" : "Pause";
      pauseBtn.setAttribute("aria-pressed", String(paused));
    }
    if (paused) { stopLoop(); keys.left = keys.right = false; draw(); }
    else if (state === "playing" && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); }
  }

  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; } // page hidden or another section showing: pause
    elapsed += dt; flash = Math.max(0, flash - dt);
    const move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    wallet.x = Math.min(Math.max(wallet.x + move * 360 * dt, wallet.w / 2), W - wallet.w / 2);
    for (const k in DROPPERS) {                       // slide each rhino and turn it around at the edges
      const d = DROPPERS[k];
      d.p += d.dir * dt / d.cross;
      if (d.p >= 1) { d.p = 1; d.dir = -1; } else if (d.p <= 0) { d.p = 0; d.dir = 1; }
    }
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
    resize(); reset(); state = "playing"; setPaused(false); hud();
    startBtn.textContent = "Restart";
    stopLoop(); last = 0; raf = requestAnimationFrame(step);
  }
  function end() {
    state = "over"; stopLoop(); setPaused(false);
    if (score > best) { best = score; saveBest(); }
    hud(); draw();
    startBtn.textContent = "Play again";
    board.offer(score);
  }

  // ----- controls -----
  function pointerTo(e) {
    if (state !== "playing" || paused) return;
    const rect = canvas.getBoundingClientRect();
    wallet.x = Math.min(Math.max(e.clientX - rect.left, wallet.w / 2), W - wallet.w / 2);
  }
  canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture?.(e.pointerId); pointerTo(e); });
  canvas.addEventListener("pointermove", e => { if (e.buttons || e.pointerType === "touch") pointerTo(e); });
  document.addEventListener("keydown", e => {
    if (state !== "playing" || paused || !canvas.offsetParent) return;
    if (e.key === "ArrowLeft") { keys.left = true; e.preventDefault(); }
    if (e.key === "ArrowRight") { keys.right = true; e.preventDefault(); }
  });
  document.addEventListener("keyup", e => { if (e.key === "ArrowLeft") keys.left = false; if (e.key === "ArrowRight") keys.right = false; });
  startBtn.addEventListener("click", start);
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
  window.addEventListener("resize", resize);
  // Resume after the page or section comes back, and size the canvas once it is actually on screen.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && state === "playing" && !paused && !raf && canvas.offsetParent) { last = 0; raf = requestAnimationFrame(step); } });
  document.addEventListener("qsew:section", () => { resize(); if (state === "playing" && !paused && !raf && canvas.offsetParent) { last = 0; raf = requestAnimationFrame(step); } });

  hud(); resize();
})();
