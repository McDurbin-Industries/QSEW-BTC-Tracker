// Roots Rhinos mint countdown for the share page (mint.html) and the small player X shows inside a post (mint-player.html).
// The target and the wording match the Arcade countdown in dashboard.js. If the mint time changes, change it in both files.
(function () {
  "use strict";

  // Given by the site's owner: March 19, 2027 at 8:00 AM New York time (12:00 UTC).
  const MINT_TARGET_MS = Date.UTC(2027, 2, 19, 12, 0, 0);

  function pad2(n) { return String(n).padStart(2, "0"); }
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function tick() {
    const left = MINT_TARGET_MS - Date.now();
    if (left <= 0) {
      setText("mintTimer", "00 : 00 : 00 : 00");
      setText("mintTarget", "The Roots Rhinos mint start time (March 19, 2027, 8:00 AM Eastern) has passed.");
      return;
    }
    const s = Math.floor(left / 1000);
    setText("mintTimer", Math.floor(s / 86400) + " : " + pad2(Math.floor(s % 86400 / 3600)) + " : " + pad2(Math.floor(s % 3600 / 60)) + " : " + pad2(s % 60));
    const local = new Date(MINT_TARGET_MS).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
    setText("mintTarget", "March 19, 2027, 8:00 AM Eastern (New York). In your time zone: " + local + ".");
  }

  tick();
  setInterval(tick, 1000);
})();
