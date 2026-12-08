// Arcade mini-game: "Rhino Stampede". A stopping game: the rhino charges, and the player must bring it to a stop on the target.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The rhino is the owner's "Proof" rhino artwork (img/runner-rhino.webp, also used in Rhino Run). The ground, target and cliff are drawn here.
//
// THE RULES
//  - Each round the rhino charges to the right, speeding up as it goes.
//  - Hold to DIG IN (hold the button, hold a finger on the game, or hold the space bar): the rhino slows down.
//    Digging in uses stamina, and when stamina runs out the rhino cannot slow down any more.
//  - The round ends when the rhino stops. The tip of its horn must stop inside the green STOP zone.
//      Stop before the zone: "stopped short", a life is lost.
//      Run past the zone: it goes over the cliff, a life is lost.
//  - A good stop scores 100, plus up to 100 for stopping near the middle of the zone, plus up to 100 for stamina left,
//    rounded to the nearest 10. Each round starts faster, with a narrower zone.
//  - 3 lives.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game10"), startBtn = $("game10Start"), pauseBtn = $("game10Pause"), digBtn = $("game10Dig");
  if (!canvas || !startBtn || !digBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const H = 240, GROUND = H - 50, PX = 6;                 // 6 pixels on screen per metre
  const ART_H = 36, ART_W = ART_H * 308 / 132, NOSE = 110; // the horn tip is drawn this far from the left edge of the screen
  const ACCEL = 2.2, BRAKE = 9.5, LIVES = 3;
  let W = 320, state = "idle", paused = false, raf = 0, last = 0;
  let score = 0, lives = LIVES, round = 0, phase = "ready";   // phase: ready | charging | result
  let x = 0, v = 0, stamina = 0, staminaMax = 0, zoneA = 0, zoneB = 0, holding = false, wait = 0, result = "", fall = 0, stride = 0;

  const ART = new Image(); ART.decoding = "async"; ART.src = "./img/runner-rhino.webp"; ART.onload = () => { if (state !== "playing" || paused) draw(); };
  const board = window.QSEWScores.create({ key: "qsew-scores-stampede", game: "stampede", note: "score10Note", form: "score10Form", input: "score10Name", save: "score10Save", label: "score10FormLabel", body: "score10Body", onChange: () => hud() });

  function hud() {
    $("game10Score").textContent = String(score);
    $("game10Lives").textContent = state === "idle" ? "—" : String(lives);
    $("game10Round").textContent = state === "idle" ? "—" : String(round);
    $("game10Best").textContent = String(board.best());
    digBtn.disabled = !(state === "playing" && !paused && phase === "charging");
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(260, Math.round(canvas.clientWidth || 320));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state !== "playing" || paused) draw();
  }
  function newRound() {
    round += 1;
    const width = Math.max(14 - (round - 1) * 1.2, 5);          // metres
    zoneA = 60 + Math.random() * 60; zoneB = zoneA + width;
    x = 0; v = Math.min(13 + round, 24); fall = 0;
    staminaMax = Math.max(4.2 - (round - 1) * 0.15, 3.4); stamina = staminaMax;   // never below 3.4 s: enough to stop from top speed (30 m/s ÷ 9.5 = 3.2 s), so every round can be won
    phase = "ready"; wait = 1.0; result = ""; holding = false;
    hud();
  }

  // ----- moving -----
  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; }
    if (phase === "ready") { wait -= dt; if (wait <= 0) { phase = "charging"; hud(); } }
    else if (phase === "charging") {
      const braking = holding && stamina > 0;
      if (braking) { v -= BRAKE * dt; stamina = Math.max(0, stamina - dt); }
      else v = Math.min(v + ACCEL * dt, 30);
      x += Math.max(v, 0) * dt; stride += Math.max(v, 0) * dt * 0.9;
      if (x > zoneB) { finish("over"); }                       // past the zone: over the cliff
      else if (v <= 0) { v = 0; finish(x < zoneA ? "short" : "good"); }
    } else if (phase === "result") {
      if (result === "over") fall += dt;
      wait -= dt;
      if (wait <= 0) { if (lives <= 0) { end(); return; } newRound(); }
    }
    hud(); draw();
    raf = requestAnimationFrame(step);
  }
  function finish(kind) {
    phase = "result"; result = kind; holding = false; wait = 1.6;
    const status = $("game10Status");
    if (kind === "good") {
      const mid = (zoneA + zoneB) / 2, half = (zoneB - zoneA) / 2;
      const aim = Math.max(0, 1 - Math.abs(x - mid) / half), left = stamina / staminaMax;
      const pts = Math.round((100 + 100 * aim + 100 * left) / 10) * 10;
      score += pts;
      status.textContent = "Stopped on target: +" + pts + " (100, +" + Math.round(100 * aim) + " for aim, +" + Math.round(100 * left) + " for stamina left).";
    } else {
      lives -= 1;
      status.textContent = (kind === "short" ? "Stopped short of the zone." : "Over the cliff!") + (lives > 0 ? " " + lives + (lives === 1 ? " life" : " lives") + " left." : "");
    }
    hud();
  }

  // ----- drawing: the ground, zone and cliff are simple original shapes -----
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, GROUND); g.addColorStop(0, "#0b1a16"); g.addColorStop(1, "#163428");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const cam = x * PX - NOSE;                       // the world scrolls so the horn tip stays at NOSE
    const sx = m => m * PX - cam;
    const cliff = sx(zoneB);
    // ground up to the cliff edge, then a drop
    ctx.fillStyle = "#3a2e22"; ctx.fillRect(0, GROUND, Math.max(0, Math.min(W, cliff)), H - GROUND);
    ctx.fillStyle = "#5a4630"; ctx.fillRect(0, GROUND, Math.max(0, Math.min(W, cliff)), 4);
    if (cliff < W) { ctx.fillStyle = "#06100d"; ctx.fillRect(cliff, GROUND, W - cliff, H - GROUND); ctx.fillStyle = "#2a2018"; ctx.fillRect(cliff - 3, GROUND, 3, H - GROUND); }
    // distance markers every 10 m
    ctx.fillStyle = "rgba(243,246,241,.35)"; ctx.font = "10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (let m = Math.floor(cam / PX / 10) * 10; sx(m) < W; m += 10) if (sx(m) < cliff) { ctx.fillRect(sx(m), GROUND + 6, 1, 8); ctx.fillText(m + "m", sx(m), GROUND + 16); }
    // the STOP zone
    const za = sx(zoneA), zb = sx(zoneB);
    if (zb > 0 && za < W) {
      ctx.fillStyle = "rgba(74,222,128,.35)"; ctx.fillRect(za, GROUND - 70, zb - za, 70);
      ctx.fillStyle = "#4ade80"; ctx.fillRect(za, GROUND, zb - za, 4);
      ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 12px system-ui, sans-serif"; ctx.textBaseline = "bottom"; ctx.fillText("STOP", (za + zb) / 2, GROUND - 74);
    }
    // the rhino: its horn tip is at NOSE; it tips over the edge after going over the cliff
    ctx.save();
    const bob = phase === "charging" && v > 0 ? Math.abs(Math.sin(stride)) * 2 : 0;
    ctx.translate(NOSE, GROUND - bob + fall * fall * 400);
    if (result === "over") ctx.rotate(Math.min(fall * 2, 1.1));
    if (ART.complete && ART.naturalWidth) ctx.drawImage(ART, -ART_W, -ART_H, ART_W, ART_H);
    else { ctx.fillStyle = "#e2dccd"; ctx.fillRect(-ART_W, -ART_H + 8, ART_W - 10, ART_H - 8); }
    ctx.restore();
    if (holding && phase === "charging" && stamina > 0) {      // dust kicked up while digging in
      ctx.fillStyle = "rgba(217,199,176,.6)";
      for (let k = 0; k < 5; k++) ctx.fillRect(NOSE - ART_W + 6 - Math.random() * 30, GROUND - 4 - Math.random() * 10, 4, 4);
    }
    // speed and stamina
    ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 13px system-ui, sans-serif";
    if (state !== "idle") {
      ctx.fillText("Speed " + Math.round(v * 3.6) + " km/h", 8, 8);
      ctx.fillText("Stamina", 8, 28);
      ctx.fillStyle = "#0a1512"; ctx.fillRect(70, 30, 100, 10);
      ctx.fillStyle = stamina / staminaMax > 0.3 ? "#4ade80" : "#ff6b6b"; ctx.fillRect(70, 30, 100 * stamina / (staminaMax || 1), 10);
      ctx.strokeStyle = "#f3f6f1"; ctx.lineWidth = 1; ctx.strokeRect(70, 30, 100, 10);
      ctx.textAlign = "right"; ctx.fillStyle = "#f3f6f1";
      const toGo = zoneA - x; ctx.fillText(toGo > 0 ? "Zone in " + Math.ceil(toGo) + " m" : "In the zone!", W - 8, 8);
    }
    const msg = (lines) => {
      ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
      lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 24 + k * 28, W - 20); });
    };
    if (state === "idle") msg(["Rhino Stampede", "Hold to dig in and slow the charge.", "Stop with the horn in the green zone."]);
    else if (state === "over") msg(["Game over", "Score " + score, "Tap Play again"]);
    else if (paused) msg(["Paused", "Press Resume to carry on."]);
    else if (phase === "ready") msg(["Round " + round, "Get ready…"]);
    else if (phase === "result") msg([result === "good" ? "On target!" : result === "short" ? "Stopped short" : "Over the cliff!", ""]);
  }

  // ----- controls -----
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  function go() { if (state === "playing" && !paused && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } }
  function setPaused(on) {
    paused = on && state === "playing"; holding = false;
    if (pauseBtn) { pauseBtn.disabled = state !== "playing"; pauseBtn.textContent = paused ? "Resume" : "Pause"; pauseBtn.setAttribute("aria-pressed", String(paused)); }
    if (paused) { stopLoop(); draw(); } else go();
    hud();
  }
  function start() {
    board.cancel(); resize();
    score = 0; lives = LIVES; round = 0; $("game10Status").textContent = "";
    state = "playing"; newRound(); setPaused(false); startBtn.textContent = "Restart";
    stopLoop(); go();
  }
  function end() {
    state = "over"; stopLoop(); setPaused(false); hud(); draw();
    startBtn.textContent = "Play again";
    $("game10Status").textContent = "Game over: " + score + " points in " + round + (round === 1 ? " round." : " rounds.");
    board.offer(score);
  }
  const press = e => { if (e) e.preventDefault(); if (state === "playing" && !paused) holding = true; };
  const release = () => { holding = false; };
  for (const el of [canvas, digBtn]) {
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("pointerleave", release);
  }
  digBtn.addEventListener("contextmenu", e => e.preventDefault());   // a long press on a phone must not open a menu
  document.addEventListener("keydown", e => {
    const panel = $("gameStampede");
    if (e.key !== " " || !panel || panel.hidden || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
    e.preventDefault(); press();
  });
  document.addEventListener("keyup", e => { if (e.key === " ") release(); });
  startBtn.addEventListener("click", start);
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
  window.addEventListener("resize", resize);
  window.addEventListener("blur", release);
  const back = () => { resize(); go(); };
  document.addEventListener("visibilitychange", back);
  document.addEventListener("qsew:section", back);
  hud(); resize();
})();
