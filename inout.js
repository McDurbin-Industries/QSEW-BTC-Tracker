// Arcade mini-game: "Exit Liquidity". A coin-flip game played with fake money called Rhino Bucks (RB).
// It reads no real prices. RB are points only: they are not money and cannot be bought, sold or cashed out.
// The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
//
// What the game is for: it lets a player feel how betting on a price going UP and betting on it going DOWN both work,
// and what doubling a bet does, without using trading words. (For maintainers only: Bet UP behaves like a "long",
// Bet DOWN like a "short", and 2x like leverage. Those words are deliberately not shown to players.)
//
// Rules:
//  - There is a made-up price. Every beat a fair coin is flipped: heads the price rises, tails it dips. It moves whatever you do.
//  - You start the game not in: nothing happens to your RB until you place a bet.
//  - Bet UP: your RB grow when the price rises and shrink when it dips.
//  - Bet DOWN: the reverse. Your RB grow when the price dips and shrink when it rises.
//  - OUT: your RB stay the same.
//  - The size of each move starts at 10% and grows by 2% each cycle, up to 40%. Your RB move by that percent. 2x doubles it, for gains and for losses.
//  - "This bet" shows what the bet you are holding has gained or lost since you placed it. Changing between UP and DOWN starts a new bet.
//  - A cycle is 5 beats. Once you have tapped Out for the first time, sitting OUT for a whole cycle costs 1 RB.
//    Waiting at the start, before your first Out, costs nothing. A cycle you had a bet on for even one beat never costs the 1 RB.
//  - Tapping Out also switches 2x off.
//  - Reach 0 RB and you are liquidated: the game ends with no score.
//  - "Exit liquidity" ends the game and keeps your RB as the score.
//  - You start with 100 RB, minus 1 for each spot on the shared top 10 that was won on this device. Hold all 10 and you cannot play.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game3"), startBtn = $("game3Start");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const upBtn = $("game3In"), downBtn = $("game3Down"), outBtn = $("game3Out"), x2Btn = $("game3X2"), exitBtn = $("game3Exit");
  if (!upBtn || !downBtn || !outBtn || !x2Btn || !exitBtn) return;
  const H = 220, BEAT_MS = 900, CYCLE_BEATS = 5, START_RB = 100, SIT_OUT_COST = 1, BLOCK_SPOTS = 10, MAX_RB = 1000000;
  const SWING_START = 0.10, SWING_STEP = 0.02, SWING_MAX = 0.40, KEEP = 48;
  let W = 320, state = "idle", rb = 0, x2 = false, beat = 0, cycle = 1, timer = 0;
  let pos = "none";         // "none" (start of the game) | "up" | "down" | "out"
  let betStartRb = 0;       // RB when the current bet was placed, to show what this bet has gained or lost
  let hasGoneOut = false;   // true after the first tap on Out. The sit-out cost only applies from then on.
  let sittingOut = false;   // true while the player has been out for the whole of the current cycle (only counted once hasGoneOut is true)
  let price = 1, pts = [];  // recent beats: { p: price after the beat, r: +1 the player gained, -1 lost, 0 had no bet }
  const betting = () => pos === "up" || pos === "down";

  // The table for the UP/DOWN rules. Scores kept on a device under the old rules used a different storage name, so they are not carried over.
  const board = window.QSEWScores.create({ key: "qsew-scores-updown", game: "inout", note: "score3Note", form: "score3Form", input: "score3Name", save: "score3Save", label: "score3FormLabel", body: "score3Body", onChange: () => hud() });

  const flip = () => { // a fair coin
    try { return (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 1; } catch { return Math.random() < 0.5; }
  };
  const baseSwing = () => Math.min(SWING_START + SWING_STEP * (cycle - 1), SWING_MAX); // how far the price moves
  const swing = () => baseSwing() * (x2 ? 2 : 1);                                       // how far your RB move while you have a bet on
  const fmtPrice = p => (p >= 100 ? p.toFixed(0) : p >= 1 ? p.toFixed(2) : p.toPrecision(2));
  const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
  const blocked = () => board.spots() >= BLOCK_SPOTS;
  const startRb = () => START_RB - Math.min(board.spots(), BLOCK_SPOTS);
  const say = text => { $("game3Status").textContent = text; };
  const press = (btn, on) => { btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("active", on); };

  function hud() {
    const playing = state === "playing", start = startRb();
    $("game3Rb").textContent = playing || state === "over" ? String(rb) : String(start);
    $("game3Pos").textContent = playing ? (pos === "up" ? "UP" : pos === "down" ? "DOWN" : pos === "out" ? "OUT" : "none yet") : "—";
    $("game3Bet").textContent = playing && betting() ? signed(rb - betStartRb) + " RB" : "—";
    $("game3Price").textContent = state === "idle" ? "—" : fmtPrice(price);
    $("game3Swing").textContent = playing ? "±" + Math.round(swing() * 100) + "%" : "—";
    $("game3Cycle").textContent = playing ? cycle + " (beat " + (beat % CYCLE_BEATS + 1) + " of " + CYCLE_BEATS + ")" : "—";
    $("game3Best").textContent = String(board.best());
    upBtn.disabled = downBtn.disabled = outBtn.disabled = x2Btn.disabled = exitBtn.disabled = !playing;
    press(upBtn, playing && pos === "up"); press(downBtn, playing && pos === "down"); press(outBtn, playing && pos === "out"); press(x2Btn, playing && x2);
    x2Btn.textContent = x2 && playing ? "2x: ON" : "2x: off";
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
      ctx.font = "13px system-ui, sans-serif"; ctx.fillText(state === "playing" ? "The price is about to move…" : "Bet on the price going up or down. Get out before you hit 0 RB.", W / 2, H / 2 + 14, W - 20);
      return;
    }
    // Price line: it rises and dips. A thick green piece is a move your bet gained on, a thick red piece one it lost on; thin grey pieces are moves with no bet on.
    const lo = Math.min(...pts.map(q => q.p)), hi = Math.max(...pts.map(q => q.p)), span = hi - lo || 1;
    const padT = 30, padB = 14, step = (W - 16) / (KEEP - 1);
    const X = k => 8 + k * step, Y = p => padT + (1 - (p - lo) / span) * (H - padT - padB);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (let k = 1; k < pts.length; k++) {
      ctx.strokeStyle = pts[k].r === 0 ? "#5b7068" : pts[k].r > 0 ? "#34d399" : "#ff6b6b";
      ctx.lineWidth = pts[k].r === 0 ? 1.5 : 3;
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
  function push(r) { pts.push({ p: price, r }); if (pts.length > KEEP) pts.shift(); }

  function tick() {
    if (state !== "playing" || !canvas.offsetParent || document.hidden) return; // hidden page or another view showing: paused
    const up = flip(), pct = baseSwing(), pctText = Math.round(pct * 100) + "%";
    price = Math.max(price * (up ? 1 + pct : 1 - pct), 1e-9);
    let fee = false, result = 0;
    const moved = "Price " + (up ? "up " : "down ") + pctText;
    if (betting()) {
      sittingOut = false;   // a bet was on for this beat, so this cycle can never cost the sit-out RB
      const move = Math.max(1, Math.round(rb * swing()));
      const won = (pos === "up") === up;   // an UP bet gains when the price rises; a DOWN bet gains when it dips
      result = won ? 1 : -1;
      if (won) { rb = Math.min(rb + move, MAX_RB); say(moved + ". You bet " + pos.toUpperCase() + ": +" + move + " RB."); }
      else { rb -= move; say(moved + ". You bet " + pos.toUpperCase() + ": −" + move + " RB."); }
    } else say(moved + (pos === "out" ? ". You are out, so your RB stay the same." : ". You have no bet on yet, so your RB stay the same."));
    push(result);
    beat += 1;
    if (rb > 0 && beat % CYCLE_BEATS === 0) { // a cycle just ended
      if (sittingOut && !betting()) { rb -= SIT_OUT_COST; fee = true; say("You sat out a whole cycle: −" + SIT_OUT_COST + " RB."); }
      cycle += 1; sittingOut = hasGoneOut && !betting();   // the new cycle only counts as sat out if the player is already out as it begins
    }
    if (rb <= 0) { rb = 0; end(false, fee); return; }
    hud(); draw();
  }
  function start() {
    const s = startRb();
    if (blocked()) { hud(); return; }
    board.cancel();
    rb = s; pos = "none"; betStartRb = s; x2 = false; hasGoneOut = false; sittingOut = false; beat = 0; cycle = 1; price = 1; pts = []; push(0);
    state = "playing"; startBtn.textContent = "Restart";
    say("You have " + rb + " RB and no bet on yet. Tap Bet UP or Bet DOWN. The price moves every beat.");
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
  function bet(dir) {
    if (state !== "playing" || pos === dir) return;
    pos = dir; betStartRb = rb;   // a new bet starts counting from the RB you have now
    say(dir === "up" ? "You bet UP: you gain when the price rises and lose when it dips." : "You bet DOWN: you gain when the price dips and lose when it rises.");
    hud();
  }
  upBtn.addEventListener("click", () => bet("up"));
  downBtn.addEventListener("click", () => bet("down"));
  outBtn.addEventListener("click", () => {
    if (state !== "playing") return;
    const hadX2 = x2;
    pos = "out"; hasGoneOut = true; x2 = false;   // going out also switches 2x off
    if (beat % CYCLE_BEATS === 0) sittingOut = true;   // out before the cycle's first beat: this cycle can count as sat out
    say("You are out" + (hadX2 ? " and 2x is off" : "") + ". Sit out a whole cycle and it costs " + SIT_OUT_COST + " RB.");
    hud();
  });
  x2Btn.addEventListener("click", () => { if (state === "playing") { x2 = !x2; say(x2 ? "2x on: gains and losses are doubled." : "2x off."); hud(); } });
  exitBtn.addEventListener("click", () => { if (state === "playing") end(true); });
  window.addEventListener("resize", resize);
  document.addEventListener("qsew:section", resize);

  hud(); resize();
})();
