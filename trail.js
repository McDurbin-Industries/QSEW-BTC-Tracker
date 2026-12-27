// The rhino road. The site is one long scroll: each page is a solid sheet, and in the gaps between pages a rhino walks toward you
// while the road falls away behind him. He walks as you scroll and stands when you stop.
//
// Two jobs live here:
//   1. Pages. Only the page on screen is switched on (dashboard.js shows it and hides the rest, exactly as the old tabs did), so charts,
//      games and the 3D map do no work while they are off screen. A resting page keeps its height, so the scroll does not jump.
//   2. The stage, fixed behind the pages: a strip of road pictures stepped by the scroll, and the Roots Rhinos picture in front.
//      The picture is not cut up. It is laid on a fine net of points and the net is moved a little (shoulders, sway, head), like bending a rubber sheet.
// Nothing here loads until a gap is near, and people who ask their device for less motion get a still picture and no fading.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const pages = Array.from(document.querySelectorAll(".page")), gaps = Array.from(document.querySelectorAll(".trail-gap"));
  const stage = $("trailStage"), roadCv = $("trailRoad"), rhinoCv = $("trailRhino");
  if (!pages.length || !stage || !roadCv || !rhinoCv) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const viewOf = p => p.querySelector("[id$='View']");
  const smooth = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

  // ---------- 1. Pages ----------
  let current = pages.find(p => { const v = viewOf(p); return v && !v.hidden; }) || null, lastSwitch = 0;

  function show(p) {
    if (current) current.style.minHeight = current.offsetHeight + "px";           // the page being left keeps its place in the scroll
    const top0 = p ? p.getBoundingClientRect().top : 0, h0 = p ? p.offsetHeight : 0;
    current = p;
    document.dispatchEvent(new CustomEvent("qsew:page", { detail: { section: p ? p.dataset.page : "none" } }));
    if (p) {
      p.style.minHeight = "";
      const grew = p.offsetHeight - h0;                                            // its real height may differ from the place kept for it
      if (grew && top0 < 0) window.scrollBy(0, grew);                              // if that happened above what you are looking at, keep your view where it was
    }
  }
  function choose(now) {
    const vh = window.innerHeight;
    if (current) { const r = current.getBoundingClientRect(); if (r.bottom > 0 && r.top < vh) return; }      // still on screen: leave it be
    let best = null, bestD = Infinity;
    for (const p of pages) {                                                        // otherwise the nearest page that is about to come on screen
      const r = p.getBoundingClientRect(), d = r.top >= vh ? r.top - vh : r.bottom <= 0 ? -r.bottom : 0;
      if (d < 0.3 * vh && d < bestD) { best = p; bestD = d; }
    }
    if (best === current) return;
    if (now - lastSwitch < 120) { ask(); return; }                                  // a fast fling past several pages should not switch each one on
    lastSwitch = now; show(best);
  }
  // A page is solid until you walk past it. Then it fades, as its empty last stretch (see styles.css) passes up the screen.
  // The next page arrives solid. Words are never shown faint.
  function fade() {
    const vh = window.innerHeight, span = 0.34 * vh;
    for (const p of pages) {
      let o = 1;
      if (!calm.matches && p !== pages[pages.length - 1]) { const r = p.getBoundingClientRect(); if (r.bottom > 0 && r.bottom < span) o = smooth(r.bottom / span); }
      if (p._o !== o) { p._o = o; p.style.opacity = o === 1 ? "" : o.toFixed(3); }
    }
  }
  const covered = () => { const vh = window.innerHeight; return pages.some(p => { const r = p.getBoundingClientRect(); return r.top <= 0 && r.bottom >= vh && (p._o === undefined || p._o === 1); }); };
  // dashboard.js opened a page from a link: bring it into view.
  function jump() {
    const p = pages.find(q => { const v = viewOf(q); return v && !v.hidden; });
    if (!p) return;
    if (current && current !== p) current.style.minHeight = current.offsetHeight + "px";
    current = p; p.style.minHeight = "";
    if (p === pages[0]) window.scrollTo(0, 0); else p.scrollIntoView();
    ask();
  }
  document.addEventListener("qsew:jump", jump);

  // ---------- 2. The stage ----------
  const FRAMES = 32;            // road pictures in one fence bay (2.6 m of road)
  const STEP = 300, BAY = 600;  // scroll, in pixels, for one walk cycle (two steps), and for one fence bay
  const ART = 2000, N = 24;     // the picture's own size in its drawing units; the net has N x N squares
  // How much each point of the net belongs to the head, the near shoulder and the far shoulder (0 to 1), row by row from the top-left.
  // Worked out once from soft-edged outlines of those parts of the picture.
  const W_HEAD = [0,0,0,0,0,0,0,0.01,0.02,0.03,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.04,0.06,0.05,0.03,0.01,0,0,0.01,0.01,0.01,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0.01,0.04,0.1,0.14,0.12,0.07,0.03,0.01,0.01,0.03,0.05,0.05,0.04,0.02,0,0,0,0,0,0,0,0,0,0,0,0.02,0.08,0.18,0.26,0.24,0.16,0.08,0.05,0.05,0.09,0.13,0.14,0.1,0.05,0.01,0,0,0,0,0,0,0,0,0,0.01,0.04,0.13,0.29,0.41,0.41,0.3,0.19,0.15,0.17,0.23,0.3,0.29,0.2,0.09,0.03,0,0,0,0,0,0,0,0,0,0.01,0.06,0.18,0.39,0.57,0.59,0.5,0.41,0.37,0.39,0.46,0.51,0.47,0.31,0.14,0.04,0.01,0,0,0,0,0,0,0,0,0.02,0.08,0.23,0.47,0.69,0.76,0.73,0.66,0.64,0.66,0.7,0.72,0.62,0.41,0.19,0.06,0.01,0,0,0,0,0,0,0,0,0.02,0.09,0.26,0.52,0.76,0.87,0.89,0.87,0.86,0.86,0.88,0.86,0.74,0.51,0.27,0.1,0.03,0.01,0,0,0,0,0,0,0,0.02,0.09,0.27,0.53,0.78,0.92,0.96,0.96,0.96,0.96,0.96,0.93,0.83,0.62,0.38,0.18,0.06,0.02,0,0,0,0,0,0,0,0.02,0.08,0.25,0.51,0.77,0.92,0.98,0.99,0.99,0.99,0.99,0.97,0.9,0.75,0.53,0.3,0.13,0.05,0.01,0,0,0,0,0,0,0.01,0.07,0.21,0.46,0.73,0.9,0.98,1,1,1,1,0.99,0.95,0.85,0.68,0.45,0.24,0.1,0.03,0.01,0,0,0,0,0,0.01,0.05,0.17,0.41,0.68,0.87,0.97,0.99,1,1,1,1,0.98,0.93,0.81,0.61,0.36,0.17,0.06,0.03,0,0,0,0,0,0.01,0.04,0.13,0.34,0.61,0.82,0.95,0.99,1,1,1,1,0.99,0.97,0.89,0.72,0.47,0.23,0.08,0.04,0,0,0,0,0,0,0.02,0.09,0.26,0.52,0.75,0.9,0.97,0.99,1,1,1,1,0.98,0.92,0.77,0.52,0.27,0.09,0.04,0,0,0,0,0,0,0.01,0.06,0.19,0.41,0.64,0.82,0.91,0.95,0.97,0.98,0.99,0.99,0.98,0.93,0.77,0.52,0.26,0.09,0.04,0,0,0,0,0,0,0.01,0.04,0.12,0.28,0.48,0.66,0.78,0.85,0.9,0.93,0.96,0.97,0.96,0.9,0.74,0.48,0.24,0.08,0.04,0,0,0,0,0,0,0,0.02,0.06,0.15,0.28,0.43,0.55,0.64,0.72,0.79,0.85,0.89,0.89,0.82,0.66,0.42,0.2,0.06,0.03,0,0,0,0,0,0,0,0.01,0.02,0.06,0.12,0.21,0.29,0.38,0.46,0.55,0.63,0.69,0.71,0.65,0.51,0.31,0.14,0.04,0.02,0,0,0,0,0,0,0,0,0.01,0.02,0.04,0.07,0.11,0.16,0.22,0.29,0.37,0.42,0.44,0.4,0.31,0.18,0.08,0.02,0.01,0,0,0,0,0,0,0,0,0,0,0.01,0.02,0.03,0.05,0.07,0.11,0.15,0.19,0.2,0.18,0.13,0.08,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.01,0.02,0.03,0.04,0.05,0.06,0.05,0.04,0.02,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.01,0.01,0.01,0.01,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0], W_NEAR = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.02,0.02,0.02,0.02,0.01,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.07,0.07,0.08,0.08,0.08,0.06,0.04,0.02,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.2,0.21,0.22,0.23,0.21,0.18,0.12,0.07,0.04,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.42,0.43,0.44,0.45,0.43,0.36,0.27,0.18,0.1,0.04,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.67,0.68,0.7,0.7,0.67,0.6,0.49,0.34,0.2,0.09,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0.87,0.87,0.88,0.88,0.86,0.8,0.69,0.52,0.32,0.16,0.06,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0.96,0.96,0.97,0.96,0.95,0.91,0.82,0.66,0.43,0.22,0.08,0.02,0,0,0,0,0,0,0,0,0,0,0,0,0,0.99,0.99,0.99,0.99,0.99,0.96,0.89,0.73,0.5,0.26,0.11,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,0.99,0.98,0.91,0.76,0.52,0.28,0.11,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,0.99,0.97,0.9,0.74,0.5,0.26,0.11,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,0.99,0.97,0.88,0.7,0.46,0.23,0.09,0.02,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,0.99,0.96,0.86,0.66,0.41,0.19,0.07,0.02,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,0.99,0.95,0.85,0.65,0.39,0.18,0.06,0.02,0,0,0,0,0,0,0,0,0,0,0,0,0], W_FAR = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.01,0.01,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.03,0.04,0.03,0.02,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.06,0.11,0.14,0.12,0.07,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.01,0.04,0.12,0.24,0.32,0.29,0.18,0.09,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.01,0.06,0.2,0.39,0.54,0.52,0.38,0.22,0.1,0.04,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.08,0.25,0.5,0.7,0.73,0.61,0.42,0.23,0.09,0.03,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.09,0.27,0.53,0.77,0.86,0.79,0.61,0.38,0.18,0.06,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.08,0.27,0.54,0.8,0.92,0.89,0.75,0.51,0.25,0.09,0.02,0.01,0,0,0,0,0,0,0,0,0,0,0,0,0.02,0.08,0.27,0.54,0.8,0.93,0.93,0.8,0.56,0.28,0.1,0.02,0.01];
  const NECK = [760, 1400], PIVOT = [1122, 2172];
  const road = new Array(FRAMES).fill(null);
  let rhinoImg = null, loading = false, gl = null, flat = false, posBuf = null, pos = null, W = 0, H = 0, lastRoad = -1, dirty = true, running = false;
  const ctx = roadCv.getContext("2d");

  function load() {
    if (loading) return; loading = true;
    const im = new Image(); im.decoding = "async"; im.onload = () => { rhinoImg = im; setupGL(); dirty = true; ask(); }; im.src = "./img/trail/rhino.webp";
    for (let i = 0; i < FRAMES; i++) {
      const f = new Image(); f.decoding = "async"; f.onload = () => { road[i] = f; dirty = true; ask(); };
      f.src = "./img/trail/road-" + String(i).padStart(2, "0") + ".webp";
    }
  }
  function loadSoon() {
    if (loading) return;
    const vh = window.innerHeight;
    if (gaps.some(g => { const r = g.getBoundingClientRect(); return r.top < 3 * vh && r.bottom > -2 * vh; })) load();
  }
  function size() {
    const w = Math.round(Math.min(stage.clientWidth, stage.clientHeight * 0.62)), h = stage.clientHeight;   // on a wide screen the scene is a centred window
    if (w === W && h === H) return;
    W = w; H = h; const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [roadCv, rhinoCv]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + "px"; c.style.height = H + "px"; }
    if (gl) gl.viewport(0, 0, rhinoCv.width, rhinoCv.height);
    dirty = true;
  }
  function setupGL() {
    try { gl = rhinoCv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true }); } catch (e) { gl = null; }
    if (!gl) { flat = true; return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 p;attribute vec2 t;varying vec2 v;void main(){v=t;gl_Position=vec4(p,0.,1.);}"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, "precision mediump float;varying vec2 v;uniform sampler2D s;void main(){gl_FragColor=texture2D(s,v);}"));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; flat = true; return; }
    gl.useProgram(prog);
    const n1 = N + 1, uv = new Float32Array(n1 * n1 * 2), idx = new Uint16Array(N * N * 6); pos = new Float32Array(n1 * n1 * 2);
    for (let j = 0, k = 0; j < n1; j++) for (let i = 0; i < n1; i++) { uv[k++] = i / N; uv[k++] = j / N; }
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * n1 + i, b = a + 1, c = a + n1, d = c + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; }
    const ub = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const tl = gl.getAttribLocation(prog, "t"); gl.enableVertexAttribArray(tl); gl.vertexAttribPointer(tl, 2, gl.FLOAT, false, 0, 0);
    posBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    const pl = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(pl); gl.vertexAttribPointer(pl, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rhinoImg); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0); gl.viewport(0, 0, rhinoCv.width, rhinoCv.height);
  }
  rhinoCv.addEventListener("webglcontextlost", e => { e.preventDefault(); gl = null; flat = true; dirty = true; ask(); });   // the phone took the 3D drawing surface back: carry on with the plain picture

  // Where the picture sits on the stage: a little wider than the stage, with its cut left and bottom edges just off screen.
  const place = () => { const s = 1.06 * W / ART; return { s, x: -0.04 * W, y: H + 0.055 * W - ART * s }; };

  function drawRoad(i) {
    const im = road[i] || road.find(Boolean);
    if (!im) return;
    const cw = roadCv.width, ch = roadCv.height, s = Math.max(cw / im.naturalWidth, ch / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
    ctx.drawImage(im, (cw - w) / 2, ch - h, w, h);                                  // fill the stage, centred, with the ground kept at the bottom
  }
  function drawRhino(t, breath) {
    if (!rhinoImg) return;
    const P = place(), p = 2 * Math.PI * t, b = Math.sin(breath * 1.8);
    const bob = 25 * Math.cos(2 * p) + 5 * b, sway = 19 * Math.sin(p), roll = 0.0175 * Math.sin(p);     // the whole body: down and up twice a cycle, side to side once
    if (flat || !gl) {                                                              // no 3D drawing: the whole picture rides up and down, unbent
      const k = roadCv.width / W; ctx.drawImage(rhinoImg, (P.x + sway * P.s) * k, (P.y + bob * P.s) * k, ART * P.s * k, ART * P.s * k); return;
    }
    const c = Math.cos(roll), s = Math.sin(roll);
    const nx = 8 * Math.cos(p), ny = -36 * Math.sin(p) - 5 * b, fx = -5.5 * Math.cos(p), fy = 25 * Math.sin(p) - 3 * b;   // near shoulder rises as the far one drops
    const tilt = 0.0227 * Math.sin(p - 0.4), ct = Math.cos(tilt), st = Math.sin(tilt), hx0 = 8 * Math.sin(p - 0.5), hy0 = -14 * Math.cos(2 * p - 0.6);   // the head rides a little behind
    const n1 = N + 1;
    for (let j = 0, k = 0, q = 0; j < n1; j++) for (let i = 0; i < n1; i++, q++) {
      const X = i / N * ART, Y = j / N * ART, wh = W_HEAD[q], wn = W_NEAR[q], wf = W_FAR[q];
      const hx = (X - NECK[0]) * ct - (Y - NECK[1]) * st + NECK[0] - X + hx0, hy = (X - NECK[0]) * st + (Y - NECK[1]) * ct + NECK[1] - Y + hy0;
      const x = X + wn * nx + wf * fx + wh * hx - PIVOT[0], y = Y + wn * ny + wf * fy + wh * hy - PIVOT[1];
      const x2 = PIVOT[0] + x * c - y * s + sway, y2 = PIVOT[1] + x * s + y * c + bob;
      pos[k++] = (P.x + x2 * P.s) / W * 2 - 1; pos[k++] = 1 - (P.y + y2 * P.s) / H * 2;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
    gl.clear(gl.COLOR_BUFFER_BIT); gl.drawElements(gl.TRIANGLES, N * N * 6, gl.UNSIGNED_SHORT, 0);
  }
  function draw(now) {
    if (!loading || document.hidden || covered()) { running = false; return; }      // nothing to see: do no work
    size();
    const y = window.scrollY || 0, still = calm.matches;
    const fi = still ? 0 : ((Math.floor(y / BAY * FRAMES) % FRAMES) + FRAMES) % FRAMES;
    if (fi !== lastRoad || dirty || flat) { drawRoad(fi); lastRoad = fi; }
    drawRhino(still ? 0 : y / STEP, still ? 0 : now / 1000);
    dirty = false;
    running = !still;                                                               // keep going while he is in view, so he breathes when you stop
    if (running) ask();
  }

  // ---------- one loop for both jobs ----------
  let asked = false;
  function ask() { if (!asked) { asked = true; requestAnimationFrame(tick); } }
  function tick(now) { asked = false; choose(now); fade(); loadSoon(); draw(now); }
  window.addEventListener("scroll", ask, { passive: true });
  window.addEventListener("resize", () => { dirty = true; ask(); });
  document.addEventListener("visibilitychange", ask);
  if (calm.addEventListener) calm.addEventListener("change", () => { dirty = true; ask(); });
  if (current && current !== pages[0]) current.scrollIntoView();                    // a link straight to a later page
  ask();
})();
