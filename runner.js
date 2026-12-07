// Arcade mini-game: "Rhino Run". An endless runner: the rhino runs by itself and the player taps.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The rhino is the owner's "Proof" rhino artwork (img/runner-rhino.webp: the same shape, shown in a light colour so it stands out on the dark background).
// The walls, trees and water are drawn here from simple shapes. If the picture cannot load, a simple drawn rhino is used instead.
//
// THE RULES
//  - The rhino runs to the right by itself and slowly speeds up.
//  - Walls: tap just before one to BASH through it (+10).
//  - Run into a wall without bashing and the rhino's horn breaks (the wall falls, no points). Do it a second time and the game is over.
//  - Trees are scenery: the rhino runs behind them. They cannot be bashed, they give no points and they do no harm.
//  - A bash lasts a moment, then the rhino needs a moment to catch its breath before it can bash again. So tapping non-stop does not work on land.
//  - Water: the rhino cannot bash water. While it is in the water it slowly sinks, and every tap pushes it back up.
//    Keep tapping to stay afloat. Sink and the game is over. Getting across is +10.
//  - The score is 10 for every wall bashed and every stretch of water crossed.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game5"), startBtn = $("game5Start"), pauseBtn = $("game5Pause");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const H = 260, GROUND = H - 46, RX = 74;                 // playfield height, where the ground is, and where the rhino stands
  const SPEED_START = 230, SPEED_GAIN = 6, SPEED_MAX = 520; // pixels a second; gains SPEED_GAIN every second
  const BASH_TIME = 0.38, BREATH_TIME = 0.4;                // seconds a bash lasts, then seconds before the next one
  const SINK_RATE = 0.85, TAP_LIFT = 0.34;                  // float goes from 1 (on top) to 0 (sunk): it drops by SINK_RATE a second and each tap adds TAP_LIFT
  let W = 320, state = "idle", paused = false, last = 0, raf = 0;   // state: idle | playing | over
  let score = 0, elapsed = 0, speed = SPEED_START, things = [], bits = [], nextIn = 0, lastKind = "";
  let bash = 0, breath = 0, float = 1, inWater = null, stride = 0, overText = "";
  let hornBroken = false, flash = 0;   // the horn breaks on the first wall hit without a bash; flash is a short red blink when that happens

  const ART = new Image(); ART.decoding = "async"; ART.src = "./img/runner-rhino.webp"; ART.onload = () => { if (state !== "playing" || paused) draw(); };
  const ART_BROKEN = new Image(); ART_BROKEN.decoding = "async"; ART_BROKEN.src = "./img/runner-rhino-broken.webp";   // the same picture with the big horn snapped off
  const ART_H = 46, ART_W = ART_H * 308 / 132;   // the picture is 308 x 132

  const board = window.QSEWScores.create({ key: "qsew-scores-runner", game: "runner", note: "score5Note", form: "score5Form", input: "score5Name", save: "score5Save", label: "score5FormLabel", body: "score5Body", onChange: () => hud() });

  function hud() {
    $("game5Score").textContent = String(score);
    $("game5Horn").textContent = state === "idle" ? "—" : hornBroken ? "broken" : "whole";
    $("game5Best").textContent = String(board.best());
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(240, Math.round(canvas.clientWidth || 320));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state !== "playing" || paused) draw();
  }

  // ----- the world -----
  function spawn() {
    const roll = Math.random();
    let kind = roll < 0.48 ? "wall" : roll < 0.75 ? "tree" : "water";
    if (kind === "water" && (lastKind === "water" || elapsed < 4)) kind = "wall";   // never two stretches of water in a row, and none in the first seconds
    const w = kind === "water" ? speed * (1.2 + Math.random() * 1.0) : kind === "wall" ? 24 : 16;
    things.push({ kind, x: W + 30, w, done: false });
    lastKind = kind;
    const ease = Math.max(0.75, 1.25 - elapsed / 90);                                // gaps shrink a little as the game goes on
    nextIn = w + speed * (kind === "water" ? 1.0 : 0.95 + Math.random() * 0.9) * ease;   // distance until the next thing appears
  }
  function burst(x, colors) {
    for (let k = 0; k < 12; k++) bits.push({ x, y: GROUND - 10 - Math.random() * 50, vx: 60 + Math.random() * 220, vy: -160 - Math.random() * 180, c: colors[k % colors.length], t: 0.7 });
  }
  function tap() {
    if (state !== "playing" || paused) return;
    if (inWater) { float = Math.min(1, float + TAP_LIFT); return; }   // in the water a tap is a paddle, not a bash
    if (breath <= 0) { bash = BASH_TIME; breath = BASH_TIME + BREATH_TIME; }
  }

  function step(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    if (!canvas.offsetParent || document.hidden) { stopLoop(); return; }   // page hidden or another game showing: wait
    elapsed += dt; speed = Math.min(SPEED_START + SPEED_GAIN * elapsed, SPEED_MAX);
    bash = Math.max(0, bash - dt); breath = Math.max(0, breath - dt); flash = Math.max(0, flash - dt); stride += dt * speed / 26;
    const move = speed * dt;
    nextIn -= move; if (nextIn <= 0) spawn();
    inWater = null;
    for (const o of things) {
      o.x -= move;
      if (o.kind === "water") {
        if (RX > o.x + 6 && RX < o.x + o.w - 6) { if (!o.entered) { o.entered = true; float = 1; bash = 0; } inWater = o; }
        else if (o.entered && !o.done && RX >= o.x + o.w - 6) { o.done = true; score += 10; breath = 0; }
      } else if (o.kind === "wall" && !o.done && o.x <= RX + 30 && o.x + o.w >= RX - 24) {   // the rhino's horn has reached a wall (trees are only scenery)
        if (bash > 0) { o.done = true; score += 10; burst(o.x, ["#8a4b3a", "#b0654f", "#d9c7b0"]); }
        else if (!hornBroken) { hornBroken = true; flash = 0.3; o.done = true; burst(o.x, ["#8a4b3a", "#b0654f", "#e2dccd", "#e2dccd"]); }   // first time: the horn snaps and the wall falls, no points
        else { end("You ran into a wall with a broken horn."); return; }
      }
    }
    if (inWater) { float -= SINK_RATE * dt; if (float <= 0) { float = 0; end("You sank."); return; } }
    things = things.filter(o => o.x + o.w > -40);
    for (const b of bits) { b.t -= dt; b.x += (b.vx - speed) * dt; b.y += b.vy * dt; b.vy += 900 * dt; }
    bits = bits.filter(b => b.t > 0);
    hud(); draw();
    raf = requestAnimationFrame(step);
  }

  // ----- drawing: simple original shapes -----
  function drawRhino() {
    const sunk = inWater ? (1 - float) * 30 + 14 : 0;                // how far the rhino sits down into the water
    const lean = bash > 0 ? 8 : 0, y = GROUND - 30 + sunk, x = RX + lean;
    ctx.save();
    if (inWater) { ctx.beginPath(); ctx.rect(0, 0, W, GROUND + 6); ctx.clip(); }   // the part under the water line is hidden
    const body = "#b9b2a3", dark = "#8f887a";
    const art = hornBroken ? ART_BROKEN : ART;
    if (art.complete && art.naturalWidth) {
      // The picture: its feet stand on the ground and its horn points right. It bobs as it runs and tips forward during a bash.
      const bob = !inWater && state === "playing" && !paused ? Math.abs(Math.sin(stride)) * 3 : 0;
      ctx.translate(RX + 52 + lean - ART_W, GROUND + sunk - bob);
      if (bash > 0) { ctx.translate(ART_W * 0.3, 0); ctx.rotate(0.12); ctx.translate(-ART_W * 0.3, 0); }
      ctx.drawImage(art, 0, -ART_H, ART_W, ART_H);
    } else {
    if (!inWater) {                                                    // legs: two pairs swing opposite ways
      const s = state === "playing" && !paused ? Math.sin(stride) * 7 : 0;
      ctx.strokeStyle = dark; ctx.lineWidth = 7; ctx.lineCap = "round";
      for (const [lx, d] of [[-16, s], [-6, -s], [10, -s], [20, s]]) { ctx.beginPath(); ctx.moveTo(x + lx, y + 10); ctx.lineTo(x + lx + d, GROUND - 2); ctx.stroke(); }
    }
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(x, y, 30, 17, 0, 0, Math.PI * 2); ctx.fill();                 // body
    ctx.beginPath(); ctx.ellipse(x + 30, y - 2 + (bash > 0 ? 5 : 0), 15, 12, 0.2, 0, Math.PI * 2); ctx.fill();   // head, lowered while bashing
    const hy = y - 2 + (bash > 0 ? 5 : 0);
    ctx.fillStyle = "#ead7ae";
    if (!hornBroken) { ctx.beginPath(); ctx.moveTo(x + 38, hy - 6); ctx.lineTo(x + 52, hy - 22); ctx.lineTo(x + 45, hy - 2); ctx.closePath(); ctx.fill(); }   // big horn
    ctx.beginPath(); ctx.moveTo(x + 30, hy - 10); ctx.lineTo(x + 36, hy - 19); ctx.lineTo(x + 36, hy - 8); ctx.closePath(); ctx.fill(); // small horn
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(x + 18, hy - 9); ctx.lineTo(x + 20, hy - 20); ctx.lineTo(x + 26, hy - 10); ctx.closePath(); ctx.fill(); // ear
    ctx.fillStyle = "#16181d"; ctx.beginPath(); ctx.arc(x + 33, hy - 4, 2, 0, Math.PI * 2); ctx.fill();                                 // eye
    ctx.strokeStyle = dark; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x - 29, y - 4); ctx.lineTo(x - 38, y + 6); ctx.stroke(); // tail
    }
    ctx.restore();
    if (bash > 0) {                                                    // speed lines behind a bashing rhino
      ctx.strokeStyle = "rgba(242,193,78,.8)"; ctx.lineWidth = 2;
      for (const dy of [-12, 0, 12]) { ctx.beginPath(); ctx.moveTo(x - 46, y + dy); ctx.lineTo(x - 66, y + dy); ctx.stroke(); }
    }
    if (inWater) {                                                     // a bar above the rhino shows how close it is to sinking
      ctx.fillStyle = "#0a1512"; ctx.fillRect(RX - 24, y - 44, 60, 7);
      ctx.fillStyle = float > 0.4 ? "#4ade80" : "#ff6b6b"; ctx.fillRect(RX - 24, y - 44, 60 * float, 7);
      ctx.strokeStyle = "#f3f6f1"; ctx.lineWidth = 1; ctx.strokeRect(RX - 24, y - 44, 60, 7);
      ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 12px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("TAP! TAP!", RX + 6, y - 56);
    }
  }
  function drawThing(o) {
    if (o.kind === "water") {
      ctx.fillStyle = "#1d6fa5"; ctx.fillRect(o.x, GROUND, o.w, H - GROUND);
      ctx.strokeStyle = "#7cc4f0"; ctx.lineWidth = 2; ctx.beginPath();
      for (let x = o.x + 6; x < o.x + o.w - 10; x += 22) { ctx.moveTo(x, GROUND + 8); ctx.quadraticCurveTo(x + 5, GROUND + 3, x + 10, GROUND + 8); }
      ctx.stroke();
      return;
    }
    if (o.done) return;                                                // a fallen wall: only the flying pieces are left
    if (o.kind === "wall") {
      const h = 64; ctx.fillStyle = "#8a4b3a"; ctx.fillRect(o.x, GROUND - h, o.w, h);
      ctx.strokeStyle = "#d9c7b0"; ctx.lineWidth = 1; ctx.beginPath();
      for (let y = GROUND - h + 8; y < GROUND; y += 8) { ctx.moveTo(o.x, y); ctx.lineTo(o.x + o.w, y); }
      ctx.stroke(); ctx.strokeRect(o.x, GROUND - h, o.w, h);
    } else {
      ctx.fillStyle = "#6b4a2b"; ctx.fillRect(o.x, GROUND - 52, o.w, 52);
      ctx.fillStyle = "#2f8f4e"; for (const [dx, dy, r] of [[8, -62, 22], [-8, -50, 16], [24, -50, 16]]) { ctx.beginPath(); ctx.arc(o.x + dx, GROUND + dy, r, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  function message(lines) {
    ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
    lines.forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 28 + k * 28, W - 20); });
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#16261f"; ctx.fillRect(0, GROUND, W, H - GROUND);                         // the ground
    ctx.strokeStyle = "#27463b"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, GROUND); ctx.lineTo(W, GROUND); ctx.stroke();
    ctx.fillStyle = "#27463b"; const off = (stride * 26) % 60;                                 // pebbles sliding by, so the ground looks like it moves
    for (let x = -off; x < W; x += 60) ctx.fillRect(x, GROUND + 14, 18, 3);
    for (const o of things) if (o.kind !== "tree") drawThing(o);
    for (const b of bits) { ctx.fillStyle = b.c; ctx.fillRect(b.x, b.y, 6, 6); }
    drawRhino();
    for (const o of things) if (o.kind === "tree") drawThing(o);   // trees are drawn last, so the rhino runs behind them
    if (flash > 0) { ctx.fillStyle = "rgba(255,107,107," + (flash / 0.3 * 0.35).toFixed(2) + ")"; ctx.fillRect(0, 0, W, H); }
    if (state === "idle") message(["Rhino Run", "Tap to bash through walls.", "In water, keep tapping to stay afloat."]);
    if (state === "over") message(["Game over", overText + " Score " + score + ".", "Tap Play again"]);
    if (state === "playing" && paused) message(["Paused", "Press Resume to carry on."]);
  }

  // ----- controls -----
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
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
  function start() {
    board.cancel();   // starting again skips an unsaved score
    resize();
    score = 0; elapsed = 0; speed = SPEED_START; things = []; bits = []; nextIn = SPEED_START * 1.6; lastKind = "";
    bash = 0; breath = 0; float = 1; inWater = null; stride = 0; overText = ""; hornBroken = false; flash = 0;
    state = "playing"; setPaused(false); hud();
    startBtn.textContent = "Restart";
    stopLoop(); last = 0; raf = requestAnimationFrame(step);
  }
  function end(text) {
    overText = text; state = "over"; stopLoop(); setPaused(false);
    hud(); draw();
    startBtn.textContent = "Play again";
    board.offer(score);
  }
  canvas.addEventListener("pointerdown", e => { e.preventDefault(); tap(); });
  document.addEventListener("keydown", e => {
    if (state !== "playing" || paused || !canvas.offsetParent) return;
    if ((e.key === " " || e.key === "ArrowUp") && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) { e.preventDefault(); if (!e.repeat) tap(); }   // holding the key down does not count as tapping
  });
  startBtn.addEventListener("click", start);
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));
  window.addEventListener("resize", resize);
  const back = () => { resize(); if (state === "playing" && !paused && !raf && canvas.offsetParent && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } };
  document.addEventListener("visibilitychange", back);
  document.addEventListener("qsew:section", back);

  hud(); resize();
})();
