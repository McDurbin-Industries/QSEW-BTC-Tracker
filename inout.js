// Arcade mini-game: "Exit Liquidity". A coin-flip game played with fake money called Rhino Bucks (RB).
// It reads no real prices. RB are points only: they are not money and cannot be bought, sold or cashed out.
// The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
//
// Rules:
//  - There is a made-up price. Every beat a fair coin is flipped: heads the price rises, tails it dips. It moves whether you are in or out.
//  - You start the game not in: nothing happens to your RB until you tap In.
//  - While you are IN, your RB rise and dip with the price. While OUT, your RB stay the same.
//  - The size of each move starts at 10% and grows by 2% each cycle, up to 40%. The 2x option doubles the effect on your RB, both ways.
//  - A cycle is 5 beats. Once you have tapped Out for the first time, sitting OUT for a whole cycle costs 1 RB.
//    Waiting at the start, before your first Out, costs nothing. A cycle you were in for, even one beat, never costs the 1 RB.
//  - Tapping Out also switches the 2x option off.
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
  let W = 320, state = "idle", rb = 0, isIn = false, x2 = false, beat = 0, cycle = 1, timer = 0;
  let hasGoneOut = false;   // true after the first tap on Out. The sit-out cost only applies from then on.
  let sittingOut = false;   // true while the player has been out for the whole of the current cycle (only counted once hasGoneOut is true)
  let price = 1, pts = []; // recent beats: { p: price after the beat, held: was the player in for that move }

  const board = window.QSEWScores.create({ key: "qsew-scores-inout", game: "inout", note: "score3Note", form: "score3Form", input: "score3Name", save: "score3Save", label: "score3FormLabel", body: "score3Body", onChange: () => hud() });

  const flip = () => { // a fair coin
    try { return (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 1; } catch { return Math.random() < 0.5; }
  };
  const baseSwing = () => Math.min(SWING_START + SWING_STEP * (cycle - 1), SWING_MAX); // how far the price moves
  const swing = () => baseSwing() * (x2 ? 2 : 1);                                       // how far your RB move while in
  const fmtPrice = p => (p >= 100 ? p.toFixed(0) : p >= 1 ? p.toFixed(2) : p.toPrecision(2));
  const blocked = () => board.spots() >= BLOCK_SPOTS;
  const startRb = () => START_RB - Math.min(board.spots(), BLOCK_SPOTS);
  const say = text => { $("game3Status").textContent = text; };

  function hud() {
    const playing = state === "playing", start = startRb();
    $("game3Rb").textContent = playing || state === "over" ? String(rb) : String(start);
    $("game3Pos").textContent = playing ? (isIn ? "IN" : hasGoneOut ? "OUT" : "not in yet") : "—";
    $("game3Price").textContent = state === "idle" ? "—" : fmtPrice(price);
    $("game3Swing").textContent = playing ? "±" + Math.round(swing() * 100) + "%" : "—";
    $("game3Cycle").textContent = playing ? cycle + " (beat " + (beat % CYCLE_BEATS + 1) + " of " + CYCLE_BEATS + ")" : "—";
    $("game3Best").textContent = String(board.best());
    inBtn.disabled = outBtn.disabled = x2Btn.disabled = exitBtn.disabled = !playing;
    inBtn.setAttribute("aria-pressed", String(playing && isIn)); inBtn.classList.toggle("active", playing && isIn);
    const out = playing && !isIn && hasGoneOut;   // at the start the player is neither in nor out
    outBtn.setAttribute("aria-pressed", String(out)); outBtn.classList.toggle("active", out);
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
    if (pts.length < 2 && state !== "over") {
      ctx.fillStyle = "#f3f6f1"; ctx.font = "bold 20px system-ui, sans-serif"; ctx.fillText("Exit Liquidity", W / 2, H / 2 - 14);
      ctx.font = "13px system-ui, sans-serif"; ctx.fillText(state === "playing" ? "The price is about to move…" : "The price rises and dips. Get out before you hit 0 RB.", W / 2, H / 2 + 14, W - 20);
      return;
    }
    // Price line: it rises and dips. Thick coloured pieces are moves you were in for; thin grey pieces are moves you sat out.
    const lo = Math.min(...pts.map(q => q.p)), hi = Math.max(...pts.map(q => q.p)), span = hi - lo || 1;
    const padT = 30, padB = 14, step = (W - 16) / (KEEP - 1);
    const X = k => 8 + k * step, Y = p => padT + (1 - (p - lo) / span) * (H - padT - padB);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (let k = 1; k < pts.length; k++) {
      const up = pts[k].p >= pts[k - 1].p;
      ctx.strokeStyle = !pts[k].held ? "#5b7068" : up ? "#34d399" : "#ff6b6b";
      ctx.lineWidth = pts[k].held ? 3 : 1.5;
      ctx.beginPath(); ctx.moveTo(X(k - 1), Y(pts[k - 1].p)); ctx.lineTo(X(k), Y(pts[k].p)); ctx.stroke();
    }
    const lastK = pts.length - 1;
    ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.arc(X(lastK), Y(pts[lastK].p), 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = "bold 13px system-ui, sans-serif"; ctx.fillStyle = "#f3f6f1";
    ctx.textAlign = "left"; ctx.fillText("Price " + fmtPrice(price), 6, 14);
    ctx.textAlign = "right"; ctx.fillText(rb + " RB", W - 6, 14);
    if (state === "over") {
      ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f3f6f1"; ctx.textAlign = "center"; ctx.font = "bold 22px system-ui, sans-serif";
      ctx.fillText(rb > 0 ? "You got out with " + rb + " RB" : "Liquidated", W / 2, H / 2, W - 20);
    }
  }
  function push(held) { pts.push({ p: price, held }); if (pts.length > KEEP) pts.shift(); }

  function tick() {
    if (state !== "playing" || !canvas.offsetParent || document.hidden) return; // hidden page or another view showing: paused
    const up = flip(), pct = baseSwing(), pctText = Math.round(pct * 100) + "%";
    price = Math.max(price * (up ? 1 + pct : 1 - pct), 1e-9);
    let fee = false;
    if (isIn) {
      sittingOut = false;   // in for this beat, so this cycle can never cost the sit-out RB
      const move = Math.max(1, Math.round(rb * swing()));
      if (up) { rb = Math.min(rb + move, MAX_RB); say("Price up " + pctText + ": +" + move + " RB."); }
      else { rb -= move; say("Price down " + pctText + ": −" + move + " RB."); }
    } else say("Price " + (up ? "up " : "down ") + pctText + (hasGoneOut ? ". You are out, so your RB stay the same." : ". You are not in yet, so your RB stay the same."));
    push(isIn);
    beat += 1;
    if (rb > 0 && beat % CYCLE_BEATS === 0) { // a cycle just ended
      if (sittingOut && !isIn) { rb -= SIT_OUT_COST; fee = true; say("You sat out a whole cycle: −" + SIT_OUT_COST + " RB."); }
      cycle += 1; sittingOut = hasGoneOut && !isIn;   // the new cycle only counts as sat out if the player is already out as it begins
    }
    if (rb <= 0) { rb = 0; end(false, fee); return; }
    hud(); draw();
  }
  function start() {
    const s = startRb();
    if (blocked()) { hud(); return; }
    board.cancel();
    rb = s; isIn = false; x2 = false; hasGoneOut = false; sittingOut = false; beat = 0; cycle = 1; price = 1; pts = []; push(false);
    state = "playing"; startBtn.textContent = "Restart";
    say("You have " + rb + " RB and you are not in yet. Tap In to join. The price moves every beat.");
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
  outBtn.addEventListener("click", () => {
    if (state !== "playing") return;
    const hadX2 = x2;
    isIn = false; hasGoneOut = true; x2 = false;   // going out also switches the 2x option off
    if (beat % CYCLE_BEATS === 0) sittingOut = true;   // out before the cycle's first beat: this cycle can count as sat out
    say("You are out" + (hadX2 ? " and the 2x option is off" : "") + ". Sit out a whole cycle and it costs " + SIT_OUT_COST + " RB.");
    hud();
  });
  x2Btn.addEventListener("click", () => { if (state === "playing") { x2 = !x2; say(x2 ? "2x option on: wins and losses are doubled." : "2x option off."); hud(); } });
  exitBtn.addEventListener("click", () => { if (state === "playing") end(true); });
  window.addEventListener("resize", resize);
  document.addEventListener("qsew:section", resize);

  hud(); resize();
})();
