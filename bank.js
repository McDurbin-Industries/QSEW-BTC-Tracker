// Arcade mini-game: "Break the Bank". A brick-breaking game: the rhino wants the coin, and headbutts it up into the bank's wall.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The rhino is Roots Rhinos artwork from the site's owner (img/bank-rhino.webp). The coin and the bank bricks are drawn here.
//
// THE RULES
//  - The player moves the rhino left and right along the bottom (drag a finger, or the arrow keys).
//  - A coin bounces around. When it comes down, the rhino headbutts it back up. Where it hits the rhino sets the angle:
//    the middle sends it straight up, the edges send it off to the side.
//  - Each brick the coin smashes is +10. Clear the wall and a new, taller wall appears and the coin gets a little faster.
//  - If the coin falls past the rhino, a life is lost. 3 lives.
//  - Tap the game (or press the space bar) to launch the coin from the rhino's horn.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game8"), startBtn = $("game8Start"), pauseBtn = $("game8Pause");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const H = 440, LIVES = 3, COLS = 7, BRICK_H = 18, GAP = 4, TOP = 44, R = 8;
  const RH = 58, RW = RH * 1340 / 1270;          // the rhino picture's shape
  const SPEED0 = 300, SPEED_STEP = 30, SPEED_MAX = 560;
  let W = 320, state = "idle", paused = false, raf = 0, last = 0;
  let score = 0, lives = LIVES, level = 1, bricks = [], coin = null, rx = 160, keys = { l: false, r: false }, bump = 0, flash = 0;

  const ART = new Image(); ART.decoding = "async"; ART.src = "./img/bank-rhino.webp"; ART.onload = () => { if (state !== "playing" || paused) draw(); };
  const board = window.QSEWScores.create({ key: "qsew-scores-bank", game: "bank", note: "score8Note", form: "score8Form", input: "score8Name", save: "score8Save", label: "score8FormLabel", body: "score8Body", onChange: () => hud() });

  function hud() {
    $("game8Score").textContent = String(score);
    $("game8Lives").textContent = state === "idle" ? "—" : String(lives);
    $("game8Level").textContent = state === "idle" ? "—" : String(level);
    $("game8Best").textContent = String(board.best());
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), oldW = W;
    W = Math.max(260, Math.round(canvas.clientWidth || 320));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (oldW !== W && bricks.length) layoutBricks();
    rx = Math.min(Math.max(rx * W / oldW, RW / 2), W - RW / 2);
    if (state !== "playing" || paused) draw();
  }
  // ----- the wall -----
  let rowsNow = 4;
  function buildWall() {
    rowsNow = Math.min(3 + level, 8);
    bricks = [];
    for (let r = 0; r < rowsNow; r++) for (let c = 0; c < COLS; c++) bricks.push({ r, c, alive: true });
    layoutBricks();
  }
  function layoutBricks() {
    const bw = (W - 16 - GAP * (COLS - 1)) / COLS;
    for (const b of bricks) { b.x = 8 + b.c * (bw + GAP); b.y = TOP + b.r * (BRICK_H + GAP); b.w = bw; b.h = BRICK_H; }
  }
  const speed = () => Math.min(SPEED0 + SPEED_STEP * (level - 1), SPEED_MAX);
  const rhinoTop = () => H - 8 - RH;
  function park() { coin = { x: rx, y: rhinoTop() - R - 2, vx: 0, vy: 0, stuck: true }; }
  function launch() {
    if (!coin || !coin.stuck || state !== "playing" || paused) return;
    const a = (-0.25 + Math.random() * 0.5) - Math.PI / 2, s = speed();
    coin.vx = Math.cos(a) * s; coin.vy = Math.sin(a) * s; coin.stuck = false;
  }

  // ----- moving -----
  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.04); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; }
    const move = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    if (move) rx = Math.min(Math.max(rx + move * 420 * dt, RW / 2), W - RW / 2);
    bump = Math.max(0, bump - dt); flash = Math.max(0, flash - dt);
    if (coin.stuck) { coin.x = rx; coin.y = rhinoTop() - R - 2; }
    else {
      const n = Math.ceil(Math.hypot(coin.vx, coin.vy) * dt / 4);   // small steps so the coin never skips through a brick
      for (let k = 0; k < n; k++) { if (!advance(dt / n)) return; }
    }
    hud(); draw();
    raf = requestAnimationFrame(step);
  }
  function advance(dt) {
    coin.x += coin.vx * dt; coin.y += coin.vy * dt;
    if (coin.x < R) { coin.x = R; coin.vx = Math.abs(coin.vx); }
    if (coin.x > W - R) { coin.x = W - R; coin.vx = -Math.abs(coin.vx); }
    if (coin.y < R) { coin.y = R; coin.vy = Math.abs(coin.vy); }
    // the rhino: only when the coin is coming down onto the top of the head
    const top = rhinoTop() + 6;
    if (coin.vy > 0 && coin.y + R >= top && coin.y + R <= top + 18 && Math.abs(coin.x - rx) <= RW / 2 + R * 0.5) {
      const off = Math.max(-1, Math.min(1, (coin.x - rx) / (RW / 2)));   // -1 left edge, 0 middle, 1 right edge
      const a = -Math.PI / 2 + off * 1.05, s = speed();
      coin.vx = Math.cos(a) * s; coin.vy = Math.sin(a) * s; coin.y = top - R; bump = 0.15;
    }
    // bricks
    for (const b of bricks) {
      if (!b.alive) continue;
      const cx = Math.max(b.x, Math.min(coin.x, b.x + b.w)), cy = Math.max(b.y, Math.min(coin.y, b.y + b.h));
      const dx = coin.x - cx, dy = coin.y - cy;
      if (dx * dx + dy * dy > R * R) continue;
      b.alive = false; score += 10;
      if (Math.abs(dx) > Math.abs(dy)) coin.vx = dx > 0 ? Math.abs(coin.vx) : -Math.abs(coin.vx);
      else coin.vy = dy > 0 ? Math.abs(coin.vy) : -Math.abs(coin.vy);
      if (bricks.every(x => !x.alive)) { level += 1; buildWall(); park(); flash = 0.4; }
      break;   // one brick per small step
    }
    if (coin.y - R > H) {   // fell past the rhino
      lives -= 1;
      if (lives <= 0) { end(); return false; }
      park(); flash = 0.3;
    }
    return true;
  }

  // ----- drawing: the coin and bricks are simple original shapes -----
  function drawBrick(b) {
    const hue = ["#c99a3a", "#b98a2f", "#a87b28", "#987023", "#8b6a2a", "#7f6431", "#6f5a33", "#5f5035"][b.r % 8];
    ctx.fillStyle = hue; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.fillRect(b.x, b.y, b.w, 3);
    ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(b.x, b.y + b.h - 3, b.w, 3);
  }
  function drawCoin(x, y) {
    ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#b8862a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, R - 2.5, 0, Math.PI * 2); ctx.stroke();
  }
  function message(lines) {
    ctx.fillStyle = "rgba(10,21,18,.78)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
    lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 30 + k * 28, W - 20); });
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 13px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("THE BANK", W / 2, 22);
    for (const b of bricks) if (b.alive) drawBrick(b);
    if (coin) drawCoin(coin.x, coin.y);
    const y = rhinoTop() - (bump > 0 ? 6 : 0);
    if (ART.complete && ART.naturalWidth) ctx.drawImage(ART, rx - RW / 2, y, RW, RH);
    else { ctx.fillStyle = "#d9cfb8"; ctx.fillRect(rx - RW / 2, y + 10, RW, RH - 10); }
    if (flash > 0) { ctx.fillStyle = "rgba(242,193,78," + (flash * 0.5).toFixed(2) + ")"; ctx.fillRect(0, 0, W, H); }
    if (state === "playing" && coin && coin.stuck && !paused) { ctx.fillStyle = "#f3f6f1"; ctx.font = "14px system-ui, sans-serif"; ctx.fillText("Tap to launch the coin", W / 2, H / 2 + 40); }
    if (state === "idle") message(["Break the Bank", "The rhino wants the coin.", "Headbutt it into the bank. Don't let it drop."]);
    if (state === "over") message(["Game over", "Score " + score, "Tap Play again"]);
    if (state === "playing" && paused) message(["Paused", "Press Resume to carry on."]);
  }

  // ----- controls -----
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  function go() { if (state === "playing" && !paused && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } }
  function setPaused(on) {
    paused = on && state === "playing";
    if (pauseBtn) { pauseBtn.disabled = state !== "playing"; pauseBtn.textContent = paused ? "Resume" : "Pause"; pauseBtn.setAttribute("aria-pressed", String(paused)); }
    if (paused) { stopLoop(); keys.l = keys.r = false; draw(); } else go();
  }
  function start() {
    board.cancel(); resize();
    score = 0; lives = LIVES; level = 1; rx = W / 2; buildWall(); park();
    state = "playing"; setPaused(false); hud(); startBtn.textContent = "Restart";
    stopLoop(); go();
  }
  function end() {
    state = "over"; stopLoop(); setPaused(false); hud(); draw();
    startBtn.textContent = "Play again";
    board.offer(score);
  }
  function aim(e) {
    if (state !== "playing" || paused) return;
    const rect = canvas.getBoundingClientRect();
    rx = Math.min(Math.max((e.clientX - rect.left) * W / rect.width, RW / 2), W - RW / 2);
  }
  canvas.addEventListener("pointerdown", e => { e.preventDefault(); aim(e); launch(); });
  canvas.addEventListener("pointermove", e => { if (e.pointerType === "mouse" || e.buttons) aim(e); });
  document.addEventListener("keydown", e => {
    const panel = $("gameBank");
    if (state !== "playing" || paused || !panel || panel.hidden || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowLeft") { keys.l = true; e.preventDefault(); }
    if (e.key === "ArrowRight") { keys.r = true; e.preventDefault(); }
    if (e.key === " ") { launch(); e.preventDefault(); }
  });
  document.addEventListener("keyup", e => { if (e.key === "ArrowLeft") keys.l = false; if (e.key === "ArrowRight") keys.r = false; });
  startBtn.addEventListener("click", start);
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
  window.addEventListener("resize", resize);
  const back = () => { resize(); go(); };
  document.addEventListener("visibilitychange", back);
  document.addEventListener("qsew:section", back);
  hud(); resize();
})();
