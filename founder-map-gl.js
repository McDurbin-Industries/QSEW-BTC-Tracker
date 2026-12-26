/*
 * Founder map: 3D drawing engine (Part B of the founder-map contract).
 *
 * What it does
 *   Draws one of two small worlds into a <canvas> with raw WebGL, no libraries:
 *     "state" layer: the flat outline of Michigan seen from above;
 *     "scene" layer: a small 3D model of one city, with the founder's
 *                    buildings shown with their lights on.
 *   The page chooses the camera for every frame and calls draw(). Nothing in
 *   here moves by itself: no timers, no animation loop.
 *
 * World directions: X = east, Y = up, Z = south. The ground is y = 0.
 *
 * Order of this file
 *   1. Colours and small helpers
 *   2. Camera maths
 *   3. Geometry: turning the scene description into triangles
 *   4. Shaders (the small programs that run on the graphics chip)
 *   5. create(): the public API
 *
 * Speed: all triangles are built once, when setLand() / setScene() is called,
 * into three big buffers. A frame is then two draw calls for either layer.
 */
(function () {
  "use strict";

  /* ---------- 1. Colours and small helpers ---------- */

  const DEG = Math.PI / 180;

  // Dark-theme colours, used for any colour the page does not pass in.
  const DEFAULT_COLORS = {
    bg: [0.027, 0.035, 0.055], land: [0.11, 0.135, 0.18], landEdge: [0.4, 0.47, 0.6],
    slabSide: [0.095, 0.117, 0.16], road: [0.2, 0.225, 0.275], water: [0.07, 0.19, 0.31],
    grass: [0.09, 0.2, 0.15], lot: [0.145, 0.165, 0.205], field: [0.12, 0.23, 0.14],
    path: [0.3, 0.3, 0.27], context: [0.17, 0.195, 0.25], contextRoof: [0.22, 0.25, 0.31],
    wall: [0.27, 0.31, 0.4], roof: [0.36, 0.4, 0.5], window: [1, 0.8, 0.42],
    windowOff: [0.1, 0.115, 0.16], accent: [1, 0.72, 0.2]
  };

  // Every colour is snapped to one of the 256 steps a screen can show. A
  // colour then lands on exactly the same value whichever way it reaches the
  // screen (as the clear colour or through a shader). The fog rule, "at
  // fog = 1 every pixel is the land colour", depends on this.
  const snap = (c) => [0, 1, 2].map((i) => Math.round(Math.min(1, Math.max(0, +c[i] || 0)) * 255) / 255);

  const num = (v, fallback) => (typeof v === "number" && isFinite(v) ? v : fallback);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  /* ---------- 2. Camera maths ---------- */

  // Work out where the camera is and the one matrix that takes a world point
  // to the screen. See "The view" in the contract for the meaning of the fields.
  function makeCamera(view, cssW, cssH) {
    const t = view.target || [0, 0, 0];
    const dist = num(view.dist, 0) > 0 ? view.dist : 100;
    const pitch = num(view.pitch, 90) * DEG, yaw = num(view.yaw, 0) * DEG;
    const fov = Math.min(170, Math.max(1, num(view.fov, 35))) * DEG;
    const sp = Math.sin(pitch), cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);

    // Three arrows, each one unit long, that say how the camera is turned.
    // "up" comes straight from the angles instead of the usual "world up"
    // trick, which breaks when looking straight down. At the top view it is
    // exactly north, and it tilts smoothly as pitch drops: no flip, no spin.
    const back = [sy * cp, sp, cy * cp];       // from the target back to the camera
    const right = [cy, 0, -sy];
    const up = [-sy * sp, cp, -cy * sp];
    const eye = [t[0] + dist * back[0], t[1] + dist * back[1], t[2] + dist * back[2]];

    // Near and far limits follow the distance, so tiny and huge scenes both
    // keep good depth precision.
    const near = dist / 50, far = dist * 40;
    const ty = Math.tan(fov / 2), tx = ty * cssW / cssH;   // half the view's height and width, one unit away
    const A = (far + near) / (near - far), B = 2 * far * near / (near - far);
    const er = dot(right, eye), eu = dot(up, eye), eb = dot(back, eye);
    // The camera turn and the perspective, multiplied out into one matrix
    // (written column by column, the order WebGL wants).
    const m = new Float32Array([
      right[0] / tx, up[0] / ty, A * back[0], -back[0],
      right[1] / tx, up[1] / ty, A * back[1], -back[1],
      right[2] / tx, up[2] / ty, A * back[2], -back[2],
      -er / tx, -eu / ty, B - A * eb, eb
    ]);
    return { m, eye, right, up, back, tx, ty, near, cssW, cssH, scene: view.layer === "scene" };
  }

  // Distance along a ray (start o, direction d) to a box, or -1 for a miss.
  // The box may be turned about the up axis, so first turn the ray the
  // opposite way and then test against a plain, unturned box.
  function rayBox(o, d, box) {
    const ox = o[0] - box.x, oz = o[2] - box.z;
    const from = [ox * box.c - oz * box.s, o[1], ox * box.s + oz * box.c];
    const dir = [d[0] * box.c - d[2] * box.s, d[1], d[0] * box.s + d[2] * box.c];
    const lo = [-box.hw, box.y0, -box.hd], hi = [box.hw, box.y1, box.hd];
    let enter = 0, exit = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dir[i]) < 1e-9) {
        if (from[i] < lo[i] || from[i] > hi[i]) return -1;   // travelling alongside the box, outside it
      } else {
        const a = (lo[i] - from[i]) / dir[i], b = (hi[i] - from[i]) / dir[i];
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
    }
    return enter <= exit ? enter : -1;
  }

  /* ---------- 3. Geometry ---------- */

  // Flat shapes are lists of [x, z] points. "Turn" is twice the signed area of
  // triangle a-b-c: its sign says which way the corner at b bends.
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  // A copy of a polygon whose points always run the same way round (positive
  // area), so the wall and roof code can rely on it.
  function sameWay(poly) {
    const p = (poly || []).map((q) => [+q[0], +q[1]]);
    let area = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    return area < 0 ? p.reverse() : p;
  }

  // Cut a polygon (may be concave, no holes, points from sameWay) into
  // triangles by "ear clipping": find a corner that sticks out and has no
  // other point inside it, slice it off, repeat. Returns point numbers in threes.
  function triangulate(p) {
    const left = p.map((_, i) => i), out = [];
    while (left.length > 3) {
      const n = left.length;
      let ear = -1, straight = -1;
      for (let i = 0; i < n && ear < 0; i++) {
        const a = p[left[(i + n - 1) % n]], b = p[left[i]], c = p[left[(i + 1) % n]];
        const bend = turn(a, b, c);
        if (bend < 1e-9) {                 // bends inwards, or is dead straight
          if (bend > -1e-9) straight = i;
          continue;
        }
        ear = i;
        for (let k = 0; k < n && ear >= 0; k++) {
          const q = p[left[k]];
          if (q !== a && q !== b && q !== c &&
              turn(a, b, q) >= 0 && turn(b, c, q) >= 0 && turn(c, a, q) >= 0) ear = -1;
        }
      }
      // No ear means a needless straight point or a broken outline. Slice one
      // off anyway (it adds nothing visible) so the loop always ends.
      if (ear < 0) ear = Math.max(straight, 0);
      out.push(left[(ear + n - 1) % n], left[ear], left[(ear + 1) % n]);
      left.splice(ear, 1);
    }
    if (left.length === 3) out.push(left[0], left[1], left[2]);
    return out;
  }

  // Footprint of a box or pyramid: a w x d rectangle turned by `rot` degrees
  // about the up axis (positive = anticlockwise seen from above).
  function rectangle(p) {
    const c = Math.cos(num(p.rot, 0) * DEG), s = Math.sin(num(p.rot, 0) * DEG), hw = p.w / 2, hd = p.d / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map((q) => [p.x + q[0] * c + q[1] * s, p.z - q[0] * s + q[1] * c]);
  }

  // Footprint of a cylinder: a ring of points.
  function circle(p) {
    const n = Math.max(3, Math.round(num(p.sides, 24))), pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI;
      pts.push([p.x + p.r * Math.cos(a), p.z + p.r * Math.sin(a)]);
    }
    return pts;
  }

  // Numbers stored for every corner of every triangle in the scene:
  //   position (3), the way the surface faces (3), colour (3),
  //   window data (4): columns along the wall, height in the part 0..1,
  //                    wall number, kind of surface (the KIND_ list below),
  //   building data (2): founder building number or -1, number of floors.
  const SCENE_LAYOUT = [3, 3, 3, 4, 2], SCENE_FLOATS = 15;
  const KIND_FLAT = 0, KIND_PLAIN = 1, KIND_WINDOWS = 2, KIND_BANDS = 3;

  // Turn a scene description into one long list of triangle corners, plus the
  // simple boxes used for picking. The ground comes first, then the solids.
  function buildScene(scene, colors) {
    const out = [], boxes = [], ids = new Map();
    const win = num(scene.win, 0) > 0 ? scene.win : 4;
    const pen = { color: colors.land, kind: KIND_FLAT, wall: 0, building: -1, floors: 0 };   // what the next corners look like
    let wallCount = 0;

    const corner = (x, y, z, n, u, v) => out.push(x, y, z, n[0], n[1], n[2],
      pen.color[0], pen.color[1], pen.color[2], u, v, pen.wall, pen.kind, pen.building, pen.floors);

    // One level triangle at height y, facing up or down. Seen from above, a
    // face shows its front when its corners run anticlockwise; with z pointing
    // south that means negative "turn", so swap two corners where needed.
    function level(a, b, c, y, faceUp) {
      const bend = turn(a, b, c);
      if (bend === 0) return;
      if ((bend > 0) === faceUp) { const s = b; b = c; c = s; }
      const n = [0, faceUp ? 1 : -1, 0];
      corner(a[0], y, a[1], n, 0, 1); corner(b[0], y, b[1], n, 0, 1); corner(c[0], y, c[1], n, 0, 1);
    }

    // A level polygon: a ground shape, a roof, or the underside of a raised part.
    function levelPoly(pts, y, faceUp) {
      const t = triangulate(pts);
      for (let i = 0; i < t.length; i += 3) level(pts[t[i]], pts[t[i + 1]], pts[t[i + 2]], y, faceUp);
    }

    // A ground strip of the given width along a line. Gentle bends get a
    // pointed (mitred) corner shared by both pieces; sharp bends get squared
    // pieces plus a small wedge (a bevel), so the corner never spikes out.
    function strip(line, width) {
      const hw = width / 2, sides = [];
      const p = (line || []).filter((q, i) => !i || q[0] !== line[i - 1][0] || q[1] !== line[i - 1][1]);
      for (let i = 0; i + 1 < p.length; i++) {
        const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1], len = Math.hypot(dx, dz);
        sides.push([-dz / len, dx / len]);            // one unit sideways from this piece
      }
      const gentle = (a, b) => (b ? 1 + a[0] * b[0] + a[1] * b[1] : 0);   // above 0.5 = a mitre is fine
      const offset = (i, other) => {                  // sideways step at one end of piece i
        const a = sides[i], b = sides[other], k = gentle(a, b);
        return k > 0.5 ? [(a[0] + b[0]) * hw / k, (a[1] + b[1]) * hw / k] : [a[0] * hw, a[1] * hw];
      };
      const shift = (q, o, sign) => [q[0] + o[0] * sign, q[1] + o[1] * sign];
      for (let i = 0; i < sides.length; i++) {
        const a = p[i], b = p[i + 1], s = offset(i, i - 1), e = offset(i, i + 1);
        level(shift(a, s, 1), shift(a, s, -1), shift(b, e, -1), 0, true);
        level(shift(a, s, 1), shift(b, e, -1), shift(b, e, 1), 0, true);
        const next = sides[i + 1];
        if (next && gentle(sides[i], next) <= 0.5) {
          level(b, shift(b, sides[i], hw), shift(b, next, hw), 0, true);
          level(b, shift(b, sides[i], -hw), shift(b, next, -hw), 0, true);
        }
      }
    }

    // Upright walls round a footprint, from y0 to y1. Each wall holds a whole
    // number of window columns, about `win` wide, so no window is cut by a
    // corner. A cylinder (`centre` given) is shaded as one smooth round wall
    // with its columns running all the way round.
    function walls(pts, y0, y1, centre) {
      const n = pts.length;
      let around = 0;
      if (centre) {
        around = Math.max(1, Math.round(n * Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) / win));
        pen.wall = wallCount++ % 997;
      }
      const outward = (q) => {
        const len = Math.hypot(q[0] - centre[0], q[1] - centre[1]) || 1;
        return [(q[0] - centre[0]) / len, 0, (q[1] - centre[1]) / len];
      };
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 1e-6) continue;
        let na = [dz / len, 0, -dx / len], nb = na, ua = 0, ub = Math.round(len / win);
        if (centre) { na = outward(a); nb = outward(b); ua = i * around / n; ub = (i + 1) * around / n; }
        else pen.wall = wallCount++ % 997;
        pen.kind = pen.floors > 0 && ub > 0 ? KIND_WINDOWS : KIND_PLAIN;
        // two triangles, anticlockwise when seen from outside
        corner(b[0], y0, b[1], nb, ub, 0); corner(a[0], y0, a[1], na, ua, 0); corner(a[0], y1, a[1], na, ua, 1);
        corner(b[0], y0, b[1], nb, ub, 0); corner(a[0], y1, a[1], na, ua, 1); corner(b[0], y1, b[1], nb, ub, 1);
      }
    }

    // One part of a building or block: walls, a roof, and an underside if it
    // starts above the ground (it could be seen from below). It also leaves a
    // simple box behind for pick().
    function part(p, wallColor, roofColor, id) {
      if (!p) return;
      const y0 = num(p.y0, 0), y1 = y0 + num(p.h, 0);
      let pts, box = { id, x: p.x, z: p.z, hw: p.w / 2, hd: p.d / 2, y0, y1, c: 1, s: 0 };
      if (p.shape === "prism") {
        pts = sameWay(p.poly);
        const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
        box = { id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, y0, y1, c: 1, s: 0 };
      } else if (p.shape === "cyl") {
        pts = circle(p);
        box.hw = box.hd = p.r;
      } else {
        pts = rectangle(p);
        box.c = Math.cos(num(p.rot, 0) * DEG);
        box.s = Math.sin(num(p.rot, 0) * DEG);
      }
      if (pts.length < 3 || !(y1 > y0)) return;
      const founder = pen.building >= 0;
      if (founder) boxes.push(box);
      pen.color = wallColor;
      pen.floors = founder ? Math.max(0, Math.round(num(p.floors, 0))) : 0;   // only founder buildings get windows
      if (p.shape === "pyramid") {
        // four sloped faces up to a point; the floors become glowing bands
        pen.kind = pen.floors > 0 ? KIND_BANDS : KIND_PLAIN;
        for (let i = 0; i < 4; i++) {
          const a = pts[i], b = pts[(i + 1) % 4], h = y1 - y0;
          const e1 = [a[0] - b[0], 0, a[1] - b[1]], e2 = [p.x - b[0], h, p.z - b[1]];
          const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const len = Math.hypot(n[0], n[1], n[2]) || 1;
          n[0] /= len; n[1] /= len; n[2] /= len;
          corner(b[0], y0, b[1], n, 0, 0); corner(a[0], y0, a[1], n, 0, 0); corner(p.x, y1, p.z, n, 0, 1);
        }
      } else {
        walls(pts, y0, y1, p.shape === "cyl" ? [p.x, p.z] : null);
        pen.kind = KIND_PLAIN;
        pen.color = roofColor;
        levelPoly(pts, y1, true);
      }
      pen.kind = KIND_PLAIN;
      pen.color = wallColor;
      if (y0 > 0) levelPoly(pts, y0, false);
    }

    // --- the ground: slab top first, then the flat shapes in list order ---
    const slab = scene.slab || { w: 0, d: 0, h: 0 };
    const slabPts = rectangle({ x: 0, z: 0, w: +slab.w || 0, d: +slab.d || 0 });
    levelPoly(slabPts, 0, true);
    for (const g of scene.ground || []) {
      if (!g || !colors[g.kind]) continue;
      pen.color = colors[g.kind];
      if (g.line) strip(g.line, +g.width || 1);
      else levelPoly(sameWay(g.poly), 0, true);
    }
    const groundCount = out.length / SCENE_FLOATS;

    // --- the solids: slab sides, context blocks, founder buildings ---
    if (slab.h > 0) {
      pen.color = colors.slabSide;
      walls(slabPts, -slab.h, 0, null);
    }
    for (const b of scene.blocks || []) part(b, colors.context, colors.contextRoof);
    (scene.buildings || []).forEach((b, i) => {
      pen.building = i;
      ids.set(b.id, i);
      for (const p of b.parts || []) part(p, colors.wall, colors.roof, b.id);
    });
    return { data: new Float32Array(out), groundCount, count: out.length / SCENE_FLOATS, boxes, ids, win };
  }

  // The state map: the land triangles as plain (x, z) corners, and every
  // outline piece as two thin triangles. Each outline corner carries both ends
  // of its piece and the next outline point beyond its own end, so the shader
  // can give the line a fixed width on screen and join the pieces neatly.
  function buildLand(land) {
    const v = land.verts || [], t = land.tris || [], mesh = new Float32Array(t.length * 2), lines = [];
    for (let i = 0; i < t.length; i++) {
      mesh[2 * i] = v[2 * t[i]];
      mesh[2 * i + 1] = v[2 * t[i] + 1];
    }
    for (const ring of land.rings || []) {
      const n = ring.length >> 1, at = (i) => [ring[2 * ((i + n) % n)], ring[2 * ((i + n) % n) + 1]];
      for (let i = 0; i < n && n > 1; i++) {
        const a = at(i), b = at(i + 1), before = at(i - 1), after = at(i + 2);
        // (this end, other end, neighbour, sideways push, which edge of the line)
        const start = (push, edge) => lines.push(a[0], a[1], b[0], b[1], before[0], before[1], push, edge);
        const end = (push, edge) => lines.push(b[0], b[1], a[0], a[1], after[0], after[1], push, edge);
        start(1, 1); start(-1, -1); end(1, -1);
        end(1, -1); end(-1, 1); start(1, 1);
      }
    }
    return { mesh, lines: new Float32Array(lines) };
  }

  /* ---------- 4. Shaders ---------- */

  // The shaders are written once, in the older WebGL 1 dialect. For WebGL 2 a
  // few lines in front translate the old words to the new ones.
  function shaderText(gl2, derivatives, fragment, body) {
    let head = gl2 ? "#version 300 es\n" : "";
    if (fragment && !gl2 && derivatives) head += "#extension GL_OES_standard_derivatives : enable\n";
    if (derivatives) head += "#define DERIV\n";
    if (!fragment) return head + (gl2 ? "#define attribute in\n#define varying out\n" : "") + body;
    return head + "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n" +
      (gl2 ? "#define varying in\nout vec4 outColor;\n" : "#define outColor gl_FragColor\n") +
      // The fog rule from the contract, used as the last step of every pixel.
      "uniform vec3 uLand;uniform float uFog;\nvec3 fog(vec3 c){return mix(c,uLand,uFog);}\n" + body;
  }

  // State layer, land: one flat colour.
  const FLAT_VS = `
attribute vec2 aPos;
uniform mat4 uMat;
void main() { gl_Position = uMat * vec4(aPos.x, 0.0, aPos.y, 1.0); }`;
  const FLAT_FS = `
uniform vec3 uColor;
void main() { outColor = vec4(fog(uColor), 1.0); }`;

  // State layer, outlines. Each corner works out where its piece of line sits
  // on the screen and steps sideways by half the line width in real pixels,
  // so the line is equally thin at any zoom.
  const LINE_VS = `
attribute vec4 aSeg;     // this end (x, z), other end (x, z)
attribute vec4 aJoin;    // neighbouring outline point (x, z); sideways push +1/-1; edge of the line +1/-1
uniform mat4 uMat;
uniform vec2 uView;      // drawing size in real pixels
uniform float uHalf;     // half the line width in real pixels, soft edge included
uniform float uNear;
varying float vAcross;
vec4 place(vec2 p) { return uMat * vec4(p.x, 0.0, p.y, 1.0); }
vec2 heading(vec4 from, vec4 to) {              // direction on screen, one pixel long
  vec2 d = (to.xy / to.w - from.xy / from.w) * uView;
  float len = length(d);
  return len > 1e-5 ? d / len : vec2(0.0);
}
void main() {
  vec4 a = place(aSeg.xy), b = place(aSeg.zw), c = place(aJoin.xy);
  vAcross = aJoin.w * uHalf;
  if (a.w < uNear && b.w < uNear) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }   // wholly behind the camera
  // one end behind the camera: slide it along the piece to just in front
  bool slid = a.w < uNear;
  if (slid) a = mix(b, a, (b.w - uNear) / (b.w - a.w));
  if (b.w < uNear) b = mix(a, b, (a.w - uNear) / (a.w - b.w));
  vec2 along = heading(a, b), across = vec2(-along.y, along.x);
  // Mitre: lean this end so it meets the neighbouring piece edge to edge,
  // with no gap and no overlap. At a very sharp corner (or with no usable
  // neighbour) fall back to a squared end that reaches a touch past the point.
  vec2 before = (slid || c.w < uNear) ? -along : heading(c, a);
  vec2 lean = across + vec2(-before.y, before.x);
  float k = dot(lean, across);
  vec2 push = k > 0.5 ? lean / k * aJoin.z : across * aJoin.z - along;
  gl_Position = vec4(a.xy + push * uHalf / uView * 2.0 * a.w, a.zw);
}`;
  const LINE_FS = `
varying float vAcross;
uniform vec3 uColor;
uniform float uWidth;    // half the true line width, real pixels
void main() {
  // fade out over the last pixel on each side: a smooth edge
  outColor = vec4(fog(uColor), clamp(uWidth + 0.5 - abs(vAcross), 0.0, 1.0));
}`;

  // Scene layer: one program draws the ground, the blocks and the buildings.
  // The lighting is worked out per corner: every face is flat, so that is enough.
  const SCENE_VS = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute vec4 aWin;     // columns along the wall, height 0..1, wall number, kind of surface
