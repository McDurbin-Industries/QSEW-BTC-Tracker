/* The jobsite trip in "About the founder" (Roots Rhinos tab).
 *
 * Scrolling carries the visitor across Michigan from the west side to the east, one jobsite at a time.
 *   - Behind each jobsite is a photo of its city.
 *   - The photo stays while the jobsites are in the same city. It changes only when the next jobsite is in a
 *     different city, and the change is a smooth fade from one photo into the next.
 *   - The stage is pinned while its tall track scrolls past, so nothing slides: the card fades out and in.
 *
 * Reads FounderMapPlaces (the same cities and buildings the map uses) and FounderMapData (the outline of Michigan).
 * Sets no inline styles in the markup; everything is done through classes and the style object (the page's
 * security policy allows that). Loads no outside address: the photos are files on this site, in img/cities/.
 */
(() => {
  "use strict";
  const P = window.FounderMapPlaces, D = window.FounderMapData, $ = id => document.getElementById(id);
  const wrap = $("tripWrap"), trip = $("trip"), stage = $("tripStage"), photosBox = $("tripPhotos"), cityChip = $("tripCity"), mini = $("tripMini"),
    card = $("tripCard"), count = $("tripCount"), credit = $("tripCredit"), prev = $("tripPrev"), next = $("tripNext"), skip = $("tripSkip"), end = $("tripEnd");
  if (!P || !D || !wrap || !trip || !stage || !photosBox || !card) return;

  // One photo for each city. "by" and "licence" are shown under the card, with a link to "page", as each photo's licence asks.
  const PHOTOS = window.FounderTripPhotos || {};

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const el = (name, cls, text) => { const n = document.createElement(name); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  // West to east: the cities by longitude, and inside a city the buildings in the order the map lists them.
  const cities = P.cities.slice().sort((a, b) => a.lon - b.lon);
  const stops = [];
  cities.forEach((c, ci) => { c.buildings.forEach(b => stops.push({ city: c, ci, b })); });
  const N = stops.length;
  if (!N) return;
  const firstOf = cities.map((c, ci) => stops.findIndex(s => s.ci === ci)), lastOf = cities.map((c, ci) => stops.length - 1 - stops.slice().reverse().findIndex(s => s.ci === ci));

  // ---------------------------------------------------------------- the city photos
  // One layer for each city, stacked west (bottom) to east (top). A layer has a dark backing, so a photo that is missing or
  // still loading never lets another city show through.
  const layers = cities.map(c => {
    const box = el("div", "trip-photo"), img = document.createElement("img");
    img.alt = ""; img.decoding = "async";
    img.addEventListener("load", () => img.classList.add("is-ready"));
    img.addEventListener("error", () => { img.classList.add("is-missing"); box.dataset.missing = "1"; if (cities[shown] === c) showCredit(c); });
    box.dataset.city = c.id; box.appendChild(img); photosBox.appendChild(box);
    return box;
  });
  let loaded = false;
  function loadPhotos() {
    if (loaded) return; loaded = true;
    cities.forEach((c, i) => { const ph = PHOTOS[c.id], img = layers[i].firstChild; if (ph && ph.src) img.src = ph.src; else { img.classList.add("is-missing"); layers[i].dataset.missing = "1"; } });
  }

  // Layers at or below the city on show are solid; layers above it are see-through.
  //   Going east: the new city fades in on top of the old one, which stays solid underneath until it is covered.
  //   Going west: the old city fades out and uncovers the new one, which is already solid beneath it.
  // So the picture never dips to black between two cities. A layer that is not changing is left alone, also in mid-fade.
  let shown = -1;
  function setCity(t, instant) {
    const from = shown; if (t === from) return; shown = t;
    const settled = from < 0 || getComputedStyle(layers[from]).opacity === "1";
    layers.forEach((box, i) => {
      const on = i <= t; if (box.classList.contains("is-on") === on) return;
      box.classList.remove("t-fade", "t-late");
      if (!instant) {
        if (on) box.classList.add(i === t ? "t-fade" : "t-late");       // cities skipped over switch on afterwards, unseen
        else if (i === from || !settled) box.classList.add("t-fade");
      }
      box.classList.toggle("is-on", on);
    });
    cityChip.textContent = cities[t].name;
    dots.forEach((d, i) => d.classList.toggle("is-here", i === t));
    if (me) me.style.transform = "translate(" + pts[t][0].toFixed(2) + "px," + pts[t][1].toFixed(2) + "px)";
    showCredit(cities[t]);
  }
  function showCredit(c) {
    const ph = PHOTOS[c.id]; credit.textContent = "";
    if (!ph || !ph.by || layers[cities.indexOf(c)].dataset.missing) { credit.hidden = true; return; }
    credit.hidden = false; credit.appendChild(document.createTextNode("Photo: "));
    if (ph.page) { const a = el("a", "", ph.by); a.href = ph.page; a.target = "_blank"; a.rel = "noopener noreferrer"; credit.appendChild(a); } else credit.appendChild(document.createTextNode(ph.by));
    if (ph.licence) credit.appendChild(document.createTextNode(", " + ph.licence));
  }

  // The photo drifts sideways as the visitor scrolls through a city's jobsites, so a wide skyline is seen from end to end.
  function pan(pos) {
    const t = shown; if (t < 0) return;
    const q = calm.matches ? 0.5 : Math.min(1, Math.max(0, (pos - firstOf[t]) / (lastOf[t] - firstOf[t] + 1)));
    layers.forEach((box, i) => { const x = i < t ? 85 : i > t ? 15 : 15 + 70 * q; box.firstChild.style.objectPosition = x.toFixed(1) + "% 50%"; });
  }

  // ---------------------------------------------------------------- the small map of Michigan
  const NS = "http://www.w3.org/2000/svg", svg = (name, cls) => { const n = document.createElementNS(NS, name); if (cls) n.setAttribute("class", cls); return n; };
  const k = D.proj.k, cosLat = Math.cos(D.proj.lat0 * Math.PI / 180), toXZ = (lon, lat) => [(lon - D.proj.lon0) * cosLat * k, -(lat - D.proj.lat0) * k];
  const pts = cities.map(c => toXZ(c.lon, c.lat)), dots = [];
  let me = null;
  if (mini) {
    mini.setAttribute("viewBox", "-5 -15 52 68");            // the Lower Peninsula, where all the jobsites are
    let d = "";
    for (const ring of D.rings) { for (let i = 0; i < ring.length; i += 2) d += (i ? "L" : "M") + ring[i] + " " + ring[i + 1]; d += "Z"; }
    const land = svg("path", "trip-land"); land.setAttribute("d", d); mini.appendChild(land);
    const route = svg("polyline", "trip-route"); route.setAttribute("points", pts.map(p => p[0].toFixed(2) + "," + p[1].toFixed(2)).join(" ")); mini.appendChild(route);
    pts.forEach(p => { const c = svg("circle", "trip-dot"); c.setAttribute("cx", p[0].toFixed(2)); c.setAttribute("cy", p[1].toFixed(2)); c.setAttribute("r", "1.5"); mini.appendChild(c); dots.push(c); });
    me = svg("circle", "trip-me"); me.setAttribute("r", "3"); mini.appendChild(me);
  }

  // ---------------------------------------------------------------- the card
  // Facts that describe the 3D model (not the place) belong to the map, not to the trip.
  const factsOf = b => b.facts.filter(f => !/^This model\b/.test(f));
  function fill(i) {
    const s = stops[i]; card.textContent = "";
    card.appendChild(el("span", "trip-sr", s.city.name + ", stop " + (i + 1) + " of " + N + ". "));
    card.appendChild(el("h4", "", s.b.name));
    card.appendChild(el("p", "trip-kind", s.b.kind + " · " + (s.b.place || s.city.name)));
    const ul = el("ul"); for (const f of factsOf(s.b)) ul.appendChild(el("li", "", f)); card.appendChild(ul);
    count.textContent = (i + 1) + " of " + N;
  }
  let cur = -1, swapTimer = 0;
  function setStop(i) {
    if (i === cur) return;
    const first = cur < 0; cur = i;
    setCity(stops[i].ci, first || calm.matches);
    prev.disabled = i === 0; next.disabled = i === N - 1;
    clearTimeout(swapTimer);
    if (first || calm.matches) { card.classList.remove("is-swap"); fill(i); return; }
    card.classList.add("is-swap");                                       // fade out, change the words, fade in
    swapTimer = setTimeout(() => { fill(cur); card.classList.remove("is-swap"); }, 220);
  }

  // ---------------------------------------------------------------- scrolling
  // The track is N steps tall plus one screen. How far it has been scrolled says which jobsite is on show.
  trip.style.setProperty("--trip-stops", String(N));
  const range = () => trip.offsetHeight - stage.offsetHeight;
  function update() {
    if (trip.offsetParent === null) return;                               // the Roots Rhinos tab is not open
    const r = trip.getBoundingClientRect(), span = range();
    if (r.top < window.innerHeight * 2.5 && r.bottom > -window.innerHeight) loadPhotos();
    const pos = span > 0 ? Math.min(N - 1e-6, Math.max(0, -r.top / span * N)) : 0;
    setStop(Math.floor(pos)); pan(pos);
  }
  let queued = false;
  const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; update(); }); };
  function goTo(i) {
    const top = trip.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: Math.round(top + (i + 0.5) / N * range()), behavior: calm.matches ? "auto" : "smooth" });
  }
  prev.addEventListener("click", () => goTo(Math.max(0, cur - 1)));
  next.addEventListener("click", () => goTo(Math.min(N - 1, cur + 1)));
  if (skip && end) skip.addEventListener("click", () => { end.scrollIntoView({ block: "start", behavior: "auto" }); end.focus({ preventScroll: true }); });

  wrap.hidden = false;
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue);
  document.addEventListener("qsew:section", queue);
  update();
})();
