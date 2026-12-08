// Arcade mini-game: "Crack the Wallet". A code-breaking game: the rhino locks a wallet with a secret 4-digit code, and the player works it out from clues.
// Self-contained and for fun only: it reads no prices. The only thing sent anywhere is a saved high score (three letters and the score, see scores.js).
// The rhino is Roots Rhinos artwork from the site's owner, shown on a code-board background drawn for this game (img/crack-card.webp).
//
// THE RULES
//  - The secret code is 4 digits, 0 to 9. A digit can appear more than once (like a real PIN).
//  - The player has 10 guesses per code. After each guess two clues appear:
//      gold dots  = digits that are right and in the right place
//      white dots = digits that are in the code but in a different place
//    (Each digit of the code is counted once, so repeats are never double-counted.)
//  - Crack a code and the next one is locked. Fail to crack one in 10 guesses and the game ends.
//  - Points per cracked code: (11 − guesses used) × 10. First guess = 100, tenth guess = 10. The score is the total.
//  - There is no clock, so there is no Pause button: the player can take as long as they like.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const startBtn = $("game7Start"), slots = $("game7Slots"), pad = $("game7Pad"), list = $("game7List"), statusEl = $("game7Status"), sayEl = $("game7Say");
  if (!startBtn || !slots || !pad || !list || !statusEl || !sayEl || !window.QSEWScores) return;
  const LEN = 4, TRIES = 10;
  let state = "idle", code = [], entry = [], guesses = 0, score = 0, cracked = 0;

  const board = window.QSEWScores.create({ key: "qsew-scores-crack", game: "crack", note: "score7Note", form: "score7Form", input: "score7Name", save: "score7Save", label: "score7FormLabel", body: "score7Body", onChange: () => hud() });

  function randInt(n) {   // fair, using the browser's secure random numbers
    const lim = Math.floor(4294967296 / n) * n, buf = new Uint32Array(1);
    for (;;) {
      try { crypto.getRandomValues(buf); } catch { return Math.floor(Math.random() * n); }
      if (buf[0] < lim) return buf[0] % n;
    }
  }
  const say = t => { statusEl.textContent = t; };
  // Clues for one guess: [right place, right digit wrong place].
  function clues(guess, secret) {
    let exact = 0; const g = [], s = [];
    for (let k = 0; k < LEN; k++) { if (guess[k] === secret[k]) exact++; else { g.push(guess[k]); s.push(secret[k]); } }
    let near = 0;
    for (const d of g) { const j = s.indexOf(d); if (j >= 0) { near++; s.splice(j, 1); } }
    return [exact, near];
  }
  function hud() {
    $("game7Left").textContent = state === "playing" ? String(TRIES - guesses) : "—";
    $("game7Cracked").textContent = String(cracked);
    $("game7Score").textContent = String(score);
    $("game7Best").textContent = String(board.best());
    for (const b of pad.querySelectorAll("button")) b.disabled = state !== "playing" || (b.dataset.k === "go" && entry.length !== LEN) || (b.dataset.k === "del" && !entry.length) || (/^\d$/.test(b.dataset.k) && entry.length === LEN);
    const cells = slots.children;
    for (let k = 0; k < LEN; k++) { cells[k].textContent = entry[k] !== undefined ? String(entry[k]) : ""; cells[k].classList.toggle("next", state === "playing" && k === entry.length); }
  }
  function addRow(guess, [exact, near]) {
    const li = document.createElement("li");
    const n = document.createElement("span"); n.className = "crack-guess"; n.textContent = guess.join(" ");
    const pegs = document.createElement("span"); pegs.className = "crack-pegs";
    pegs.setAttribute("aria-label", exact + " right place, " + near + " wrong place");
    for (let k = 0; k < LEN; k++) { const i = document.createElement("i"); i.className = k < exact ? "gold" : k < exact + near ? "white" : ""; pegs.appendChild(i); }
    const t = document.createElement("span"); t.className = "crack-clue"; t.textContent = exact + " right · " + near + " moved";
    li.append(n, pegs, t);
    list.prepend(li);   // newest guess on top, so it is next to the keypad on a phone
  }
  function lock() {
    code = Array.from({ length: LEN }, () => randInt(10));
    entry = []; guesses = 0; list.replaceChildren();
    sayEl.textContent = cracked ? "Lucky. I've locked a new wallet." : "I've locked the wallet. 4 digits. Good luck.";
    hud();
  }
  function key(k) {
    if (state !== "playing") return;
    if (/^\d$/.test(k) && entry.length < LEN) entry.push(Number(k));
    else if (k === "del") entry.pop();
    else if (k === "go" && entry.length === LEN) guess();
    hud();
  }
  function guess() {
    guesses += 1;
    const c = clues(entry, code); addRow(entry, c);
    const g = entry; entry = [];
    if (c[0] === LEN) {
      const pts = (TRIES + 1 - guesses) * 10;
      score += pts; cracked += 1;
      say("Cracked in " + guesses + (guesses === 1 ? " guess" : " guesses") + ": +" + pts + ". The next wallet is locked.");
      lock(); return;
    }
    if (guesses >= TRIES) {
      state = "over";
      sayEl.textContent = "Still locked. The code was " + code.join("") + ".";
      const table = score > 0 && board.offer(score);
      say("Out of guesses. You cracked " + cracked + (cracked === 1 ? " wallet" : " wallets") + " for " + score + " points." + (table ? " That makes the table." : score ? "" : " No score this time."));
      startBtn.textContent = "Play again";
      return;
    }
    say(g.join("") + ": " + c[0] + " in the right place, " + c[1] + " in the wrong place. " + (TRIES - guesses) + " guesses left.");
  }
  function start() {
    board.cancel();
    state = "playing"; score = 0; cracked = 0; startBtn.textContent = "Restart";
    say("Enter 4 digits and press Guess.");
    lock();
  }
  pad.addEventListener("click", e => { const b = e.target.closest("button"); if (b && pad.contains(b)) key(b.dataset.k); });
  document.addEventListener("keydown", e => {   // a computer keyboard works too
    const panel = $("gameCrack");
    if (state !== "playing" || !panel || panel.hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (/^\d$/.test(e.key)) { key(e.key); e.preventDefault(); }
    else if (e.key === "Backspace") { key("del"); e.preventDefault(); }
    else if (e.key === "Enter" && e.target.tagName !== "BUTTON") { key("go"); e.preventDefault(); }
  });
  startBtn.addEventListener("click", start);
  hud();
})();