attribute vec2 aInfo;    // founder building number (-1 = none), number of floors
uniform mat4 uMat;
uniform float uSel;      // number of the selected building, or -1
uniform vec3 uAccent;
uniform float uPix;
varying vec3 vColor;
varying vec4 vWin;       // place in the window grid (column, row), wall number, kind of surface
varying float vGlow;     // how bright this building's windows are
#ifndef DERIV
varying float vCell;     // rough size of one screen pixel in window cells (only without derivatives)
#endif
const vec3 SUN = vec3(-0.252, 0.756, 0.605);   // towards the sun: high in the south-south-west
void main() {
  gl_Position = uMat * vec4(aPos, 1.0);
  float picked = (uSel > -0.5 && abs(aInfo.x - uSel) < 0.5) ? 1.0 : 0.0;
  vGlow = uSel < -0.5 ? 0.85 : mix(0.4, 1.0, picked);
  vec3 c = aColor;
  if (aWin.w > 0.5) {
    // Sun plus ambient light. The sun term wraps round to the shaded side, so
    // all four walls get a different brightness and the shape reads clearly.
    float light = 0.45 + 0.6 * (0.5 + 0.5 * dot(aNormal, SUN));
    light *= mix(0.8, 1.0, aWin.y);            // a little darker towards the foot of a wall
    // the selected building: a little lighter, with a hint of the accent colour
    c = c * light * (1.0 + 0.25 * picked) + uAccent * (0.04 * picked);
  }
  vColor = c;
  vWin = vec4(aWin.x, aWin.y * aInfo.y, aWin.z, aWin.w);
#ifndef DERIV
  vCell = gl_Position.w * uPix;
#endif
}`;
  const SCENE_FS = `
