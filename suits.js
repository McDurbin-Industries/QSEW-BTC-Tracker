// "Suits" slideshow (Roots Rhinos tab, About the builder panel).
// Shows the NFTs the owner picked in the private picker page. The publish job copies each picked picture onto this
// site (img/suits/) and writes the list to data/suits.json, so this page never loads anything from another website.
// It scrolls sideways by itself, stops while touched, and has a Pause button. People who ask their device for
// less motion get no automatic scrolling; they can still swipe.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const box = $("suits"), track = $("suitsTrack"), pauseBtn = $("suitsPause"), note = $("suitsNote"), view = $("rhinosView");
  if (!box || !track || !pauseBtn || !note || !view) return;

  const SPEED = 40;            // pixels per second
  const RESUME_AFTER_MS = 3000; // after a touch or swipe, wait this long before moving again
  const IMG_RE = /^img\/suits\/[0-9a-f]{16}\.webp$/;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  let loop = 0, raf = 0, last = 0, pos = 0, userPaused = false, holdUntil = 0, ready = false;

  const valid = s => s && typeof s.name === "string" && s.name.length > 0 && s.name.length <= 200 && typeof s.img === "string" && IMG_RE.test(s.img) &&
    (s.collection === undefined || s.collection === null || (typeof s.collection === "string" && s.collection.length <= 200));

  function card(s, copy) {
    const li = document.createElement("li");
    if (copy) li.setAttribute("aria-hidden", "true"); // the second set only exists so the loop has no gap
    const fig = document.createElement("figure");
    const img = document.createElement("img");
    img.src = "./" + s.img;
    img.alt = copy ? "" : s.name;
    img.width = 220; img.height = 220;
    img.loading = "lazy"; img.decoding = "async";
    const cap = document.createElement("figcaption");
    cap.textContent = s.name;
    if (s.collection && s.collection !== s.name) {
      const c = document.createElement("span");
      c.className = "coll";
      c.textContent = s.collection;
      cap.appendChild(c);
    }
    fig.append(img, cap);
    li.appendChild(fig);
    return li;
  }

  const canMove = () => ready && !userPaused && !calm.matches && !view.hidden && !document.hidden && loop > 0;

  function frame(t) {
    raf = 0;
    if (!canMove()) { last = 0; return; }
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    if (Date.now() >= holdUntil) {
      pos = box.scrollLeft + SPEED * dt;
      if (pos >= loop) pos -= loop;   // jump back by exactly one set: looks the same, so the loop never ends
      box.scrollLeft = pos;
    }
    raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf && canMove()) { last = 0; raf = requestAnimationFrame(frame); } }
  function hold() { holdUntil = Date.now() + RESUME_AFTER_MS; }

  function measure() {
    const first = track.children[0], copyStart = track.querySelector("li[aria-hidden]");
    loop = first && copyStart ? copyStart.offsetLeft - first.offsetLeft : 0;
  }

  function setPaused(p) {
    userPaused = p;
    pauseBtn.textContent = p ? "Play" : "Pause";
    pauseBtn.setAttribute("aria-pressed", String(p));
    wake();
  }

  async function load() {
    let list;
    try {
      const res = await fetch("./data/suits.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      list = await res.json();
      if (!Array.isArray(list)) throw new Error("Unexpected data");
    } catch {
      note.textContent = "The suits can't be shown right now.";
      return;
    }
    const suits = list.filter(valid).slice(0, 500);
    if (!suits.length) { note.textContent = "No suits picked yet."; return; }

    suits.forEach(s => track.appendChild(card(s, false)));
    if (!calm.matches) suits.forEach(s => track.appendChild(card(s, true)));
    note.textContent = (suits.length === 1 ? "1 suit." : suits.length + " suits.") + (calm.matches && suits.length > 1 ? " Swipe to see more." : "");
    pauseBtn.hidden = calm.matches;
    ready = true;
    measure();
    wake();
  }

  // Touching, swiping, scrolling with a mouse wheel or moving into it with the keyboard stops it for a moment.
  ["pointerdown", "touchstart", "wheel", "focusin", "keydown"].forEach(ev => box.addEventListener(ev, hold, { passive: true }));
  box.addEventListener("pointerup", hold, { passive: true });
  box.addEventListener("touchend", hold, { passive: true });
  // If someone swipes past the end of the first set, keep them inside the loop.
  box.addEventListener("scroll", () => { if (loop > 0 && box.scrollLeft >= loop + box.clientWidth) box.scrollLeft -= loop; }, { passive: true });
  pauseBtn.addEventListener("click", () => setPaused(!userPaused));
  document.addEventListener("qsew:section", () => { measure(); wake(); });
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("resize", () => { measure(); wake(); });
  track.addEventListener("load", () => measure(), true); // pictures loading can change the widths
  calm.addEventListener?.("change", () => location.reload());

  load();
})();
