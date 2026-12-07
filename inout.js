// Arcade mini-game: "Exit Liquidity". A coin-flip game played with fake money called Rhino Bucks (RB).
// It reads no real prices. RB are points only: they are not money and cannot be bought, sold or cashed out.
// The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
//
// What the game is for: it lets a player feel how betting on a price going UP and betting on it going DOWN both work,
// what doubling a bet does, and the difference between gains on paper and gains that are locked in, without using
// trading words. (For maintainers only: Bet UP behaves like a "long", Bet DOWN like a "short", 2x like leverage,
// "Unrealized" like unrealized profit and loss, and "Settle each cycle: ON" like marking to market. Those words are
// deliberately not shown to players, apart from "Unrealized".)
//
// Rules:
//  - There is a made-up price. Every beat a fair coin is flipped: heads the price rises, tails it dips. It moves whatever you do.
//    Each move starts at 10% and grows by 2% each cycle, up to 40%. A cycle is 5 beats.
//  - You start the game with no bet on. Before placing a bet you choose two switches. Both are locked while a bet is on:
//      2x: doubles the size of every settlement, for gains and for losses. It does not change when settlement happens.
//      Settle each cycle: ON settles the bet at the end of every cycle, starting with the cycle the bet was placed in.
//                         OFF settles the bet once, when you tap Out (or Exit liquidity).
//  - Bet UP gains when the price is higher than "your price" and loses when it is lower. Bet DOWN is the reverse.
//    "Your price" is the price when the bet was placed, and after each settlement it becomes the price at that settlement.
//  - A settlement works out: RB × (price now ÷ your price − 1), turned the other way for Bet DOWN, doubled with 2x.
//    That amount, rounded to a whole RB, is added to (or taken from) your Rhino Bucks.
//  - Rhino Bucks only change at a settlement (and for the sit-out cost below). Between settlements, "Unrealized" shows
//    what a settlement would add or take away if it happened right now.
//  - If Rhino Bucks plus Unrealized reaches 0 at any beat, you are liquidated: the game ends with no score.
//    "Wipe-out at" shows the price where that would happen.
//  - Switching straight from Bet UP to Bet DOWN (or back) settles the old bet first, then places the new one.
//  - Tapping Out settles the bet and switches 2x off.
//  - Once you have tapped Out for the first time, sitting OUT for a whole cycle costs 1 RB. Waiting at the start costs nothing,
//    and a cycle you had a bet on for even one beat never costs the 1 RB.
//  - "Exit liquidity" settles any open bet, then ends the game and keeps your RB as the score.
//  - You start with 100 RB, minus 1 for each spot on the shared top 10 that was won on this device. Hold all 10 and you cannot play.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game3"), startBtn = $("game3Start");
  if (!canvas || !startBtn || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const upBtn = $("game3In"), downBtn = $("game3Down"), outBtn = $("game3Out"), x2Btn = $("game3X2"), settleBtn = $("game3Settle"), exitBtn = $("game3Exit");
  if (!upBtn || !downBtn || !outBtn || !x2Btn || !settleBtn || !exitBtn) return;
  const H = 220, BEAT_MS = 900, CYCLE_BEATS = 5, START_RB = 100, SIT_OUT_COST = 1, BLOCK_SPOTS = 10, MAX_RB = 1000000;
  const SWING_START = 0.10, SWING_STEP = 0.02, SWING_MAX = 0.40, KEEP = 48;
  let W = 320, state = "idle", rb = 0, beat = 0, cycle = 1, timer = 0;
  let x2 = false, settleEach = false;   // the two switches; both can only change while no bet is on
  let pos = "none";         // "none" (start of the game) | "up" | "down" | "out"
  let ref = 1;              // "your price": what the open bet is measured from (price when placed, or at the last settlement)
  let hasGoneOut = false;   // true after the first tap on Out. The sit-out cost only applies from then on.
  let sittingOut = false;   // true while the player has been out for the whole of the current cycle (only counted once hasGoneOut is true)
  let price = 1, pts = [];  // recent beats: { p: price after the beat, r: +1 the open bet gained on this move, -1 lost, 0 no bet }
  const betting = () => pos === "up" || pos === "down";
  const mult = () => (x2 ? 2 : 1);
  const dir = () => (pos === "up" ? 1 : -1);

  // The table for these rules. Scores kept on a device under earlier rules used other storage names, so they are not carried over.
  const board = window.QSEWScores.create({ key: "qsew-scores-settle", game: "inout", note: "score3Note", form: "score3Form", input: "score3Name", save: "score3Save", label: "score3FormLabel", body: "score3Body", onChange: () => hud() });

  const flip = () => { // a fair coin
    try { return (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 1; } catch { return Math.random() < 0.5; }
  };
  const baseSwing = () => Math.min(SWING_START + SWING_STEP * (cycle - 1), SWING_MAX); // how far the price moves each beat
  // What a settlement right now would add (or take away). Whole RB only.
  const unrealized = () => (betting() ? Math.round(rb * mult() * dir() * (price / ref - 1)) : 0);
  // The price at which Rhino Bucks plus Unrealized would reach 0. Bet UP at 1x has none: the price can never reach 0.
  const wipeOut = () => {
    if (!betting()) return null;
    const p = pos === "up" ? ref * (1 - 1 / mult()) : ref * (1 + 1 / mult());
    return p > 0 ? p : null;
  };
  const fmtPrice = p => (p >= 100 ? p.toFixed(0) : p >= 1 ? p.toFixed(2) : p.toPrecision(2));
  const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
  const blocked = () => board.spots() >= BLOCK_SPOTS;
  const startRb = () => START_RB - Math.min(board.spots(), BLOCK_SPOTS);
  const say = text => { $("game3Status").textContent = text; };
  const press = (btn, on) => { btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("active", on); };

  function hud() {
    const playing = state === "playing", start = startRb(), u = unrealized(), w = wipeOut();
    $("game3Rb").textContent = playing || state === "over" ? String(rb) : String(start);
    const uEl = $("game3Bet");
    uEl.textContent = playing && betting() ? signed(u) + " RB" : "—";
    uEl.className = playing && betting() && u ? (u > 0 ? "up" : "down") : "";
    $("game3Pos").textContent = playing ? (pos === "up" ? "UP" : pos === "down" ? "DOWN" : pos === "out" ? "OUT" : "none yet") : "—";
    $("game3Ref").textContent = playing && betting() ? fmtPrice(ref) : "—";
    $("game3Wipe").textContent = playing && betting() ? (w === null ? "none" : fmtPrice(w)) : "—";
    $("game3Price").textContent = state === "idle" ? "—" : fmtPrice(price);
    $("game3Swing").textContent = playing ? "±" + Math.round(baseSwing() * 100) + "%" : "—";
    $("game3Cycle").textContent = playing ? cycle + " (beat " + (beat % CYCLE_BEATS + 1) + " of " + CYCLE_BEATS + ")" : "—";
    $("game3Best").textContent = String(board.best());
    upBtn.disabled = downBtn.disabled = outBtn.disabled = exitBtn.disabled = !playing;
    x2Btn.disabled = settleBtn.disabled = !playing || betting();   // the switches are locked while a bet is on
    press(upBtn, playing && pos === "up"); press(downBtn, playing && pos === "down"); press(outBtn, playing && pos === "out");
    press(x2Btn, playing && x2); press(settleBtn, playing && settleEach);
    x2Btn.textContent = x2 && playing ? "2x: ON" : "2x: off";
    settleBtn.textContent = settleEach && playing ? "Settle each cycle: ON" : "Settle each cycle: off";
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
    // Price line: thick green where the open bet gained on a move, thick red where it lost, thin grey with no bet on.
    // While a bet is on, a dashed gold line marks "your price" and a dashed red line marks the wipe-out price (when it fits on the chart).
    const showRef = state === "playing" && betting();
    let lo = Math.min(...pts.map(q => q.p)), hi = Math.max(...pts.map(q => q.p));
    if (showRef) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
    const span = hi - lo || 1;
    const padT = 30, padB = 14, step = (W - 16) / (KEEP - 1);
    const X = k => 8 + k * step, Y = p => padT + (1 - (p - lo) / span) * (H - padT - padB);
    const dashed = (p, color, label) => {
      ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(4, Y(p)); ctx.lineTo(W - 4, Y(p)); ctx.stroke(); ctx.restore();
      ctx.fillStyle = color; ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText(label, 8, Y(p) - 2);
    };
    if (showRef) {
      dashed(ref, "#f2c14e", "Your price " + fmtPrice(ref));
      const w = wipeOut();
      if (w !== null && w >= lo - span * 0.05 && w <= hi + span * 0.05) dashed(w, "#ff6b6b", "Wipe-out " + fmtPrice(w));
    }
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (let k = 1; k < pts.length; k++) {
      ctx.strokeStyle = pts[k].r === 0 ? "#5b7068" : pts[k].r > 0 ? "#34d399" : "#ff6b6b";
      ctx.lineWidth = pts[k].r === 0 ? 1.5 : 3;
      ctx.beginPath(); ctx.moveTo(X(k - 1), Y(pts[k - 1].p)); ctx.lineTo(X(k), Y(pts[k].p)); ctx.stroke();
    }
    const lastK = pts.length - 1;
    ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.arc(X(lastK), Y(pts[lastK].p), 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = "bold 13px system-ui, sans-serif"; ctx.fillStyle = "#f3f6f1"; ctx.textBaseline = "middle";
    ctx.textAlign = "left"; ctx.fillText("Price " + fmtPrice(price), 6, 14);
    ctx.textAlign = "right"; ctx.fillText(rb + " RB" + (state === "playing" && betting() ? "  (" + signed(unrealized()) + ")" : ""), W - 6, 14);
    if (state === "over") {
      ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f3f6f1"; ctx.textAlign = "center"; ctx.font = "bold 22px system-ui, sans-serif";
      ctx.fillText(rb > 0 ? "You got out with " + rb + " RB" : "Liquidated", W / 2, H / 2, W - 20);
    }
  }
  function push(r) { pts.push({ p: price, r }); if (pts.length > KEEP) pts.shift(); }

  // Moves the open bet's result into Rhino Bucks and measures from the current price from now on. Returns the amount settled.
  function settle() {
    if (!betting()) return 0;
    const amount = unrealized();
    rb = Math.min(Math.max(rb + amount, 0), MAX_RB);
    ref = price;
    return amount;
  }

  function tick() {
    if (state !== "playing" || !canvas.offsetParent || document.hidden) return; // hidden page or another view showing: paused
    const up = flip(), pct = baseSwing(), pctText = Math.round(pct * 100) + "%";
    price = Math.max(price * (up ? 1 + pct : 1 - pct), 1e-9);
    const moved = "Price " + (up ? "up " : "down ") + pctText;
    let fee = false, result = 0;
    if (betting()) {
      sittingOut = false;   // a bet was on for this beat, so this cycle can never cost the sit-out RB
      result = (pos === "up") === up ? 1 : -1;
      if (rb + unrealized() <= 0) { push(result); rb = 0; end(false, false); return; }   // wiped out between settlements
      say(moved + ". Unrealized " + signed(unrealized()) + " RB.");
    } else say(moved + (pos === "out" ? ". You are out, so nothing changes." : ". You have no bet on yet, so nothing changes."));
    push(result);
    beat += 1;
    if (beat % CYCLE_BEATS === 0) { // a cycle just ended
      if (betting() && settleEach) { const a = settle(); say("End of cycle " + cycle + ": settled " + signed(a) + " RB. Your price is now " + fmtPrice(ref) + "."); }
      else if (sittingOut && !betting()) { rb -= SIT_OUT_COST; fee = true; say("You sat out a whole cycle: −" + SIT_OUT_COST + " RB."); }
      cycle += 1; sittingOut = hasGoneOut && !betting();   // the new cycle only counts as sat out if the player is already out as it begins
    }
    if (rb <= 0) { rb = 0; end(false, fee); return; }
    hud(); draw();
  }
  function start() {
    const s = startRb();
    if (blocked()) { hud(); return; }
    board.cancel();
    rb = s; pos = "none"; ref = 1; x2 = false; settleEach = false; hasGoneOut = false; sittingOut = false; beat = 0; cycle = 1; price = 1; pts = []; push(0);
    state = "playing"; startBtn.textContent = "Restart";
    say("You have " + rb + " RB and no bet on yet. Choose 2x and Settle each cycle if you want them, then tap Bet UP or Bet DOWN.");
    clearInterval(timer); timer = setInterval(tick, BEAT_MS);
    resize(); hud();
  }
  function end(exited, satOut) {
    state = "over"; clearInterval(timer); timer = 0;
    startBtn.textContent = "Play again";
    if (exited) say(board.offer(rb) ? "You exited with " + rb + " RB. That makes the table." : "You exited with " + rb + " RB. Not enough for the table this time.");
    else say((satOut ? "You sat out a whole cycle (−" + SIT_OUT_COST + " RB) and were liquidated" : "Liquidated: your Rhino Bucks plus Unrealized reached 0") + ". No score this time.");
    hud(); draw();
  }

  startBtn.addEventListener("click", start);
  function bet(d) {
    if (state !== "playing" || pos === d) return;
    let note = "";
    if (betting()) { const a = settle(); note = "Old bet settled " + signed(a) + " RB. "; if (rb <= 0) { end(false, false); return; } }
    pos = d; ref = price;   // a new bet is measured from the price now
    say(note + (d === "up" ? "You bet UP from " : "You bet DOWN from ") + fmtPrice(ref) + (x2 ? " at 2x" : "") + (settleEach ? ", settled each cycle." : ", settled when you tap Out."));
    hud(); draw();
  }
  upBtn.addEventListener("click", () => bet("up"));
  downBtn.addEventListener("click", () => bet("down"));
  outBtn.addEventListener("click", () => {
    if (state !== "playing" || pos === "out") return;
    const had = betting(), a = settle(), hadX2 = x2;
    pos = "out"; hasGoneOut = true; x2 = false;   // going out also switches 2x off
    if (rb <= 0) { rb = 0; end(false, false); return; }
    if (beat % CYCLE_BEATS === 0) sittingOut = true;   // out before the cycle's first beat: this cycle can count as sat out
    say((had ? "Settled " + signed(a) + " RB. " : "") + "You are out" + (hadX2 ? " and 2x is off" : "") + ". Sit out a whole cycle and it costs " + SIT_OUT_COST + " RB.");
    hud(); draw();
  });
  x2Btn.addEventListener("click", () => { if (state === "playing" && !betting()) { x2 = !x2; say(x2 ? "2x on: every settlement will be doubled, gains and losses." : "2x off."); hud(); } });
  settleBtn.addEventListener("click", () => { if (state === "playing" && !betting()) { settleEach = !settleEach; say(settleEach ? "Settle each cycle on: your next bet is settled at the end of every cycle." : "Settle each cycle off: your next bet is settled once, when you tap Out."); hud(); } });
  exitBtn.addEventListener("click", () => {
    if (state !== "playing") return;
    settle();                                   // an open bet is settled first, so the score includes it
    if (rb <= 0) { rb = 0; end(false, false); return; }
    end(true);
  });
  window.addEventListener("resize", resize);
  document.addEventListener("qsew:section", resize);

  hud(); resize();
})();