varying vec3 vColor;
varying vec4 vWin;
varying float vGlow;
#ifndef DERIV
varying float vCell;
#endif
uniform vec3 uWindow;
uniform vec3 uWindowOff;
// A fixed "random" number 0..1 for one window, from its column, row and wall.
// Arithmetic only (no sin), so it gives the same answer on every frame.
float hash(vec2 cell, float wall) {
  vec3 p = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973) + wall * 0.0617);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
void main() {
  vec3 c = vColor;
  if (vWin.w > 1.5) {
    bool bands = vWin.w > 2.5;                 // pyramid faces: rows only, no columns
    vec2 grid = vWin.xy;
    // px = how much of a window cell one screen pixel covers, across and up
#ifdef DERIV
    vec2 gx = dFdx(grid), gy = dFdy(grid);
    vec2 px = max(sqrt(gx * gx + gy * gy), vec2(1e-4));
#else
    vec2 px = max(vec2(vCell), vec2(1e-4));
#endif
    // The glass sits inside its cell, from lo to hi. Measuring how much of
    // this pixel is glass (not just in or out) gives clean, steady edges.
    vec2 lo = vec2(0.2, 0.3), hi = vec2(0.8, 0.76), f = fract(grid);
    vec2 cover = clamp((min(f + 0.5 * px, hi) - max(f - 0.5 * px, lo)) / px, 0.0, 1.0);
    float glass = bands ? cover.y : cover.x * cover.y;
    float share = bands ? hi.y - lo.y : (hi.x - lo.x) * (hi.y - lo.y);
    // About 1 window in 5 is dark. The wall number is rounded because it
    // arrives very slightly "off" at each pixel, and a hash would magnify that.
    float lit = bands ? 1.0 : step(0.2, hash(floor(grid), floor(vWin.z + 0.5)));
    vec3 sharp = mix(c, mix(uWindowOff, uWindow, lit * vGlow), glass);
    // Small on screen: melt into the average colour of wall and windows,
    // so a far-off building is a calm tone instead of sparkling noise.
    vec3 average = mix(c, mix(uWindowOff, uWindow, (bands ? 1.0 : 0.8) * vGlow), share);
    // (fully sharp while a cell is over 3 pixels, fully melted under 2)
    c = mix(sharp, average, smoothstep(0.3, 0.5, bands ? px.y : max(px.x, px.y)));
  }
  outColor = vec4(fog(c), 1.0);
}`;

  // Compile and link one program. Vertex inputs get the numbers 0, 1, 2... in
  // the order of `inputs`; uniforms are collected by name.
  function makeProgram(gl, gl2, derivatives, vs, fs, inputs) {
    const id = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, body]) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, shaderText(gl2, derivatives, type === gl.FRAGMENT_SHADER, body));
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(id, sh);
      gl.deleteShader(sh);
    });
    inputs.forEach((name, i) => gl.bindAttribLocation(id, i, name));
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id));
    const u = {};
    for (let i = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const name = gl.getActiveUniform(id, i).name;
      u[name] = gl.getUniformLocation(id, name);
    }
    return { id, u };
  }

  /* ---------- 5. The public API ---------- */

  function create(canvas, options) {
    try {
      return start(canvas, options || {});
    } catch (err) {
      if (window.console) console.warn("FounderMapGL could not start:", err);
      return null;
    }
  }

  function start(canvas, options) {
    const wanted = { alpha: false, antialias: true, depth: true, stencil: false, preserveDrawingBuffer: false, powerPreference: "default" };
    let gl = null, gl2 = false;
    for (const name of ["webgl2", "webgl", "experimental-webgl"]) {
      try { gl = canvas.getContext(name, wanted); } catch (e) { gl = null; }
      if (gl) { gl2 = name === "webgl2"; break; }
    }
    if (!gl) return null;

    const colors = {}, given = options.colors || {};
    for (const key in DEFAULT_COLORS) colors[key] = snap(given[key] || DEFAULT_COLORS[key]);
    const maxRatio = num(options.maxPixelRatio, 0) > 0 ? options.maxPixelRatio : 2;

    // What was last given to us, already turned into triangles. Kept in
    // ordinary memory so everything can be sent to the graphics chip again
    // if the browser takes the WebGL context away and later hands it back.
    let land = null, scene = null;
    let programs = null, buffers = {};
    let derivatives = false, lost = false, dead = false;
    let cam = null;   // the camera of the last draw(), for project() and pick()

    const api = { setLand, setScene, draw, project, pick, resize, destroy, onrestore: null, stats: { drawCalls: 0, triangles: 0 } };

    // (Re)make one buffer on the graphics chip from a list of numbers.
    function upload(name, data) {
      if (lost || dead) return;
      if (buffers[name]) gl.deleteBuffer(buffers[name]);
      buffers[name] = null;
      if (!data || !data.length) return;
      buffers[name] = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    }

    // Everything that lives on the graphics chip. Run at the start and again
    // after a lost context comes back.
    function setup() {
      derivatives = gl2 || !!gl.getExtension("OES_standard_derivatives");
      programs = {
        flat: makeProgram(gl, gl2, derivatives, FLAT_VS, FLAT_FS, ["aPos"]),
        line: makeProgram(gl, gl2, derivatives, LINE_VS, LINE_FS, ["aSeg", "aJoin"]),
        scene: makeProgram(gl, gl2, derivatives, SCENE_VS, SCENE_FS, ["aPos", "aNormal", "aColor", "aWin", "aInfo"])
      };
      buffers = {};
      upload("land", land && land.mesh);
      upload("lines", land && land.lines);
      upload("scene", scene && scene.data);
      gl.disable(gl.DITHER);   // dithering would nudge colours off their exact values
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    }

    function setLand(data) {
      land = data ? buildLand(data) : null;
      upload("land", land && land.mesh);
      upload("lines", land && land.lines);
    }

    function setScene(data) {
      scene = data ? buildScene(data, colors) : null;
      upload("scene", scene && scene.data);
    }

    // Switch to a program and connect its numbered inputs to one buffer.
    // `sizes` lists how many numbers each input takes per corner.
    function use(program, buffer, sizes) {
      gl.useProgram(program.id);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const stride = sizes.reduce((a, b) => a + b, 0) * 4;
      for (let i = 0, at = 0; i < SCENE_LAYOUT.length; i++) {
        if (i < sizes.length) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, sizes[i], gl.FLOAT, false, stride, at);
          at += sizes[i] * 4;
        } else gl.disableVertexAttribArray(i);
      }
      return program.u;
    }

    function triangles(first, corners) {
      if (corners <= 0) return;
      gl.drawArrays(gl.TRIANGLES, first, corners);
      api.stats.drawCalls++;
      api.stats.triangles += corners / 3;
    }

    function draw(view) {
      api.stats.drawCalls = api.stats.triangles = 0;
      if (dead) return;
      view = view || {};
      // Sizes: CSS pixels for project() and pick(), real pixels for drawing.
      const cssW = canvas.clientWidth || canvas.width || 1, cssH = canvas.clientHeight || canvas.height || 1;
      cam = makeCamera(view, cssW, cssH);
      if (lost) return;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const fog = Math.min(1, Math.max(0, num(view.fog, 0)));
      const bg = colors.bg, ld = colors.land;
      gl.viewport(0, 0, W, H);
      gl.clearColor(bg[0] + (ld[0] - bg[0]) * fog, bg[1] + (ld[1] - bg[1]) * fog, bg[2] + (ld[2] - bg[2]) * fog, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const common = (u) => { gl.uniformMatrix4fv(u.uMat, false, cam.m); gl.uniform3fv(u.uLand, ld); gl.uniform1f(u.uFog, fog); };

      if (cam.scene) {
        if (!scene || !buffers.scene) return;
        const sel = scene.ids.has(view.selected) ? scene.ids.get(view.selected) : -1;
        const u = use(programs.scene, buffers.scene, SCENE_LAYOUT);
        common(u);
        gl.uniform1f(u.uSel, sel);
        gl.uniform3fv(u.uAccent, colors.accent);
        gl.uniform3fv(u.uWindow, colors.window);
        gl.uniform3fv(u.uWindowOff, colors.windowOff);
        gl.uniform1f(u.uPix, 3 * cam.ty / (H * scene.win));   // only read when derivatives are missing
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        // The slab top and the ground shapes all lie in one plane, so depth
        // testing between them would flicker. Paint them first, in list
        // order, each over the last; then the solids with normal depth testing.
        gl.depthFunc(gl.ALWAYS);
        triangles(0, scene.groundCount);
        gl.depthFunc(gl.LESS);
        triangles(scene.groundCount, scene.count - scene.groundCount);
      } else {
        if (!land) return;
        gl.disable(gl.DEPTH_TEST);   // everything is flat on the ground: draw order is enough
        gl.disable(gl.CULL_FACE);
        if (buffers.land) {
          const u = use(programs.flat, buffers.land, [2]);
          common(u);
          gl.uniform3fv(u.uColor, ld);
          triangles(0, land.mesh.length / 2);
        }
        // At full fog the outline is the land colour anyway; skipping it keeps
        // that frame exact to the last bit (no blending arithmetic involved).
        if (buffers.lines && fog < 1) {
          const u = use(programs.line, buffers.lines, [4, 4]);
          const half = 0.75 * H / cssH;   // half of 1.5 CSS pixels, in real pixels
          common(u);
          gl.uniform3fv(u.uColor, colors.landEdge);
          gl.uniform2f(u.uView, W, H);
          gl.uniform1f(u.uHalf, half + 0.5);
          gl.uniform1f(u.uWidth, half);
          gl.uniform1f(u.uNear, cam.near);
          gl.enable(gl.BLEND);
          triangles(0, land.lines.length / 8);
          gl.disable(gl.BLEND);
        }
      }
    }

    // World point -> CSS pixels from the canvas's top-left corner, for the view last drawn.
    function project(p) {
      if (!cam || !p) return { x: 0, y: 0, visible: false };
      const m = cam.m, x = p[0], y = p[1], z = p[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];   // distance in front of the camera
      const safe = w > 1e-9 ? w : 1e-9;
      const nx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / safe, ny = (m[1] * x + m[5] * y + m[9] * z + m[13]) / safe;
      return { x: (nx + 1) / 2 * cam.cssW, y: (1 - ny) / 2 * cam.cssH, visible: w > 0 && Math.abs(nx) <= 1 && Math.abs(ny) <= 1 };
    }

    // Which founder building is under a point of the canvas (CSS pixels)?
    // A ray from the camera through that point is tested against the simple
    // box round every part of every founder building; the nearest hit wins.
    function pick(cssX, cssY) {
      if (!cam || !cam.scene || !scene) return null;
      if (!(cssX >= 0 && cssX <= cam.cssW && cssY >= 0 && cssY <= cam.cssH)) return null;
      const sx = (2 * cssX / cam.cssW - 1) * cam.tx, sy = (1 - 2 * cssY / cam.cssH) * cam.ty;
      const dir = [0, 1, 2].map((i) => cam.right[i] * sx + cam.up[i] * sy - cam.back[i]);
      let best = Infinity, id = null;
      for (const box of scene.boxes) {
        const t = rayBox(cam.eye, dir, box);
        if (t >= 0 && t < best) { best = t; id = box.id; }
      }
      return id;
    }

    // Match the drawing size to the size on the page times the screen's pixel
    // ratio (capped, to spare phones with very dense screens).
    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
      const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
      if (w < 1 || h < 1 || (canvas.width === w && canvas.height === h)) return false;
      canvas.width = w;
      canvas.height = h;
      return true;
    }

    // The browser may take the WebGL context away at any time (the tab went to
    // the background, the graphics driver restarted). preventDefault() tells
    // it we want the context back; when it returns, everything is rebuilt.
    function onLost(event) {
      event.preventDefault();
      lost = true;
    }
    function onRestored() {
      if (dead) return;
      lost = false;
      try { setup(); } catch (err) { lost = true; return; }
      if (typeof api.onrestore === "function") api.onrestore();
    }

    function destroy() {
      if (dead) return;
      canvas.removeEventListener("webglcontextlost", onLost, false);
      canvas.removeEventListener("webglcontextrestored", onRestored, false);
      if (!lost) {
        for (const name in buffers) if (buffers[name]) gl.deleteBuffer(buffers[name]);
        for (const name in programs) gl.deleteProgram(programs[name].id);
      }
      dead = true;
      land = scene = cam = programs = null;
      buffers = {};
    }

    canvas.addEventListener("webglcontextlost", onLost, false);
    canvas.addEventListener("webglcontextrestored", onRestored, false);
    lost = gl.isContextLost();
    if (!lost) setup();
    resize();
    return api;
  }

  window.FounderMapGL = { create };
})();
