// The "Games" dropdown on the Arcade page. Only one game shows at a time; a hidden game pauses itself.
// Some games are only downloaded the first time they are chosen (their script is listed in LAZY), so the page stays quick to open.
(() => {
  "use strict";
  const pick = document.getElementById("gamePick");
  if (!pick) return;
  const LAZY = {};   // game panel id -> its script, loaded on first use (the same site only)
  const loaded = new Set();
  const BUILD = (document.querySelector('script[src*="gamepick.js"]') || {}).src || "";
  const version = (BUILD.match(/[?&]v=([A-Za-z0-9_]+)/) || [])[1] || "";
  function load(id) {
    const src = LAZY[id];
    if (!src || loaded.has(id)) return;
    loaded.add(id);
    const s = document.createElement("script");
    s.src = "./" + src + (version ? "?v=" + version : "");   // same build stamp as the page, so an old script is never mixed with a new page
    s.onload = () => document.dispatchEvent(new Event("qsew:section"));
    s.onerror = () => { loaded.delete(id); };          // a failed download can be tried again by choosing the game again
    document.head.appendChild(s);
  }
  function show(id) {
    for (const o of pick.options) {
      const on = o.value === id;
      const panel = document.getElementById(o.value);
      if (panel) panel.hidden = !on;
      const scores = document.getElementById(o.value + "Scores");   // a game may keep its high scores in its own window
      if (scores) scores.hidden = !on;
    }
    load(id);
    document.dispatchEvent(new Event("qsew:section")); // lets the newly shown game size its canvas
  }
  pick.addEventListener("change", () => show(pick.value));
  // The games that are only downloaded when first chosen. All are files from this same site.
  [["gameSeed", "seed.js"], ["gameCrack", "crack.js"], ["gameBank", "bank.js"], ["gameCross", "cross.js"], ["gameStampede", "stampede.js"]]
    .forEach(([id, src]) => { LAZY[id] = src; });
  show(pick.value);
})();
