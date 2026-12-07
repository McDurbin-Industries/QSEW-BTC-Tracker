// Arcade mini-game: "Exit Liquidity". A coin-flip game played with fake money called Rhino Bucks (RB).
// It reads no real prices. RB are points only: they are not money and cannot be bought, sold or cashed out.
// The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
//
// Rules:
//  - Every beat a fair coin is flipped. While you are IN, heads adds to your RB and tails takes away. While OUT, nothing changes.
//  - The swing starts at 10% of your RB and grows by 2% each cycle, up to 40%. The 2x option doubles it, both ways.
//  - A cycle is 5 beats. Sit OUT for a whole cycle and you lose 1 RB.
//  - Reach 0 RB and you are liquidated: the game ends with no score.
//  - "Exit liquidity" ends the game and keeps your RB as the score.
//  - You start with 100 RB, minus 1 for each spot on the shared top 10 that was won on this device. Hold all 10 and you cannot play.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game3"), startBtn = $("game3Start");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const inBtn = $("game3In"), outBtn = $("game3Out"), x2Btn = $("game3X2"), exitBtn = $("game3Exit");
  const H = 220, BEAT_MS = 900, CYCLE_BEATS = 5, START_RB = 100, SIT_OUT_COST = 1, BLOCK_SPOTS = 10, MAX_RB = 1000000;
  const SWING_START = 0.10, SWING_STEP = 0.02, SWING_MAX = 0.40, KEEP = 48;
  let W = 320, state = "idle", rb = 0, isIn = true, x2 = false, beat = 0, cycle = 1, wasInThisCycle = false, timer = 0;
  let bars = []; // recent beats: { v: RB after the beat, kind: "up" | "down" | "out" | "fee" }

  const board = window.QSEWScores.create({ key: "qsew-scores-inout", game: "inout", note: "score3Note", form: "score3Form", input: "score3Name", save: "score3Save", label: "score3FormLabel", body: "score3Body", onChange: () => hud() });

  const flip = () => { // a fair coin
    try { return (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 1; } catch { return Math.random() < 0.5; }
  };
  const swing = () => Math.min(SWING_START + SWING_STEP * (cycle - 1), SWING_MAX) * (x2 ? 2 : 1);
  const blocked = () => board.spots() >= BLOCK_SPOTS;
  const startRb = () => START_RB - Math.min(board.spots(), BLOCK_SPOTS);
  const say = text => { $("game3Status").textContent = text; };

  function hud() {
    const playing = state === "playing", start = startRb();
    $("game3Rb").textContent = playing || state === "over" ? String(rb) : String(start);
    $("game3Pos").textContent = playing ? (isIn ? "IN" : "OUT") : "—";
    $("game3Swing").textContent = playing ? "±" + Math.round(swing() * 100) + "%" : "—";
    $("game3Cycle").textContent = playing ? cycle + " (beat " + (beat % CYCLE_BEATS + 1) + " of " + CYCLE_BEATS + ")" : "—";
    $("game3Best").textContent = String(board.best());
    inBtn.disabled = outBtn.disabled = x2Btn.disabled = exitBtn.disabled = !playing;
    inBtn.setAttribute("aria-pressed", String(playing && isIn)); inBtn.classList.toggle("active", playing && isIn);
    outBtn.setAttribute("aria-pressed", String(playing && !isIn)); outBtn.classList.toggle("active", playing && !isIn);
    x2Btn.setAttribute("aria-pressed", String(playing && x2)); x2Btn.classList.toggle("active", playing && x2);
    x2Btn.textContent = x2 && playing ? "2x option: ON" : "2x option: off";
    if (!playing) {
      startBtn.disabled = blocked();
      if (blocked()) say("This device holds all 10 spots on the table, so it cannot play until someone beats one of them.");
      else if (state === "idle") say("You start with " + start + " RB" + (start < START_RB ? " (" + START_RB + ", minus 1 for each top 10 spot won on this device)." : "."));
    }
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(240, Math.round(canvas.clientWidth || 320));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (!bars.length) {
      ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 20px system-ui, sans-serif"; ctx.fillText("Exit Liquidity", W / 2, H / 2 - 14);
      ctx.font = "13px system-ui, sans-serif"; ctx.fillText("Grow your Rhino Bucks. Get out before you hit 0.", W / 2, H / 2 + 14, W - 20);
      return;
    }
    const top = Math.max(...bars.map(b => b.v), 1), bw = W / KEEP, base = H - 16;
    bars.forEach((b, k) => {
      const h = Math.max(2, (b.v / top) * (base - 26));
      ctx.fillStyle = b.kind === "up" ? "#34d399" : b.kind === "down" ? "#ff6b6b" : b.kind === "fee" ? "#f2c14e" : "#5b7068";
      ctx.fillRect(k * bw + 1, base - h, Math.max(1, bw - 2), h);
    });
    ctx.strokeStyle = "#ff6b6b"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, base + 0.5); ctx.lineTo(W, base + 0.5); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#ff6b6b"; ctx.font = "10px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.fillText("0 RB: liquidation", 4, base + 9);
    ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 16px system-ui, sans-serif"; ctx.textAlign = "right"; ctx.fillText(rb + " RB", W - 6, 14);
    if (state === "over") {
      ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f3f6f1"; ctx.textAlign = "center"; ctx.font = "bold 22px system-ui, sans-serif";
      ctx.fillText(rb > 0 ? "You got out with " + rb + " RB" : "Liquidated", W / 2, H / 2, W - 20);
    }
  }
  function push(kind) { bars.push({ v: Math.max(rb, 0), kind }); if (bars.length > KEEP) bars.shift(); }

  function tick() {
    if (state !== "playing" || !canvas.offsetParent || document.hidden) return; // hidden page or another view showing: paused
    if (isIn) {
      wasInThisCycle = true;
      const move = Math.max(1, Math.round(rb * swing()));
      if (flip()) { rb = Math.min(rb + move, MAX_RB); push("up"); say("Heads: +" + move + " RB."); }
      else { rb -= move; push("down"); say("Tails: −" + move + " RB."); }
    } else { push("out"); say("You are out. Nothing changes this beat."); }
    beat += 1;
    if (rb > 0 && beat % CYCLE_BEATS === 0) { // a cycle just ended
      if (!wasInThisCycle) { rb -= SIT_OUT_COST; bars[bars.length - 1] = { v: Math.max(rb, 0), kind: "fee" }; say("You sat out a whole cycle: −" + SIT_OUT_COST + " RB."); }
      cycle += 1; wasInThisCycle = false;
    }
    if (rb <= 0) { const fee = bars[bars.length - 1].kind === "fee"; rb = 0; bars[bars.length - 1].v = 0; end(false, fee); return; }
    hud(); draw();
  }
  function start() {
    const s = startRb();
    if (blocked()) { hud(); return; }
    board.cancel();
    rb = s; isIn = true; x2 = false; beat = 0; cycle = 1; wasInThisCycle = false; bars = []; push("out");
    state = "playing"; startBtn.textContent = "Restart";
    say("You are in with " + rb + " RB. A coin is flipped every beat.");
    clearInterval(timer); timer = setInterval(tick, BEAT_MS);
    resize(); hud();
  }
  function end(exited, satOut) {
    state = "over"; clearInterval(timer); timer = 0;
    startBtn.textContent = "Play again";
    if (exited) say(board.offer(rb) ? "You exited with " + rb + " RB. That makes the table." : "You exited with " + rb + " RB. Not enough for the table this time.");
    else say((satOut ? "You sat out a whole cycle (−" + SIT_OUT_COST + " RB) and were liquidated" : "Liquidated: you hit 0 RB") + ". No score this time.");
    hud(); draw();
  }

  startBtn.addEventListener("click", start);
  inBtn.addEventListener("click", () => { if (state === "playing") { isIn = true; say("You are in."); hud(); } });
  outBtn.addEventListener("click", () => { if (state === "playing") { isIn = false; say("You are out. Sit out a whole cycle and it costs " + SIT_OUT_COST + " RB."); hud(); } });
  x2Btn.addEventListener("click", () => { if (state === "playing") { x2 = !x2; say(x2 ? "2x option on: wins and losses are doubled." : "2x option off."); hud(); } });
  exitBtn.addEventListener("click", () => { if (state === "playing") end(true); });
  window.addEventListener("resize", resize);
  document.addEventListener("qsew:section", resize);

  hud(); resize();
})();
