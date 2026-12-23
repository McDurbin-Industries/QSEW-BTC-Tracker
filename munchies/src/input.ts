// One shared set of "is this button held?" flags, fed by the keyboard and by the on-screen thumb controls.
//
// Thumb controls (phones), made so you never have to look down at them:
//   Left side:  ONE touch area with a d-pad drawn on it. The direction comes from where the thumb is, measured
//               from the middle of the d-pad. 8 directions; the thumb can slide from one to the next without lifting.
//   Right side: ONE touch area with two round buttons, SHOOT (lower left) and JUMP (upper right). Their touch
//               circles are a bit bigger than the drawings and overlap in the middle, so a thumb laid across
//               both presses both (shoot while charging a jump), and the thumb can slide from one to the other.
// Every finger is followed on its own, so you can run, aim, jump and shoot at the same time.

export type Key = "left" | "right" | "up" | "down" | "jump" | "shoot";
const ALL: Key[] = ["left", "right", "up", "down", "jump", "shoot"];

const held: Record<Key, boolean> = { left: false, right: false, up: false, down: false, jump: false, shoot: false };
// Presses that happened since the game last asked, so a very quick tap is never missed.
const tapped: Record<Key, boolean> = { left: false, right: false, up: false, down: false, jump: false, shoot: false };

const KEYS: Record<string, Key> = {
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  KeyZ: "jump", Space: "jump", KeyK: "jump",
  KeyX: "shoot", KeyJ: "shoot", Enter: "shoot",
};

// Where a "held" comes from: the keyboard, and each finger on the glass.
const keysDown = new Set<Key>();
interface Finger {
  zone: "stick" | "acts";
  keys: Set<Key>;   // what this finger is pressing right now
  sector: number;   // d-pad only: which of the 8 directions (-1 = resting in the middle)
  muted: boolean;   // true after a screen change: this finger does nothing more until it is lifted
}
const fingers = new Map<number, Finger>();

export function isDown(k: Key): boolean { return held[k]; }

/** True once per press: reading it clears it. */
export function wasTapped(k: Key): boolean {
  const t = tapped[k];
  tapped[k] = false;
  return t;
}

/**
 * Lets go of everything (used when the screen changes, or the page loses focus).
 * A finger still resting on SHOOT or JUMP does nothing more until it is lifted and put down again, so a held
 * button can't fire by accident on the next screen. A thumb resting on the d-pad carries on once it moves.
 */
export function clearAll() {
  keysDown.clear();
  fingers.forEach(f => { f.keys = new Set(); f.sector = -1; if (f.zone === "acts") f.muted = true; });
  ALL.forEach(k => { held[k] = false; tapped[k] = false; });
  paint();
}

// Works out which keys are held from the keyboard and every finger, notes new presses, and lights up the drawings.
function sync() {
  for (const k of ALL) {
    let on = keysDown.has(k);
    if (!on) for (const f of fingers.values()) if (f.keys.has(k)) { on = true; break; }
    if (on && !held[k]) tapped[k] = true;
    held[k] = on;
  }
  paint();
}

let drawn: { el: Element; key: Key }[] = [];
function paint() { for (const d of drawn) d.el.classList.toggle("on", held[d.key]); }

function buzz(ms: number) {
  try { if ("vibrate" in navigator) navigator.vibrate(ms); } catch { /* not allowed right now: fine */ }
}

// ---------- Where the drawings are on the screen (measured when a finger lands, and again after the screen changes shape) ----------
interface Geo {
  cx: number; cy: number; dead: number;                       // d-pad: its middle, and the radius of the resting spot in the middle
  sx: number; sy: number; jx: number; jy: number; r: number;  // SHOOT and JUMP: their middles, and the drawn radius
}
let geo: Geo | null = null;
function measure() {
  const pad = document.querySelector("#stick .dpad"), s = document.querySelector("#acts .shoot"), j = document.querySelector("#acts .jump");
  if (!pad || !s || !j) { geo = null; return; }
  const p = pad.getBoundingClientRect(), a = s.getBoundingClientRect(), b = j.getBoundingClientRect();
  geo = {
    cx: p.left + p.width / 2, cy: p.top + p.height / 2, dead: Math.max(9, p.width * 0.11),
    sx: a.left + a.width / 2, sy: a.top + a.height / 2, jx: b.left + b.width / 2, jy: b.top + b.height / 2, r: a.width / 2,
  };
}

// ---------- D-pad: 8 directions, clockwise from "right" (on a screen, y grows downward) ----------
// Straight directions are 55 degrees wide and diagonals 35, so running straight is easy and diagonals are still there.
const SECTOR_KEYS: Key[][] = [["right"], ["right", "down"], ["down"], ["left", "down"], ["left"], ["left", "up"], ["up"], ["right", "up"]];
const HALF = [27.5, 17.5]; // half-width of a straight slice, and of a diagonal one
const STICKY = 4;          // once in a direction, the thumb must go 4 degrees past its edge to leave it (stops flicker at the edges)

