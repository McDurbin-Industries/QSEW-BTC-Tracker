// Arcade mini-game: "Rhino Stampede". A stopping game: the rhino charges, and the player must bring it to a stop on the target.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The rhino is the owner's "Proof" rhino artwork (img/runner-rhino.webp, also used in Rhino Run). The ground, mud, cliff,
// hills, rocks and trees are drawn here. The rhino runs in front of rocks and behind trees.
//
// THE RULES
//  - Each round the rhino charges to the right, speeding up as it goes.
//  - Hold to DIG IN (hold the button, hold a finger on the game, or hold the space bar): the rhino slows down.
//    Digging in uses stamina, and when stamina runs out the rhino cannot slow down any more.
//  - The runway is 250 m long, from the start line to the cliff edge. In order along it:
//      the runway, then the MUD from 220 m to 240 m (its start and end marked by two red arrows), then the cliff at 250 m.
//      BOULDERS form the rocky edge of the cliff.
//  - The round ends when the rhino stops. The MIDDLE of the rhino (marked with a small gold arrow under it) must stop
//    in the mud. The middle is used, not the horn, because the rhino is longer than the mud.
//      Stop before the mud: "stopped short", a life is lost.
//      Let the middle run past the mud: the rhino charges on, smashes through the boulders and goes over the cliff.
//      A life is lost.
//    The rhino's horn sticks out half a rhino past its middle. The boulders sit right at the cliff edge, just beyond where
//    the horn reaches on the latest good stop, so a good stop never touches them.
//  - A good stop scores 100, plus up to 100 for stopping near the middle of the mud, plus up to 100 for stamina left,
//    rounded to the nearest 10. Each round starts faster, with a little less stamina (never too little to stop in time).
//  - The feeling of speed: hills scroll slower than the ground, grass, rocks and trees flick past, dust and speed lines
//    grow with speed, and the gallop gets faster and bouncier. These are only looks: they do not change the rules.
//  - 3 lives.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game10"), startBtn = $("game10Start"), pauseBtn = $("game10Pause"), digBtn = $("game10Dig");
  if (!canvas || !startBtn || !digBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const H = 240, GROUND = H - 50, PX = 6;                 // 6 pixels on screen per metre
  const ART_H = 36, ART_W = ART_H * 308 / 132, NOSE = 110; // the horn tip is drawn this far from the left edge of the screen
  const ACCEL = 2.2, BRAKE = 9.5, LIVES = 3, RUNWAY = 250, MUD_START = 220, MUD_END = 240;   // metres
  const HALF = ART_W / 2 / PX;                             // half the rhino's length, in metres (the middle is this far behind the horn tip)
  let W = 320, state = "idle", paused = false, raf = 0, last = 0;
  let score = 0, lives = LIVES, round = 0, phase = "ready";   // phase: ready | charging | result
  let rocks = [], trees = [], boulders = [], parts = [], smash = 0;   // scenery for this round (world metres) and flying dust or mud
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
    zoneA = MUD_START; zoneB = MUD_END;
    x = 0; v = Math.min(13 + round, 24); fall = 0;
    staminaMax = Math.max(4.2 - (round - 1) * 0.15, 3.4); stamina = staminaMax;   // never below 3.4 s: enough to stop from top speed (30 m/s ÷ 9.5 = 3.2 s), so every round can be won
    phase = "ready"; wait = 1.0; result = ""; holding = false; parts = [];
    // Scenery. Trees stand in front of the rhino, so none are placed where they could hide the stop at the mud.
    rocks = []; trees = [];
    for (let m = -20; m < zoneA - 3; m += 10 + Math.random() * 18) rocks.push({ m, s: 0.6 + Math.random() * 0.8 });   // no small rocks in the mud or by the boulders
    // the boulders (see below) sit at the cliff edge
    boulders = [];
    // the boulders: a tight pile that forms the edge of the cliff, from just past the horn's reach on a good stop to the edge itself
    const rockFrom = zoneB + HALF + 0.6;
    for (let k = 0; k < 5; k++) boulders.push({ m: rockFrom + k * (RUNWAY - 1.2 - rockFrom) / 4, s: [1.0, 1.3, 0.9, 1.35, 1.1][k], h: k % 2, broken: false });
    for (let m = 5; m < zoneA - 2 * HALF - 6; m += 22 + Math.random() * 26) trees.push({ m, s: 0.8 + Math.random() * 0.5 });   // never near the mud, so a tree can't hide the stop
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
      // dust (or mud, once in the mud) kicked up by the feet: more when faster, and a lot more when digging in
      const inMud = x - HALF >= zoneA && x - HALF <= zoneB + HALF;
      smashBoulders();
      let n = v * dt * (braking ? 3 : 0.8);
      while (n > 0) { if (Math.random() < n) parts.push({ x: NOSE - ART_W * (0.2 + Math.random() * 0.6), y: GROUND - 2, vx: -(30 + Math.random() * 40), vy: -(40 + Math.random() * 90) * (braking ? 1.4 : 0.8), t: 0.6, mud: inMud }); n -= 1; }
      const mid = x - HALF;                                     // x is the horn tip; the rhino is judged by its middle
      if (mid > zoneB) { finish("over"); }                     // the middle has left the zone: the front half is over the cliff
      else if (v <= 0) { v = 0; finish(mid < zoneA ? "short" : "good"); }
    }
    smash = Math.max(0, smash - dt);
    for (const q of parts) { q.t -= dt; q.x += (q.vx - (phase === "charging" ? v * PX : 0)) * dt; q.y += q.vy * dt; q.vy += 300 * dt; }
    parts = parts.filter(q => q.t > 0 && (q.y < GROUND + 4 || q.rock));
    if (phase === "result") {
      if (result === "over" && x < RUNWAY) {           // overshot: charge on through the boulders to the cliff edge
        const s = Math.max(v, 12); x += s * dt; stride += s * dt * 0.9; smashBoulders();
      } else {
        if (result === "over") fall += dt;
        wait -= dt;
      }
      if (wait <= 0) { if (lives <= 0) { end(); return; } newRound(); }
    }
    hud(); draw();
    raf = requestAnimationFrame(step);
  }
  function smashBoulders() {   // the horn reaches a boulder: it smashes into pieces
    for (const b of boulders) if (!b.broken && x >= b.m - 0.3) {
      b.broken = true; smash = 0.25;
      for (let k = 0; k < 14; k++) parts.push({ x: NOSE + (b.m - x) * PX, y: GROUND - 8 - Math.random() * 16, vx: 40 + Math.random() * 120, vy: -(60 + Math.random() * 160), t: 0.9, rock: true });
    }
  }
  function finish(kind) {
    phase = "result"; result = kind; holding = false; wait = 1.6;
    const status = $("game10Status");
    if (kind === "good") {
      const mid = (zoneA + zoneB) / 2, half = (zoneB - zoneA) / 2;
      const aim = Math.max(0, 1 - Math.abs((x - HALF) - mid) / half), left = stamina / staminaMax;
      const pts = Math.round((100 + 100 * aim + 100 * left) / 10) * 10;
      score += pts;
      status.textContent = "Stopped in the mud: +" + pts + " (100, +" + Math.round(100 * aim) + " for aim, +" + Math.round(100 * left) + " for stamina left).";
    } else {
      lives -= 1;
      status.textContent = (kind === "short" ? "Stopped short of the mud." : "Over the cliff!") + (lives > 0 ? " " + lives + (lives === 1 ? " life" : " lives") + " left." : "");
    }
    hud();
  }

  // ----- drawing: the ground, mud, cliff and scenery are simple original shapes -----
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const fast = Math.max(0, Math.min(1, v / 30));                              // 0 standing still, 1 top speed
    const shake = (phase === "charging" && v > 20 ? (Math.random() - 0.5) * (v - 20) * 0.35 : 0) + (smash > 0 ? (Math.random() - 0.5) * 10 : 0);   // a slight shake near top speed, a big one when boulders smash
    ctx.save(); ctx.translate(0, shake);
    const g = ctx.createLinearGradient(0, 0, 0, GROUND); g.addColorStop(0, "#0b1a16"); g.addColorStop(1, "#163428");
    ctx.fillStyle = g; ctx.fillRect(0, -10, W, H + 20);
    const cam = x * PX - NOSE;                       // the world scrolls so the horn tip stays at NOSE
    const sx = m => m * PX - cam;
    const cliff = sx(RUNWAY);                        // the cliff edge, 250 m from the start line
    // far hills, then nearer hills: they scroll slower than the ground, which makes the ground feel fast
    for (const [f, col, base, amp] of [[0.12, "#10271f", GROUND - 64, 14], [0.3, "#143127", GROUND - 34, 10]]) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, GROUND);
      for (let px = 0; px <= W + 8; px += 8) { const w = px + cam * f; ctx.lineTo(px, base - Math.sin(w / 70) * amp - Math.sin(w / 27) * amp * 0.4); }
      ctx.lineTo(W, GROUND); ctx.closePath(); ctx.fill();
    }
    // ground up to the cliff edge, then a drop
    const gEnd = Math.max(0, Math.min(W, cliff));
    ctx.fillStyle = "#3a2e22"; ctx.fillRect(0, GROUND, gEnd, H - GROUND + 10);
    ctx.fillStyle = "#5a4630"; ctx.fillRect(0, GROUND, gEnd, 4);
    if (cliff < W) { ctx.fillStyle = "#06100d"; ctx.fillRect(cliff, GROUND, W - cliff, H - GROUND + 10); ctx.fillStyle = "#2a2018"; ctx.fillRect(cliff - 3, GROUND, 3, H - GROUND + 10); }
    // grass tufts every 3 m: they flick past at full ground speed
    ctx.strokeStyle = "#4b6b3a"; ctx.lineWidth = 1.5;
    for (let m = Math.floor(cam / PX / 3) * 3; sx(m) < W; m += 3) { const tx = sx(m) + ((m * 7) % 5); if (tx < cliff - 4 && (m < zoneA || m > zoneB)) { ctx.beginPath(); ctx.moveTo(tx, GROUND); ctx.lineTo(tx - 2, GROUND - 6); ctx.moveTo(tx, GROUND); ctx.lineTo(tx + 2, GROUND - 7); ctx.stroke(); } }
    // distance markers every 10 m
    ctx.fillStyle = "rgba(243,246,241,.35)"; ctx.font = "10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (let m = Math.floor(cam / PX / 10) * 10; sx(m) < W; m += 10) if (sx(m) < cliff) { ctx.fillRect(sx(m), GROUND + 6, 1, 8); ctx.fillText(m + "m", sx(m), GROUND + 16); }
    // the MUD: a muddy patch with puddles, and a red arrow pointing down at it
    const za = sx(zoneA), zb = sx(zoneB);
    if (zb > 0 && za < W) {
      ctx.fillStyle = "#4a2f17"; ctx.beginPath(); ctx.ellipse((za + zb) / 2, GROUND + 2, (zb - za) / 2 + 4, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#33200f";
      for (let k = 0; k < 3; k++) { const px = za + (zb - za) * (0.2 + 0.3 * k); ctx.beginPath(); ctx.ellipse(px, GROUND + 2, Math.max(3, (zb - za) * 0.09), 2.5, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(za + (zb - za) * 0.3, GROUND, Math.max(3, (zb - za) * 0.15), 1.5);
      const ay = GROUND - 64 + Math.sin(performance.now() / 180) * 4;   // the arrows bob gently so the eye finds them
      for (const ax of [za, zb]) {                                       // one red arrow at the start of the mud, one at the end
        ctx.fillStyle = "#ff3b3b"; ctx.strokeStyle = "#0a1512"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(ax - 6, ay - 26); ctx.lineTo(ax + 6, ay - 26); ctx.lineTo(ax + 6, ay - 8); ctx.lineTo(ax + 14, ay - 8); ctx.lineTo(ax, ay + 8); ctx.lineTo(ax - 14, ay - 8); ctx.lineTo(ax - 6, ay - 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    // rocks: behind the rhino
    for (const r of rocks) { const rx = sx(r.m); if (rx > -30 && rx < Math.min(W + 30, cliff - 6)) { ctx.fillStyle = "#6d6a62"; ctx.beginPath(); ctx.ellipse(rx, GROUND - 4 * r.s, 12 * r.s, 8 * r.s, 0, Math.PI, 0); ctx.lineTo(rx + 12 * r.s, GROUND); ctx.lineTo(rx - 12 * r.s, GROUND); ctx.fill(); ctx.fillStyle = "#8a867c"; ctx.beginPath(); ctx.ellipse(rx - 3 * r.s, GROUND - 7 * r.s, 5 * r.s, 3 * r.s, -0.3, 0, Math.PI * 2); ctx.fill(); } }
    // speed lines behind the rhino: more and longer the faster it goes
    if (phase === "charging" && v > 6) {
      ctx.strokeStyle = "rgba(243,246,241," + (0.15 + 0.35 * fast).toFixed(2) + ")"; ctx.lineWidth = 1.5;
      const n = Math.floor(v / 3);
      for (let k = 0; k < n; k++) { const ly = GROUND - 6 - ((k * 37 + Math.floor(stride * 3)) % 34), lx = NOSE - ART_W - 6 - ((k * 53) % 40); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - 10 - v * 1.6, ly); ctx.stroke(); }
    }
    // the rhino: its horn tip is at NOSE. It bounces more and leans forward the faster it goes, and leans back when digging in.
    ctx.save();
    const run = phase === "charging" && v > 0;
    const bob = run ? Math.abs(Math.sin(stride * 1.6)) * (1 + 4 * fast) : 0;
    ctx.translate(NOSE - ART_W / 2, GROUND - bob + fall * fall * 400);
    if (result === "over") ctx.rotate(Math.min(fall * 2, 1.1));
    else if (run) ctx.rotate(holding && stamina > 0 ? -0.07 : 0.05 * fast);
    if (ART.complete && ART.naturalWidth) ctx.drawImage(ART, -ART_W / 2, -ART_H, ART_W, ART_H);
    else { ctx.fillStyle = "#e2dccd"; ctx.fillRect(-ART_W / 2, -ART_H + 8, ART_W - 10, ART_H - 8); }
    ctx.restore();
    if (result !== "over") {                         // the gold arrow under the rhino's middle: this is the point that must stop in the mud
      const mx = NOSE - ART_W / 2;
      ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.moveTo(mx, GROUND + 1); ctx.lineTo(mx - 6, GROUND + 11); ctx.lineTo(mx + 6, GROUND + 11); ctx.closePath(); ctx.fill();
    }
    // dust and mud kicked up by the feet
    // the boulders: in front of the rhino until it smashes them
    for (const b of boulders) {
      if (b.broken) continue;
      const bx = sx(b.m), r = 13 * b.s; if (bx < -30 || bx > W + 30) continue;
      ctx.fillStyle = b.h ? "#5d5a53" : "#757168"; ctx.beginPath(); ctx.ellipse(bx, GROUND - r * 0.85, r * 1.1, r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#2b2925"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.beginPath(); ctx.ellipse(bx - r * 0.35, GROUND - r * 1.3, r * 0.35, r * 0.2, -0.4, 0, Math.PI * 2); ctx.fill();
    }
    for (const q of parts) {
      if (q.rock) { ctx.fillStyle = "rgba(117,113,104," + Math.min(1, q.t / 0.5).toFixed(2) + ")"; ctx.fillRect(q.x, q.y, 6, 6); continue; }
      ctx.fillStyle = q.mud ? "rgba(74,47,23," + (q.t / 0.6).toFixed(2) + ")" : "rgba(217,199,176," + (0.6 * q.t / 0.6).toFixed(2) + ")"; ctx.fillRect(q.x, q.y, q.mud ? 5 : 4, q.mud ? 5 : 4);
    }
    // trees: in front of the rhino, so it runs behind them
    for (const t of trees) {
      const tx = sx(t.m); if (tx < -40 || tx > Math.min(W + 40, cliff - 10)) continue;
      ctx.fillStyle = "#3b2a1a"; ctx.fillRect(tx - 4 * t.s, GROUND - 46 * t.s, 8 * t.s, 50 * t.s);
      ctx.fillStyle = "#1f5a36"; for (const [dx, dy, r] of [[0, -62, 20], [-14, -48, 14], [14, -48, 14], [0, -42, 16]]) { ctx.beginPath(); ctx.arc(tx + dx * t.s, GROUND + dy * t.s, r * t.s, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#2c7a49"; ctx.beginPath(); ctx.arc(tx - 6 * t.s, GROUND - 68 * t.s, 8 * t.s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();   // end of the shake
    // speed and stamina
    ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 13px system-ui, sans-serif";
    if (state !== "idle") {
      ctx.fillText("Speed " + Math.round(v * 3.6) + " km/h", 8, 8);
      ctx.fillText("Stamina", 8, 28);
      ctx.fillStyle = "#0a1512"; ctx.fillRect(70, 30, 100, 10);
      ctx.fillStyle = stamina / staminaMax > 0.3 ? "#4ade80" : "#ff6b6b"; ctx.fillRect(70, 30, 100 * stamina / (staminaMax || 1), 10);
      ctx.strokeStyle = "#f3f6f1"; ctx.lineWidth = 1; ctx.strokeRect(70, 30, 100, 10);
      ctx.textAlign = "right"; ctx.fillStyle = "#f3f6f1";
      const toGo = zoneA - (x - HALF); ctx.fillText(toGo > 0 ? "Mud in " + Math.ceil(toGo) + " m" : (x - HALF) <= zoneB ? "In the mud!" : "Past the mud!", W - 8, 8);
    }
    const msg = (lines) => {
      ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
      lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 24 + k * 28, W - 20); });
    };
    if (state === "idle") msg(["Rhino Stampede", "Hold to dig in and slow the charge.", "Stop the gold arrow in the mud."]);
    else if (state === "over") msg(["Game over", "Score " + score, "Tap Play again"]);
    else if (paused) msg(["Paused", "Press Resume to carry on."]);
    else if (phase === "ready") msg(["Round " + round, "Get ready…"]);
    else if (phase === "result" && (result !== "over" || fall > 0.35)) msg([result === "good" ? "Stuck in the mud!" : result === "short" ? "Stopped short" : "Over the cliff!", ""]);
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
