// "About the founder" map (Roots Rhinos tab).
// A flat top view of Michigan with a pin on each city where the founder did electrical work. Picking a city makes
// the camera drop from the top view into a small 3D model of the buildings there; picking a building moves in on it.
//
// The parts:
//   founder-map-data.js    the outline of Michigan (made by scripts/build_michigan_outline.mjs from Census Bureau data)
//   founder-map-places.js  the cities, the buildings, their facts and their simple 3D shapes (edit this to add a building)
//   founder-map-gl.js      the drawing engine (WebGL). It only draws; it knows nothing about cities
//   founder-map.js         this file: the buttons, the camera moves, and what is said about each building
//
// Everything a visitor can do here is a real button (the pins, the building names, Back, Turn), so it works with a
// keyboard and a screen reader. The picture itself is decoration. People who ask their device for less motion get
// no camera flight: the view changes at once. Without WebGL the map is drawn flat and the buildings are a list.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const stage = $("fmapStage"), canvas = $("fmapCanvas"), pinsBox = $("fmapPins"), backBtn = $("fmapBack"), turnBox = $("fmapTurn"),
    turnL = $("fmapTurnL"), turnR = $("fmapTurnR"), tag = $("fmapTag"), chipsBox = $("fmapChips"), card = $("fmapCard"), tabView = $("rhinosView");
  const D = window.FounderMapData, P = window.FounderMapPlaces;
  if (!stage || !canvas || !pinsBox || !backBtn || !turnBox || !turnL || !turnR || !tag || !chipsBox || !card || !tabView || !D || !P) return;
  const root = stage.parentElement;          // the whole map: the picture, the building buttons and the card

  const FOV = 32;                 // the camera's field of view, in degrees
  const DROP_MS = 1900, RISE_MS = 1300, MOVE_MS = 700, TURN_MS = 350;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- small maths ----------
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // slow, fast, slow
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const ramp = (from, to, t) => { const u = clamp((t - from) / (to - from), 0, 1); return u * u * (3 - 2 * u); };
  const zoom = (a, b, t) => a * Math.pow(b / a, t);                                  // steady-feeling change of distance

  // ---------- colours: taken from the site's own theme, so a new theme recolours the map too ----------
  const theme = getComputedStyle(document.documentElement);
  function colour(name, fallback) {
    const m = /^#([0-9a-f]{6})$/i.exec(theme.getPropertyValue(name).trim()) || /^#([0-9a-f]{6})$/i.exec(fallback);
    const n = parseInt(m[1], 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  function palette() {
    const panel = colour("--panel", "#10201b"), panel2 = colour("--panel2", "#152a23"), text = colour("--text", "#f3f6f1"),
      pine = colour("--pine", "#1f6f4a"), accent = colour("--accent", "#f2c14e"), black = [0, 0, 0];
    const land = mix(panel, pine, 0.5);
    return {
      bg: panel, land, landEdge: mix(pine, text, 0.35), slabSide: mix(land, black, 0.5),
      road: mix(panel, text, 0.14), water: [0.10, 0.27, 0.40], grass: mix(land, pine, 0.6), lot: mix(panel2, text, 0.07),
      field: [0.18, 0.52, 0.30], path: mix(panel, text, 0.42),
      context: mix(panel2, text, 0.09), contextRoof: mix(panel2, text, 0.16),
      wall: mix(panel2, text, 0.34), roof: mix(panel2, text, 0.48), window: accent, windowOff: mix(panel, accent, 0.14), accent,
    };
  }

  // ---------- the places ----------
  const k = D.proj.k, cosLat = Math.cos(D.proj.lat0 * Math.PI / 180);
  const toXZ = (lon, lat) => [(lon - D.proj.lon0) * cosLat * k, -(lat - D.proj.lat0) * k];

  // The space a building's shapes take up: used to aim the camera at it and to place its name tag.
  function boxOf(parts) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0;
    const grow = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
    for (const p of parts) {
      top = Math.max(top, (p.y0 || 0) + p.h);
      if (p.shape === "prism") for (const [x, z] of p.poly) grow(x, z);
      else if (p.shape === "cyl") { grow(p.x - p.r, p.z - p.r); grow(p.x + p.r, p.z + p.r); }
      else {
        const a = (p.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
        const hx = (p.w * c + p.d * s) / 2, hz = (p.w * s + p.d * c) / 2;
        grow(p.x - hx, p.z - hz); grow(p.x + hx, p.z + hz);
      }
    }
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: top };
  }

  const cities = P.cities.map(c => {
    const [x, z] = toXZ(c.lon, c.lat);
    const buildings = c.buildings.map(b => ({ ...b, box: boxOf(b.parts) }));
    // Every solid thing in the city as a plain box, to work out what fits on screen and what hides what.
    const solids = [];
    const solid = (part, owner) => { const k = boxOf([part]); solids.push({ owner, x0: k.x - k.w / 2, x1: k.x + k.w / 2, z0: k.z - k.d / 2, z1: k.z + k.d / 2, y0: part.y0 || 0, y1: k.h }); };
    for (const b of c.buildings) for (const part of b.parts) solid(part, b.id);
    for (const part of c.blocks || []) solid(part, null);
    const basePts = [], topPts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, -c.slab.h]) basePts.push([sx * c.slab.w / 2, y, sz * c.slab.d / 2]);
    for (const k of solids) for (const px of [k.x0, k.x1]) for (const pz of [k.z0, k.z1]) topPts.push([px, k.y1, pz]);
    for (const b of buildings) {
      const mine = solids.filter(k => k.owner === b.id);
      b.tops = mine.flatMap(k => [[k.x0, k.y1, k.z0], [k.x1, k.y1, k.z0], [k.x0, k.y1, k.z1], [k.x1, k.y1, k.z1]]);
      b.corners = b.tops.concat(mine.flatMap(k => [[k.x0, k.y0, k.z0], [k.x1, k.y0, k.z0], [k.x0, k.y0, k.z1], [k.x1, k.y0, k.z1]]));
    }
    return { ...c, x, z, buildings, solids, basePts, topPts,
      scene: { slab: c.slab, win: c.win || 4, ground: c.ground || [], blocks: c.blocks || [], buildings: buildings.map(b => ({ id: b.id, parts: b.parts })) } };
  });
  const total = cities.reduce((n, c) => n + c.buildings.length, 0);

  // ---------- state ----------
  let gl = null, tried = false;       // the drawing engine, made the first time the tab is shown
  let mode = "overview";              // "overview" (Michigan) or "city"
  let city = null, building = null;
  let cam = null;                     // what the camera is doing right now
  let busy = false;                   // true during the flight between Michigan and a city: buttons wait
  let goal = null;                    // where a camera move inside a city is heading, while it is under way
  let wantBack = false;               // "Back" was pressed during the flight down: go back up as soon as it lands
  let frame = 0, anim = 0;
  const pins = new Map(), chips = new Map();

  // ---------- camera positions ----------
  const aspect = () => Math.max(0.2, stage.clientWidth / Math.max(1, stage.clientHeight));

  function overviewCam() {
    const b = D.bounds, t = Math.tan(FOV * Math.PI / 360);
    const dist = Math.max((b.maxZ - b.minZ) / 2 / t, (b.maxX - b.minX) / 2 / (t * aspect())) * 1.1;
    return { layer: "state", target: [(b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2], dist, pitch: 90, yaw: 0, fov: FOV, fog: 0, selected: null };
  }
  const RAD = Math.PI / 180;
  // Where the camera itself is (the same rule the drawing engine uses).
  function eyeOf(v) {
    const p = v.pitch * RAD, y = v.yaw * RAD;
    return [v.target[0] + v.dist * Math.sin(y) * Math.cos(p), v.target[1] + v.dist * Math.sin(p), v.target[2] + v.dist * Math.cos(y) * Math.cos(p)];
  }
  // How far back the camera must be for every one of these points to be inside the picture,
  // with a little room left round the edge (edge = 0.92 leaves 8%).
  function fitDist(pts, target, pitch, yaw, edge) {
    const p = pitch * RAD, y = yaw * RAD;
    const f = [-Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p)];      // the way the camera looks
    const r = [Math.cos(y), 0, -Math.sin(y)];                                              // to the camera's right
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];   // up, as the camera sees it
    const tv = Math.tan(FOV * RAD / 2) * edge, th = tv * aspect();
    let need = 1;
    for (const q of pts) {
      const d = [q[0] - target[0], q[1] - target[1], q[2] - target[2]];
      const along = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      const side = Math.abs(d[0] * r[0] + d[1] * r[1] + d[2] * r[2]), rise = Math.abs(d[0] * u[0] + d[1] * u[1] + d[2] * u[2]);
      need = Math.max(need, side / th - along, rise / tv - along);
    }
    return need;
  }
  // An upright phone shows a tall, narrow picture. A city may name a second direction to look from ("yawTall")
  // that turns its long side away from the viewer, so the model comes out bigger there.
  const tall = () => aspect() < 1;
  const cityYaw = c => (tall() && c.yawTall !== undefined ? c.yawTall : c.yaw === undefined ? -28 : c.yaw);
  // The whole base stays in the picture (its corners may come close to the edge); the buildings keep a clear margin.
  const cityDist = (c, pitch, yaw) => Math.max(fitDist(c.basePts, [0, 0, 0], pitch, yaw, 0.97), fitDist(c.topPts, [0, 0, 0], pitch, yaw, 0.9));
  // On an upright phone the picture is tall and narrow, so the camera looks from higher up: the model then fills more of it.
  const cityPitch = c => (c.pitch || 40) + (tall() ? 10 : 0);
  function cityCam(c, yaw, pitch) {
    const v = { layer: "scene", target: [0, 0, 0], dist: 1, pitch: pitch || cityPitch(c), yaw: yaw === undefined ? cityYaw(c) : yaw, fov: FOV, fog: 0, selected: null };
    v.dist = cityDist(c, v.pitch, v.yaw);
    return v;
  }
  // Close on one building: it fills about six tenths of the picture, so its neighbours still show where it stands.
  function buildingCam(b, yaw) {
    const v = { layer: "scene", target: [b.box.x, b.box.h * 0.38, b.box.z], dist: 1, pitch: 24, yaw, fov: FOV, fog: 0, selected: b.id };
    v.dist = fitDist(b.corners, v.target, v.pitch, yaw, 0.6);
    return v;
  }
  // Does the straight line from a to b pass through this box?
  function blocked(a, b, k) {
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[a[0], b[0] - a[0], k.x0, k.x1], [a[1], b[1] - a[1], k.y0, k.y1], [a[2], b[2] - a[2], k.z0, k.z1]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
      let n = (lo - o) / d, m = (hi - o) / d;
      if (n > m) [n, m] = [m, n];
      t0 = Math.max(t0, n); t1 = Math.min(t1, m);
      if (t0 > t1) return false;
    }
    return true;
  }
  // Chooses the side to look at a building from: the smallest turn (in eighths of a circle) from which
  // the least of it is hidden behind its neighbours.
  function clearYaw(c, b, yaw) {
    // Test points spread through each part of the building. A point counts as seen when no other box
    // (a neighbour, or another part of this same building) lies between it and the camera.
    const pts = [];
    for (const k of c.solids) {
      if (k.owner !== b.id) continue;
      for (const fx of [0.1, 0.5, 0.9]) for (const fz of [0.1, 0.5, 0.9]) for (const fy of [0.3, 0.6, 0.95]) pts.push({ part: k, at: [lerp(k.x0, k.x1, fx), lerp(k.y0, k.y1, fy), lerp(k.z0, k.z1, fz)] });
    }
    let best = yaw, most = -1;
    for (const by of [0, 45, -45, 90, -90, 135, -135, 180]) {
      const eye = eyeOf(buildingCam(b, yaw + by));
      const seen = pts.filter(q => !c.solids.some(o => o !== q.part && blocked(eye, q.at, o))).length;
      if (seen > most) { best = yaw + by; most = seen; }
    }
    return best;
  }
  const restCam = () => (mode === "overview" ? overviewCam() : building ? buildingCam(building, cam ? cam.yaw : undefined) : cityCam(city, cam && cam.layer === "scene" ? cam.yaw : undefined, cam && cam.layer === "scene" ? cam.pitch : undefined));

  // ---------- drawing ----------
  function draw() {
    frame = 0;
    if (!gl || tabView.hidden || !stage.clientWidth || !cam) return;
    gl.resize();
    gl.draw(cam);
    place();
  }
  const requestDraw = () => { if (gl && !frame && !anim) frame = requestAnimationFrame(draw); };

  // Puts the city pins and the selected building's name tag where the camera now shows them.
  function place() {
    if (cam.layer === "state") {
      for (const c of cities) { const p = gl.project([c.x, 0, c.z]), el = pins.get(c.id); el.style.left = p.x.toFixed(1) + "px"; el.style.top = p.y.toFixed(1) + "px"; }
    }
    let show = false;
    if (mode === "city" && building && cam.layer === "scene" && cam.fog < 0.3) {
      // The tag sits over the middle of the building, just above the highest point of it on screen, so it covers none of it.
      const p = gl.project([building.box.x, building.box.h, building.box.z]);
      if (p.visible) {
        const topY = Math.min(p.y, ...building.tops.map(q => gl.project(q).y));
        show = true; tag.hidden = false;                       // shown first, so its width can be measured
        const half = tag.offsetWidth / 2 + 6;                  // a long name must not run off the side
        const left = clamp(p.x, half, Math.max(half, stage.clientWidth - half));
        // ... and must not sit on the Back button in the corner: if it would, it stays just under the button.
        const clash = !backBtn.hidden && left - half < backBtn.offsetLeft + backBtn.offsetWidth;
        const least = clash ? backBtn.offsetTop + backBtn.offsetHeight + tag.offsetHeight + 6 : 34;
        tag.style.left = left.toFixed(1) + "px"; tag.style.top = Math.max(least, topY - 8).toFixed(1) + "px";
      }
    }
    if (!show) tag.hidden = true;
  }

  function stopAnim() { if (anim) { cancelAnimationFrame(anim); anim = 0; } }
  // Runs step(0..1) over ms, drawing each frame. With "reduce motion", or with no 3D, it jumps straight to the end.
  function animate(ms, step, done) {
    stopAnim();
    if (!gl || calm.matches || document.hidden || tabView.hidden) { step(1); draw(); if (done) done(); return; }
    const t0 = performance.now();
    const tick = now => {
      const t = clamp((now - t0) / ms, 0, 1);
      step(t);
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      draw();
      if (t < 1) anim = requestAnimationFrame(tick);
      else { anim = 0; if (done) done(); }
    };
    anim = requestAnimationFrame(tick);
  }

  // The flight between the top view of Michigan and a city's model, in two halves:
  //   1. over the flat map: move over the city and fall towards it, until the screen is nothing but land colour;
  //   2. over the model: keep falling and tilt, as the buildings appear out of that same colour.
  // The engine's "fog" makes both pictures exactly the land colour at the moment they swap, so no jump shows.
  function fly(c, end, up, done) {
    const top = overviewCam(), near = top.dist * 0.05, high = end.dist * 3.2, swap = 0.42;
    animate(up ? RISE_MS : DROP_MS, u => {
      const t = up ? 1 - u : u;
      if (t < swap) {
        const a = t / swap, e = ease(a);
        cam = { layer: "state", target: [lerp(top.target[0], c.x, e), 0, lerp(top.target[2], c.z, e)], dist: zoom(top.dist, near, e), pitch: 90, yaw: 0, fov: FOV, fog: ramp(0.5, 1, a), selected: null };
      } else {
        const b = (t - swap) / (1 - swap), e = easeOut(b);
        cam = { layer: "scene", target: end.target, dist: zoom(high, end.dist, e), pitch: lerp(90, end.pitch, ease(ramp(0.1, 1, b))), yaw: lerp(0, end.yaw, ease(b)), fov: FOV, fog: 1 - ramp(0, 0.5, b), selected: b > 0.6 ? end.selected : null };
      }
    }, done);
  }

  // A plain move of the camera inside a city's model. "goal" is where it is heading.
  function moveTo(to, ms) {
    const from = cam;
    goal = to;
    animate(ms, t => {
      const e = ease(t);
      cam = { ...to, target: from.target.map((v, i) => lerp(v, to.target[i], e)), dist: zoom(from.dist, to.dist, e), pitch: lerp(from.pitch, to.pitch, e), yaw: lerp(from.yaw, to.yaw, e) };
    }, () => { goal = null; refit(); });
  }
  // If a move is still under way, finish it at once. Called before a turn or a drag,
  // so the camera is never left stranded half-way between two views.
  function settle() {
    if (!anim || !goal) return;
    stopAnim(); cam = goal; goal = null; draw();
  }
  // Keeps the resting camera at the right distance for the picture's present shape
  // (after the window is resized or a phone is turned on its side).
  function refit() {
    if (!gl || !cam || busy || anim || !stage.clientWidth) return;
    const d = restCam().dist;
    if (Math.abs(d - cam.dist) > 0.01) { cam = { ...cam, dist: d }; requestDraw(); }
  }

  // ---------- what the visitor does ----------
  function openCity(c) {
    if (busy || (mode === "city" && city === c)) return;
    city = c; building = c.buildings.length === 1 ? c.buildings[0] : null; mode = "city";
    renderUi();
    if (!gl) return;                                   // no 3D: the list and the cards are the whole of it
    busy = true; wantBack = false;
    gl.setScene(c.scene);
    pinsBox.classList.add("is-away");
    backBtn.focus({ preventScroll: true });
    const end = building ? buildingCam(building, clearYaw(c, building, cityYaw(c))) : cityCam(c);
    fly(c, end, false, () => {
      busy = false; pinsBox.hidden = true; cam = { ...end, dist: restCam().dist }; draw();
      if (wantBack) closeCity();
    });
  }

  function closeCity() {
    if (mode !== "city") return;
    if (busy) { wantBack = true; return; }             // pressed during the flight: it is not ignored, it waits for the landing
    const c = city;
    if (!gl) { mode = "overview"; city = building = null; renderUi(); pins.get(c.id).focus({ preventScroll: true }); return; }
    busy = true; wantBack = false; stopAnim(); goal = null; drag = null;
    const from = { ...cam, target: cam.target.slice(), yaw: ((cam.yaw + 180) % 360 + 360) % 360 - 180 };   // the short way round
    pinsBox.hidden = false;
    fly(c, from, true, () => {
      // Focus goes back to the city's pin, unless the visitor has already moved on to another part of the page.
      const at = document.activeElement, mine = !at || at === document.body || root.contains(at);
      busy = false; wantBack = false; mode = "overview"; city = building = null; cam = overviewCam();
      pinsBox.classList.remove("is-away"); renderUi(); draw();
      if (mine) pins.get(c.id).focus({ preventScroll: true });
    });
  }

  function selectBuilding(b) {
    if (busy || mode !== "city") return;
    building = b;
    renderUi();
    if (!gl) return;
    cam = { ...cam, selected: b ? b.id : null };
    moveTo(b ? buildingCam(b, clearYaw(city, b, cam.yaw)) : cityCam(city, cam.yaw), MOVE_MS);
  }

  function turn(by) {
    if (busy || mode !== "city" || !gl) return;
    settle();
    moveTo(building ? { ...buildingCam(building, cam.yaw + by), pitch: cam.pitch } : cityCam(city, cam.yaw + by, cam.pitch), TURN_MS);
  }

  // Dragging turns the model (and, with a mouse, tips it). A tap picks the building under the finger.
  // Up-and-down finger drags are left to the page, so the page still scrolls over the picture.
  let drag = null;
  canvas.addEventListener("pointerdown", e => {
    if (busy || mode !== "city" || !gl || (e.pointerType === "mouse" && e.button !== 0)) return;
    settle();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  });
  canvas.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id || busy || mode !== "city" || !gl) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) { drag.moved = true; if (anim) { settle(); drag.yaw = cam.yaw; drag.pitch = cam.pitch; } }
    cam = { ...cam, yaw: drag.yaw - dx * 0.35, pitch: e.pointerType === "touch" ? cam.pitch : clamp(drag.pitch + dy * 0.2, 14, 72) };
    cam.dist = building ? buildingCam(building, cam.yaw).dist : cityDist(city, cam.pitch, cam.yaw);   // it stays in the picture as it turns
    requestDraw();
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = !drag.moved && e.type === "pointerup";
    drag = null;
    if (!tap || busy || mode !== "city" || !gl) return;
    const box = canvas.getBoundingClientRect(), id = gl.pick(e.clientX - box.left, e.clientY - box.top);
    const b = id && city.buildings.find(x => x.id === id);
    if (b && b !== building) selectBuilding(b);
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // ---------- the buttons and the words ----------
  const el = (name, cls, text) => { const n = document.createElement(name); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function buildPins() {
    for (const c of cities) {
      const b = el("button", "fmap-pin l-" + (c.label || "right"));
      b.type = "button";
      b.appendChild(el("span", "", c.name));
      b.setAttribute("aria-label", c.name + ", " + (c.buildings.length === 1 ? "1 building" : c.buildings.length + " buildings"));
      b.addEventListener("click", () => openCity(c));
      pinsBox.appendChild(b);
      pins.set(c.id, b);
    }
  }

  function buildChips() {
    chipsBox.textContent = ""; chips.clear();
    if (!city || city.buildings.length < 2) return;
    for (const b of city.buildings) {
      const c = el("button", "fmap-chip", b.name);
      c.type = "button";
      c.addEventListener("click", () => selectBuilding(building === b ? null : b));
      chipsBox.appendChild(c);
      chips.set(b.id, c);
    }
  }

  let chipsFor = null;
  function renderUi() {
    const inCity = mode === "city";
    backBtn.hidden = !inCity || !gl;
    turnBox.hidden = !inCity || !gl;
    if (chipsFor !== city) { chipsFor = city; buildChips(); }
    chipsBox.hidden = !inCity || city.buildings.length < 2;
    for (const [id, c] of chips) { const on = !!building && building.id === id; c.classList.toggle("active", on); c.setAttribute("aria-pressed", String(on)); }
    if (tried && !gl) for (const [id, p] of pins) { const on = inCity && city.id === id; p.classList.toggle("is-on", on); p.setAttribute("aria-pressed", String(on)); }
    tag.textContent = building ? building.name : "";

    card.textContent = "";
    if (!inCity) {
      card.appendChild(el("p", "muted", "Pick a city on the map. " + total + " buildings in " + cities.length + " cities."));
    } else if (!building) {
      card.appendChild(el("h3", "", city.name));
      card.appendChild(el("p", "muted", city.buildings.length + " buildings here. Pick one below" + (gl ? ", or tap it in the model." : ".")));
    } else {
      card.appendChild(el("h3", "", building.name));
      card.appendChild(el("p", "fmap-kind", building.kind + " · " + (building.place || city.name)));
      const ul = el("ul");
      for (const f of building.facts) ul.appendChild(el("li", "", f));
      card.appendChild(ul);
    }
    if (inCity && !gl) card.appendChild(el("p", "muted small", "This browser can't show the 3D models, so the buildings are listed here instead."));
  }

  // ---------- without WebGL: a flat drawing of Michigan under the same pins ----------
  function buildFlat() {
    const NS = "http://www.w3.org/2000/svg", b = D.bounds, pad = 5, w = b.maxX - b.minX + pad * 2, h = b.maxZ - b.minZ + pad * 2;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "fmap-flat"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
    svg.setAttribute("viewBox", [b.minX - pad, b.minZ - pad, w, h].join(" "));
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", D.rings.map(r => { let d = ""; for (let i = 0; i < r.length; i += 2) d += (i ? "L" : "M") + r[i] + " " + r[i + 1]; return d + "Z"; }).join(""));
    svg.appendChild(path);
    canvas.hidden = true;
    stage.insertBefore(svg, pinsBox);
    const placeFlat = () => {
      const W = stage.clientWidth, H = stage.clientHeight, s = Math.min(W / w, H / h), ox = (W - w * s) / 2, oy = (H - h * s) / 2;
      for (const c of cities) { const p = pins.get(c.id); p.style.left = (ox + (c.x - b.minX + pad) * s).toFixed(1) + "px"; p.style.top = (oy + (c.z - b.minZ + pad) * s).toFixed(1) + "px"; }
    };
    new ResizeObserver(placeFlat).observe(stage);
    placeFlat();
  }

  // ---------- start ----------
  // The drawing engine is made the first time the Roots Rhinos tab is shown, so people who never open it pay nothing.
  function start() {
    if (tried || tabView.hidden || !stage.clientWidth) return;
    tried = true;
    const make = window.FounderMapGL && window.FounderMapGL.create;
    gl = make ? make(canvas, { colors: palette(), maxPixelRatio: 2 }) : null;
    if (!gl) { buildFlat(); renderUi(); return; }
    gl.setLand({ verts: D.verts, tris: D.tris, rings: D.rings });
    gl.onrestore = () => { if (city) gl.setScene(city.scene); requestDraw(); };
    cam = overviewCam();
    new ResizeObserver(() => { refit(); requestDraw(); }).observe(stage);
    // A phone can take the 3D picture away when it runs short of memory. It normally gives it straight back
    // (the engine then redraws). If it has not come back after a few seconds of the page being looked at,
    // the flat map takes over, so nobody is left looking at an empty box.
    canvas.addEventListener("webglcontextlost", () => { lost = true; watchLost(); });
    canvas.addEventListener("webglcontextrestored", () => { lost = false; clearTimeout(lostTimer); });
    renderUi();
    draw();
  }
  let lost = false, lostTimer = 0;
  function watchLost() {
    clearTimeout(lostTimer);
    if (lost && gl && !document.hidden && !tabView.hidden) lostTimer = setTimeout(toFlat, 5000);
  }
  function toFlat() {
    if (!gl || !lost) return;
    stopAnim(); busy = false; goal = null; wantBack = false; drag = null;
    try { gl.destroy(); } catch { /* it is already gone */ }
    gl = null;
    pinsBox.hidden = false; pinsBox.classList.remove("is-away"); tag.hidden = true;
    buildFlat(); renderUi();
  }

  buildPins();
  renderUi();
  backBtn.addEventListener("click", closeCity);
  turnL.addEventListener("click", () => turn(45));
  turnR.addEventListener("click", () => turn(-45));
  // Escape goes back to Michigan while the map has the keyboard's attention: focus is on one of its buttons,
  // or on nothing at all (which is what a click on the picture leaves behind).
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || mode !== "city" || tabView.hidden) return;
    const at = document.activeElement;
    if (at && at !== document.body && !root.contains(at)) return;
    e.preventDefault(); closeCity();
  });
  document.addEventListener("qsew:section", () => { start(); refit(); watchLost(); requestDraw(); });
  document.addEventListener("visibilitychange", () => { watchLost(); requestDraw(); });
  start();
})();