function angleGap(a: number, b: number) { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

function sectorAt(g: Geo, dx: number, dy: number, current: number): number {
  const dist = Math.hypot(dx, dy);
  if (dist < (current < 0 ? g.dead + 3 : g.dead)) return -1; // resting in the middle (a little stickier to leave than to enter)
  const a = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
  if (current >= 0 && angleGap(a, current * 45) <= HALF[current % 2] + STICKY) return current;
  for (let k = 0; k < 8; k++) if (angleGap(a, k * 45) <= HALF[k % 2]) return k;
  return Math.round(a / 45) % 8; // not reached: the 8 slices cover the whole circle
}

// ---------- SHOOT and JUMP ----------
// "fat" is extra reach for a wide thumb contact (phones report how big the touch is).
function actsAt(g: Geo, x: number, y: number, fat: number, prev: Set<Key>): Key[] {
  const reach = g.r + Math.max(10, g.r * 0.3) + fat;
  const ds = Math.hypot(x - g.sx, y - g.sy), dj = Math.hypot(x - g.jx, y - g.jy);
  const s = ds <= reach + (prev.has("shoot") ? 6 : 0), j = dj <= reach + (prev.has("jump") ? 6 : 0);
  if (s && j) return ["shoot", "jump"];
  if (s) return ["shoot"];
  if (j) return ["jump"];
  return [ds <= dj ? "shoot" : "jump"]; // anywhere else on the right side counts as the nearer button: no dead spots
}

function follow(f: Finger, e: PointerEvent) {
  if (!geo) measure();
  const g = geo;
  if (!g || f.muted) return;
  let next: Key[];
  if (f.zone === "stick") {
    f.sector = sectorAt(g, e.clientX - g.cx, e.clientY - g.cy, f.sector);
    next = f.sector < 0 ? [] : SECTOR_KEYS[f.sector];
  } else {
    const fat = Math.min(14, Math.max(e.width || 0, e.height || 0) * 0.25);
    next = actsAt(g, e.clientX, e.clientY, fat, f.keys);
  }
  if (next.length === f.keys.size && next.every(k => f.keys.has(k))) return;
  const freshAction = f.zone === "acts" && next.some(k => !held[k]);
  f.keys = new Set(next);
  sync();
  if (freshAction) buzz(8); // a tiny tick under the thumb for a new SHOOT or JUMP press
}

export function setupInput() {
  window.addEventListener("keydown", e => {
    const k = KEYS[e.code];
    if (!k) return;
    e.preventDefault();                 // stop the page scrolling on arrows or Space
    if (!e.repeat) { keysDown.add(k); sync(); }
  });
  window.addEventListener("keyup", e => { const k = KEYS[e.code]; if (k) { keysDown.delete(k); sync(); } });
  window.addEventListener("blur", clearAll); // switching apps must not leave a button stuck down
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearAll(); });

  drawn = Array.from(document.querySelectorAll("#pad [data-key]")).map(el => ({ el, key: (el as HTMLElement).dataset.key as Key }));

  // The drawings move when the phone is turned or full screen starts: measure again next time.
  const forget = () => { geo = null; };
  window.addEventListener("resize", forget);
  window.visualViewport?.addEventListener("resize", forget);
  document.addEventListener("fullscreenchange", forget);

  const zones: [string, Finger["zone"]][] = [["stick", "stick"], ["acts", "acts"]];
  for (const [id, zone] of zones) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener("pointerdown", e => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch { /* older phones: fine without it */ } // keeps following a thumb that slides off the area
      measure();
      const f: Finger = { zone, keys: new Set(), sector: -1, muted: false };
      fingers.set(e.pointerId, f);
      follow(f, e);
    });
    el.addEventListener("pointermove", e => { const f = fingers.get(e.pointerId); if (f) follow(f, e); });
    const lift = (e: PointerEvent) => { if (fingers.delete(e.pointerId)) sync(); }; // only this finger's buttons are let go
    el.addEventListener("pointerup", lift);
    el.addEventListener("pointercancel", lift);
    el.addEventListener("lostpointercapture", lift);
  }

  // A long press must not open a menu or start selecting things in the middle of a mission.
  document.getElementById("stage")?.addEventListener("contextmenu", e => e.preventDefault());

  // For the automated checks only: ?debug shows which buttons are held.
  if (new URLSearchParams(location.search).has("debug")) (window as unknown as { __keys: () => Record<Key, boolean> }).__keys = () => ({ ...held });
}
