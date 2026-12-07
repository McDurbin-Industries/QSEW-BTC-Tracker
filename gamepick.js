// Switches between the arcade games. Only one game panel shows at a time; the hidden one pauses itself.
(() => {
  "use strict";
  const tabs = [...document.querySelectorAll("#gamePick [role=tab]")];
  tabs.forEach(b => b.addEventListener("click", () => {
    for (const t of tabs) {
      const on = t === b;
      t.setAttribute("aria-selected", String(on));
      const panel = document.getElementById(t.dataset.game);
      if (panel) panel.hidden = !on;
      const scores = document.getElementById(t.dataset.game + "Scores");   // a game may keep its high scores in its own window
      if (scores) scores.hidden = !on;
    }
    document.dispatchEvent(new Event("qsew:section")); // lets the newly shown game size its canvas
  }));
})();
