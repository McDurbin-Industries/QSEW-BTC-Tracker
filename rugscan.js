// Arcade mini-game: "Rugscanner Pro". It plays like Minesweeper with one addition, the Scanner.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The two characters are Roots Rhinos artwork from the site's owner, in img/. They are made up, not based on any real person.
//
// THE RULES
//  - Before each game the player chooses how many Ruggers (the mines; 3 to 10) and how many Scanners (1 to 5) the board hides.
//    The choice is remembered on the device. A Rugger and a Scanner never share a tile. Every other tile is a plain tile.
//  - Uncover a plain tile and it shows how many Ruggers touch it (blank means none, and its neighbours open by themselves, as in Minesweeper).
//  - Uncover a Scanner and it safely reveals one Rugger that was still hidden, picked at random.
//  - Uncover a Rugger yourself and that is a hit. Three hits and the game is lost.
//  - Flags are only notes for the player. They do not change the score.
//  - The first tile uncovered, and the tiles touching it, never hide a Rugger. The first tile is never a Scanner either.
//  - The game is won when every plain tile is uncovered. Ruggers and Scanners may stay covered.
//
// THE SCORE (only when the game is won)
//  - +10 for each Rugger that was never hit (revealed by a Scanner, or still covered at the end)
//  - −10 for each Rugger that was hit
//  - −5 for each Scanner used
//  - then doubled once for each Scanner NOT used (5 unused = ×32)
//  - then multiplied by the time bonus: it starts at ×600 on the first tap and drops by 1 every second, down to ×1.
//  Highest possible, with 10 Ruggers and 5 Scanners: (10 × 10) × 32 × 600 = 1,920,000.
//  Fewer Ruggers means fewer +10s, and fewer Scanners means fewer doublings, so the highest scores need the full 10 and 5.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("game4"), startBtn = $("game4Start"), pauseBtn = $("game4Pause"), modeBtn = $("game4Mode"), statusEl = $("game4Status");
  if (!canvas || !startBtn || !modeBtn || !statusEl || !$("game4Setup") || !$("game4Go") || !window.QSEWScores) return;
  const ctx = canvas.getContext("2d");
  const MIN_RUGGERS = 3, MAX_RUGGERS = 10, MIN_SCANNERS = 1, MAX_SCANNERS = 5, MAX_HITS = 3;
  const SETUP_KEY = "qsew-rugscan-setup";
  let RUGGERS = MAX_RUGGERS, SCANNERS = MAX_SCANNERS;   // this game's numbers, chosen on the setup step
  const setupEl = $("game4Setup"), goBtn = $("game4Go");
  const pick = { rug: RUGGERS, scan: SCANNERS };         // what the setup step currently shows
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || lo));
  try {   // the last choice made on this device, checked before use
    const saved = JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
    if (saved && typeof saved === "object") { pick.rug = clamp(saved.rug, MIN_RUGGERS, MAX_RUGGERS); pick.scan = clamp(saved.scan, MIN_SCANNERS, MAX_SCANNERS); }
  } catch { /* storage may be blocked: the defaults are used */ }
  const MAX_COLS = 11, MIN_COLS = 7, ROWS = 11, MIN_CELL = 28;   // squares scale to the device; never more than 11 per row or 11 rows
  const TIME_START = 600;
  const MAX_SCORE = 2_000_000;                                    // the database allows up to this for this game
  const NUM_COLORS = ["", "#7ca8ff", "#4ade80", "#ff6b6b", "#c084fc", "#f2c14e", "#5eead4", "#f3f6f1", "#b3c4ba"];
  let W = 320, cols = MAX_COLS, cell = 29, state = "idle";       // idle | playing | won | lost
  let paused = false;   // true while the player has pressed Pause: the clock stops and the board is covered
  let cells = [], placed = false, hits = 0, used = 0, elapsed = 0, lastTick = 0, flagMode = false, finalScore = 0;

  const picture = src => { const i = new Image(); i.decoding = "async"; i.src = src; i.onload = () => draw(); return i; };
  const ART = { scan: picture("./img/scanner.webp"), rug: picture("./img/rugger.webp") };

  const board = window.QSEWScores.create({ key: "qsew-scores-rugscan", game: "rugscan", max: MAX_SCORE, note: "score4Note", form: "score4Form", input: "score4Name", save: "score4Save", label: "score4FormLabel", body: "score4Body", onChange: () => hud() });

  const say = text => { statusEl.textContent = text; };
  const timeBonus = () => Math.max(1, TIME_START - Math.floor(elapsed));
  function hud() {
    const none = state === "idle" || state === "setup";
    $("game4Hits").textContent = none ? "—" : hits + "/" + MAX_HITS;
    $("game4Used").textContent = none ? "—" : used + "/" + SCANNERS;
    $("game4Time").textContent = none ? "—" : "×" + timeBonus();
    $("game4Best").textContent = board.best().toLocaleString("en-US");
  }

  // ----- board -----
  function neighbours(k) {
    const r = Math.floor(k / cols), c = k % cols, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < ROWS && cc >= 0 && cc < cols) out.push(rr * cols + cc);
    }
    return out;
  }
  function shuffle(a) { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }
  function blank() {
    cells = Array.from({ length: cols * ROWS }, () => ({ rug: false, scan: false, open: false, flag: false, n: 0, hit: false, safe: false }));
    placed = false;
  }
  // Ruggers and Scanners are placed after the first tap, so the first tap is always safe.
  function place(first) {
    const keepClear = new Set([first, ...neighbours(first)]);
    const forRuggers = shuffle(cells.map((_, k) => k).filter(k => !keepClear.has(k)));
    for (const k of forRuggers.slice(0, RUGGERS)) cells[k].rug = true;
    const forScanners = shuffle(cells.map((_, k) => k).filter(k => !cells[k].rug && k !== first));
    for (const k of forScanners.slice(0, SCANNERS)) cells[k].scan = true;
    cells.forEach((c, k) => { c.n = neighbours(k).filter(j => cells[j].rug).length; });
    placed = true;
  }

  function uncover(k) {
    const c = cells[k];
    if (c.open || c.flag) return;
    if (!placed) { place(k); lastTick = performance.now(); say(""); }
    c.open = true;
    if (c.rug) {
      c.hit = true; hits += 1;
      if (hits >= MAX_HITS) { finish(false); return; }
      say("Rugged! That is hit " + hits + " of " + MAX_HITS + ".");
    } else if (c.scan) {
      used += 1;
      const hidden = cells.filter(x => x.rug && !x.open);
      if (hidden.length) {
        const found = hidden[Math.floor(Math.random() * hidden.length)];
        found.open = true; found.safe = true; found.flag = false;
        say("Scanner used: one Rugger safely revealed.");
      } else say("Scanner used, but no Ruggers were left to reveal.");
    } else if (c.n === 0) {
      // Blank tile: open the plain tiles around it, and keep going through other blank tiles. Scanners stay covered.
      const queue = [k];
      while (queue.length) {
        for (const j of neighbours(queue.pop())) {
          const d = cells[j];
          if (d.open || d.flag || d.rug || d.scan) continue;
          d.open = true;
          if (d.n === 0) queue.push(j);
        }
      }
    }
    if (cells.every(x => x.open || x.rug || x.scan)) finish(true);
  }

  function score() {
    const safe = RUGGERS - hits;
    const base = Math.max(0, 10 * safe - 10 * hits - 5 * used);
    return Math.min(MAX_SCORE, base * 2 ** (SCANNERS - used) * timeBonus());
  }
  function finish(won) {
    state = won ? "won" : "lost";
    for (const c of cells) { if (c.rug && !c.open) c.safe = won; c.open = true; c.flag = false; }   // show the whole board
    if (won) {
      const safe = RUGGERS - hits, unused = SCANNERS - used, t = timeBonus();
      finalScore = score();
      const table = board.offer(finalScore);
      const secs = Math.floor(elapsed);
      say("You won in " + secs + (secs === 1 ? " second" : " seconds") + ". Score " + finalScore.toLocaleString("en-US") + ": " + safe + " Ruggers never hit (+" + 10 * safe + "), " +
        hits + " hit (−" + 10 * hits + "), " + used + " Scanners used (−" + 5 * used + "), " + unused + " unused (×" + 2 ** unused + "), time bonus ×" + t + "." + (table ? " That makes the table." : ""));
    } else say("Rugged " + MAX_HITS + " times. Game over, no score.");
    startBtn.textContent = "Play again";
    setPaused(false); hud(); draw();
  }

  // ----- drawing -----
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(196, Math.round(canvas.clientWidth || 320));
    if (state === "idle" || state === "setup") cols = Math.min(MAX_COLS, Math.max(MIN_COLS, Math.floor(W / MIN_CELL)));   // the board keeps its shape once a game has started
    cell = W / cols;
    const H = Math.round(cell * ROWS);
    canvas.style.height = H + "px";   // set from script so the page's style rules stay locked down
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!cells.length || ((state === "idle" || state === "setup") && cells.length !== cols * ROWS)) blank();
    draw();
  }
  function drawArt(img, x, y) {
    if (!img.complete || !img.naturalWidth) return;
    const w = cell - 4, h = w * 222 / 240;
    ctx.drawImage(img, x + 2, y + cell - 1 - h, w, h);
  }
  function draw() {
    const H = cell * ROWS;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
    cells.forEach((c, k) => {
      const x = (k % cols) * cell, y = Math.floor(k / cols) * cell;
      if (!c.open) {
        ctx.fillStyle = "#1c3a30"; ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        ctx.fillStyle = "#2b5545"; ctx.fillRect(x + 1, y + 1, cell - 2, 2); ctx.fillRect(x + 1, y + 1, 2, cell - 2);   // light top and left edges: looks raised
        if (c.flag) {
          const px = x + cell * 0.38, top = y + cell * 0.22;
          ctx.strokeStyle = "#f3f6f1"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, y + cell * 0.8); ctx.stroke();
          ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(x + cell * 0.74, y + cell * 0.36); ctx.lineTo(px, y + cell * 0.5); ctx.closePath(); ctx.fill();
        }
        return;
      }
      ctx.fillStyle = c.hit ? "#7a1f27" : c.safe ? "#1f6f4a" : c.rug ? "#2a2f2c" : c.scan ? "#3a3410" : "#132720";   // red = hit, green = safely found, grey = shown after a loss
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      if (c.rug) drawArt(ART.rug, x, y);
      else if (c.scan) drawArt(ART.scan, x, y);
      else if (c.n) {
        ctx.fillStyle = NUM_COLORS[c.n]; ctx.font = "bold " + Math.round(cell * 0.55) + "px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(c.n), x + cell / 2, y + cell / 2 + 1);
      }
    });
    if (state === "playing" && paused) {   // covered completely, so the stopped clock cannot be used as thinking time
      ctx.fillStyle = "#0d1c17"; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
      ["Paused", "The clock is stopped.", "Press Resume to carry on."].forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 24 + k * 28, W - 20); });
    }
    if (state === "idle" || state === "setup") {
      ctx.fillStyle = "rgba(10,21,18,.74)"; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f3f6f1";
      (state === "setup" ? ["Set up your game", "Choose the numbers above,", "then press Start game."] : ["Rugscanner Pro", "Find the safe tiles.", "Don't uncover a Rugger."]).forEach((l, k) => { ctx.font = (k === 0 ? "bold 22px" : "14px") + " system-ui, sans-serif"; ctx.fillText(l, W / 2, H / 2 - 24 + k * 28, W - 20); });
    }
  }

  // ----- controls -----
  function setPaused(on) {
    paused = on && state === "playing";
    if (pauseBtn) {
      pauseBtn.disabled = state !== "playing";
      pauseBtn.textContent = paused ? "Resume" : "Pause";
      pauseBtn.setAttribute("aria-pressed", String(paused));
    }
    lastTick = performance.now();
    draw();
  }
  // Step 1: Play (or Restart) opens the setup step. Any game in progress ends there, with no score.
  function showPick() {
    for (const [kind, lo, hi] of [["rug", MIN_RUGGERS, MAX_RUGGERS], ["scan", MIN_SCANNERS, MAX_SCANNERS]]) {
      $("game4Pick-" + kind).textContent = String(pick[kind]);
      setupEl.querySelector('[data-pick="' + kind + '"][data-step="-1"]').disabled = pick[kind] <= lo;
      setupEl.querySelector('[data-pick="' + kind + '"][data-step="1"]').disabled = pick[kind] >= hi;
    }
  }
  function openSetup() {
    board.cancel();
    state = "setup"; setPaused(false);
    fit(); blank();
    setupEl.hidden = false; showPick();
    startBtn.textContent = "Play";
    say("Choose how many Ruggers and Scanners to hide, then press Start game.");
    hud(); draw();
    goBtn.focus({ preventScroll: true });
  }
  // Step 2: Start game begins play with the chosen numbers.
  function start() {
    RUGGERS = clamp(pick.rug, MIN_RUGGERS, MAX_RUGGERS); SCANNERS = clamp(pick.scan, MIN_SCANNERS, MAX_SCANNERS);
    try { localStorage.setItem(SETUP_KEY, JSON.stringify({ rug: RUGGERS, scan: SCANNERS })); } catch { /* ignore */ }
    setupEl.hidden = true;
    state = "idle"; fit(); blank();
    state = "playing"; hits = 0; used = 0; elapsed = 0; finalScore = 0; lastTick = performance.now();
    startBtn.textContent = "Restart"; setPaused(false);
    say(RUGGERS + " Ruggers and " + SCANNERS + (SCANNERS === 1 ? " Scanner" : " Scanners") + " are hidden. Tap any tile to begin. The clock starts on your first tap.");
    hud(); draw();
  }
  function setMode(flag) {
    flagMode = flag;
    modeBtn.setAttribute("aria-pressed", String(flag));
    modeBtn.textContent = flag ? "Tap places: flag" : "Tap does: uncover";
    modeBtn.classList.toggle("active", flag);
  }
  function tileAt(e) {
    const rect = canvas.getBoundingClientRect();
    const c = Math.floor((e.clientX - rect.left) / (rect.width / cols)), r = Math.floor((e.clientY - rect.top) / (rect.height / ROWS));
    return c < 0 || c >= cols || r < 0 || r >= ROWS ? -1 : r * cols + c;
  }
  function toggleFlag(k) { const c = cells[k]; if (!c.open) c.flag = !c.flag; }
  canvas.addEventListener("click", e => {
    if (state !== "playing" || paused) return;
    const k = tileAt(e); if (k < 0) return;
    if (flagMode) toggleFlag(k); else uncover(k);
    hud(); draw();
  });
  canvas.addEventListener("contextmenu", e => {   // right-click on a computer places a flag
    e.preventDefault();
    if (state !== "playing" || paused) return;
    const k = tileAt(e); if (k < 0) return;
    toggleFlag(k); draw();
  });
  startBtn.addEventListener("click", openSetup);
  goBtn.addEventListener("click", start);
  setupEl.addEventListener("click", e => {
    const b = e.target.closest("button[data-pick]"); if (!b) return;
    const kind = b.dataset.pick === "scan" ? "scan" : "rug", lo = kind === "rug" ? MIN_RUGGERS : MIN_SCANNERS, hi = kind === "rug" ? MAX_RUGGERS : MAX_SCANNERS;
    pick[kind] = clamp(pick[kind] + (b.dataset.step === "1" ? 1 : -1), lo, hi);
    showPick();
  });
  modeBtn.addEventListener("click", () => setMode(!flagMode));
  if (pauseBtn) pauseBtn.addEventListener("click", () => setPaused(!paused));

  // The clock only runs while the game is on screen and a first tile has been uncovered.
  setInterval(() => {
    const now = performance.now();
    if (state === "playing" && placed && !paused && canvas.offsetParent && !document.hidden) { elapsed += Math.min((now - lastTick) / 1000, 1); hud(); }
    lastTick = now;
  }, 250);
  window.addEventListener("resize", fit);
  document.addEventListener("qsew:section", fit);

  setMode(false); hud(); fit();
})();
