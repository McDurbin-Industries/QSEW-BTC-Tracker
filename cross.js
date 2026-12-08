// Arcade mini-game: "Cross the Chain". A lane-crossing game: get the rhino from the bottom of the screen to the top.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The rhino is Roots Rhinos artwork from the site's owner (img/cross-rhino.webp). The lanes, transactions and blocks are drawn here.
//
// THE RULES
//  - The rhino hops one space at a time: up, down, left or right (the arrow buttons, a swipe on the game, or the arrow keys).
//  - The bottom half is the MEMPOOL: lanes of speeding transactions, each labelled with a coin (BTC TX, ETH TX, SOL TX,
//    XRP TX, ADA TX, DOGE TX, LTC TX) in its own colour. Touch one and a life is lost.
//  - The middle row is safe.
//  - The top half is the CHAIN: the rhino must ride the moving blocks. Step into a gap between blocks, or get carried off
//    the edge of the screen, and a life is lost.
//  - Each row further up than before in this crossing is +10. Reaching the top ("Confirmed") is +50, then the rhino starts
//    again at the bottom and every lane gets a little faster.
//  - 3 lives.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game9"), startBtn = $("game9Start"), pauseBtn = $("game9Pause"), pad = $("game9Pad");
  if (!canvas || !startBtn || !pad || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const ROWS = 11, COLS = 9, H = 440, RH = H / ROWS, LIVES = 3;
  // Row 0 = Confirmed (goal), rows 1-4 = the chain (ride the blocks), row 5 = safe, rows 6-9 = the mempool (avoid), row 10 = start.
  const LANES = {
    1: { kind: "chain", dir: -1, speed: 55, len: 3, gap: 2.2 },
    2: { kind: "chain", dir: 1, speed: 75, len: 2, gap: 2.0 },
    3: { kind: "chain", dir: -1, speed: 45, len: 4, gap: 2.4 },
    4: { kind: "chain", dir: 1, speed: 65, len: 3, gap: 2.0 },
    6: { kind: "tx", dir: -1, speed: 90, len: 1, gap: 3.2 },
    7: { kind: "tx", dir: 1, speed: 60, len: 2, gap: 3.0 },
    8: { kind: "tx", dir: -1, speed: 110, len: 1, gap: 3.6 },
    9: { kind: "tx", dir: 1, speed: 75, len: 2, gap: 2.8 }
  };
  // Each transaction is labelled with a coin's ticker, in a colour of its own (the colours each coin is widely known by;
  // only the ticker text is shown, never a logo). "ink" is the text colour that reads best on that background.
  const COINS = [
    { t: "BTC", bg: "#f7931a", ink: "#0a1512" },
    { t: "ETH", bg: "#8c8cf7", ink: "#0a1512" },
    { t: "SOL", bg: "#9945ff", ink: "#ffffff" },
    { t: "XRP", bg: "#d9dde3", ink: "#0a1512" },
    { t: "ADA", bg: "#2a6de0", ink: "#ffffff" },
    { t: "DOGE", bg: "#e2c046", ink: "#0a1512" },
    { t: "LTC", bg: "#7f8a96", ink: "#ffffff" }
  ];
  const pickCoin = () => COINS[Math.floor(Math.random() * COINS.length)];
  let W = 324, CW = 36, state = "idle", paused = false, raf = 0, last = 0;
  let score = 0, lives = LIVES, crossings = 0, lanes = {}, rx = 0, row = 10, furthest = 10, flash = 0, hopAnim = 0;

  const ART = new Image(); ART.decoding = "async"; ART.src = "./img/cross-rhino.webp"; ART.onload = () => { if (state !== "playing" || paused) draw(); };
  const board = window.QSEWScores.create({ key: "qsew-scores-cross", game: "cross", note: "score9Note", form: "score9Form", input: "score9Name", save: "score9Save", label: "score9FormLabel", body: "score9Body", onChange: () => hud() });

  function hud() {
    $("game9Score").textContent = String(score);
    $("game9Lives").textContent = state === "idle" ? "—" : String(lives);
    $("game9Crossed").textContent = String(crossings);
    $("game9Best").textContent = String(board.best());
    for (const b of pad.querySelectorAll("button")) b.disabled = state !== "playing" || paused;
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), oldCW = CW;
    W = Math.max(252, Math.round(canvas.clientWidth || 324)); CW = W / COLS;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (oldCW !== CW && Object.keys(lanes).length) { rx = rx / oldCW * CW; buildLanes(); }
    if (state !== "playing" || paused) draw();
  }
  // Each lane is a repeating pattern of objects that slides sideways and wraps around.
  function buildLanes() {
    const faster = Math.min(1 + crossings * 0.12, 2.2);
    lanes = {};
    for (const [r, L] of Object.entries(LANES)) {
      const len = L.len * CW, period = len + L.gap * CW, count = Math.ceil((W + period) / period) + 1;
      const offset = Math.random() * period;   // each lane starts at a random point, so no two games are the same
      lanes[r] = { ...L, len, period, speed: L.speed * faster * (CW / 36), items: Array.from({ length: count }, (_, k) => ({ x: offset + k * period - period, c: pickCoin() })) };
    }
  }
  function home() { rx = Math.floor(COLS / 2) * CW + CW / 2; row = 10; furthest = 10; }

  // ----- moving -----
  function hop(dc, dr) {
    if (state !== "playing" || paused) return;
    const nr = Math.min(Math.max(row + dr, 0), ROWS - 1);
    const nx = Math.min(Math.max(rx + dc * CW, CW / 2), W - CW / 2);
    row = nr; rx = dc ? nx : rx; hopAnim = 0.1;
    if (row < furthest) { score += 10 * (furthest - row); furthest = row; }
    if (row === 0) {   // Confirmed
      score += 50; crossings += 1; flash = 0.4; buildLanes(); home();
    }
    hud();
  }
  function overlaps(lane, x, halfW) {
    const span = lane.period * lane.items.length, inset = lane.kind === "tx" ? 3 : 2;   // match what is drawn, so a hit only counts when the pictures touch
    for (const it of lane.items) {
      let a = ((it.x % span) + span) % span - lane.period;   // wrapped position
      for (const s of [a, a - span, a + span]) if (x + halfW > s + inset && x - halfW < s + lane.len - inset) return true;
    }
    return false;
  }
  function lose(why) {
    lives -= 1; flash = 0.35;
    if (lives <= 0) { end(why); return; }
    home(); hud();
  }
  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; }
    flash = Math.max(0, flash - dt); hopAnim = Math.max(0, hopAnim - dt);
    for (const lane of Object.values(lanes)) for (const it of lane.items) it.x += lane.dir * lane.speed * dt;
    const lane = lanes[row];
    if (lane && lane.kind === "chain") {
      if (!overlaps(lane, rx, 2)) { lose("You fell into a gap in the chain."); if (state !== "playing") return; }
      else { rx += lane.dir * lane.speed * dt; if (rx < 4 || rx > W - 4) { lose("You were carried off the edge."); if (state !== "playing") return; } }
    } else if (lane && lane.kind === "tx") {
      if (overlaps(lane, rx, CW * 0.32)) { lose("A transaction ran you over."); if (state !== "playing") return; }
    }
    hud(); draw();
    raf = requestAnimationFrame(step);
  }

  // ----- drawing -----
  function laneItems(lane, r, fn) {
    const span = lane.period * lane.items.length, y = r * RH;
    for (const it of lane.items) {
      const a = ((it.x % span) + span) % span - lane.period;
      for (const s of [a, a - span]) if (s < W && s + lane.len > 0) fn(s, y, it);
    }
  }
  function message(lines) {
    ctx.fillStyle = "rgba(10,21,18,.8)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
    lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 30 + k * 28, W - 20); });
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (let r = 0; r < ROWS; r++) {
      const L = LANES[r], y = r * RH;
      ctx.fillStyle = r === 0 ? "#1f6f4a" : L && L.kind === "chain" ? "#0b2a3a" : L ? "#1a1f22" : "#16261f";
      ctx.fillRect(0, y, W, RH);
      if (L && L.kind === "tx") { ctx.strokeStyle = "rgba(255,255,255,.15)"; ctx.setLineDash([8, 10]); ctx.beginPath(); ctx.moveTo(0, y + RH); ctx.lineTo(W, y + RH); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 13px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("CONFIRMED", W / 2, RH / 2); ctx.fillText("SAFE", W / 2, 5 * RH + RH / 2);
    ctx.textAlign = "left"; ctx.fillText("START", 8, 10 * RH + RH / 2); ctx.textAlign = "center";   // at the side, where the rhino does not cover it
    ctx.font = "bold 10px system-ui, sans-serif"; ctx.fillStyle = "rgba(243,246,241,.6)";   // lane names sit in the safe row, where nothing covers them
    ctx.textAlign = "left"; ctx.fillText("▲ THE CHAIN", 6, 5 * RH + RH / 2);
    ctx.textAlign = "right"; ctx.fillText("MEMPOOL ▼", W - 6, 5 * RH + RH / 2);
    for (const [r, lane] of Object.entries(lanes)) {
      laneItems(lane, Number(r), (x, y, it) => {
        if (lane.kind === "chain") {   // a block: a box with a chain link at each end
          ctx.fillStyle = "#c99a3a"; ctx.fillRect(x + 2, y + 6, lane.len - 4, RH - 12);
          ctx.strokeStyle = "#f3d58a"; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 6, lane.len - 4, RH - 12);
          ctx.strokeStyle = "#8f9aa3"; ctx.lineWidth = 3;
          for (const cx of [x + 2, x + lane.len - 2]) { ctx.beginPath(); ctx.ellipse(cx, y + RH / 2, 5, 3, 0, 0, Math.PI * 2); ctx.stroke(); }
        } else {                       // a transaction: a coloured capsule marked TX
          ctx.fillStyle = it.c.bg; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x + 3, y + 8, lane.len - 6, RH - 16, 8); else ctx.rect(x + 3, y + 8, lane.len - 6, RH - 16); ctx.fill();   // older browsers: square corners
          // "BTC TX" on one line if it fits; on the short ones, the ticker on top and "TX" under it
          const cx = x + lane.len / 2, room = lane.len - 12;
          ctx.fillStyle = it.c.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.font = "bold 11px system-ui, sans-serif";
          if (ctx.measureText(it.c.t + " TX").width <= room) ctx.fillText(it.c.t + " TX", cx, y + RH / 2 + 1);
          else { ctx.font = "bold 10px system-ui, sans-serif"; ctx.fillText(it.c.t, cx, y + RH / 2 - 4, room + 4); ctx.font = "bold 8px system-ui, sans-serif"; ctx.fillText("TX", cx, y + RH / 2 + 6); }
        }
      });
    }
    if (state !== "idle") {
      const s = Math.min(RH, CW) * 1.05 * (hopAnim > 0 ? 1.12 : 1), y = row * RH + RH / 2;
      if (ART.complete && ART.naturalWidth) ctx.drawImage(ART, rx - s / 2, y - s / 2, s, s * 122 / 128);
      else { ctx.fillStyle = "#d9cfb8"; ctx.beginPath(); ctx.arc(rx, y, s / 2.5, 0, Math.PI * 2); ctx.fill(); }
    }
    if (flash > 0) { ctx.fillStyle = "rgba(242,193,78," + (flash * 0.5).toFixed(2) + ")"; ctx.fillRect(0, 0, W, H); }
    if (state === "idle") message(["Cross the Chain", "Dodge the transactions.", "Ride the blocks to the top."]);
    if (state === "over") message(["Game over", "Score " + score, "Tap Play again"]);
    if (state === "playing" && paused) message(["Paused", "Press Resume to carry on."]);
  }

  // ----- controls -----
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  function go() { if (state === "playing" && !paused && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } }
  function setPaused(on) {
    paused = on && state === "playing";
    if (pauseBtn) { pauseBtn.disabled = state !== "playing"; pauseBtn.textContent = paused ? "Resume" : "Pause"; pauseBtn.setAttribute("aria-pressed", String(paused)); }
    if (paused) { stopLoop(); draw(); } else go();
    hud();
  }
  function start() {
    board.cancel(); resize();
    score = 0; lives = LIVES; crossings = 0; buildLanes(); home();
    state = "playing"; setPaused(false); hud(); startBtn.textContent = "Restart";
    stopLoop(); go();
  }
  let endText = "";
  function end(why) {
    endText = why; state = "over"; stopLoop(); setPaused(false); hud(); draw();
    $("game9Status").textContent = why + " Game over: " + score + " points, " + crossings + (crossings === 1 ? " crossing." : " crossings.");
    startBtn.textContent = "Play again";
    board.offer(score);
  }
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  pad.addEventListener("click", e => { const b = e.target.closest("button"); if (b && DIRS[b.dataset.d]) hop(...DIRS[b.dataset.d]); });
  // a swipe on the game hops in that direction; a plain tap hops up
  let touch = null;
  canvas.addEventListener("pointerdown", e => { e.preventDefault(); touch = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", e => {
    if (!touch) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y; touch = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) { hop(0, -1); return; }
    if (Math.abs(dx) > Math.abs(dy)) hop(dx > 0 ? 1 : -1, 0); else hop(0, dy > 0 ? 1 : -1);
  });
  document.addEventListener("keydown", e => {
    const panel = $("gameCross");
    if (state !== "playing" || paused || !panel || panel.hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[e.key];
    if (k && !e.repeat) { e.preventDefault(); hop(...DIRS[k]); }
  });
  startBtn.addEventListener("click", start);
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
  window.addEventListener("resize", resize);
  const back = () => { resize(); go(); };
  document.addEventListener("visibilitychange", back);
  document.addEventListener("qsew:section", back);
  hud(); resize();
})();
