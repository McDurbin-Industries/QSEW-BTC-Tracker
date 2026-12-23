// All Munchies art is drawn here in code, as pixel maps. No downloaded art.
// Look: toy figures on a plastic base (like toy army men), cut out of paper
// (a dark ink line, then a white paper edge), like a paper craft diorama.

import Phaser from "phaser";


type Palette = Record<string, string>;

const INK = "#1d1a22";   // dark line around every figure
const PAPER = "#fbf7ee"; // white paper edge outside the line

/** Turns a pixel map into a texture with an ink line and a paper edge round it. */
/** px: how many screen pixels wide each art pixel is drawn (3 for figures, 2 for small screen icons). */
export function pixelTexture(scene: Phaser.Scene, key: string, rows: string[], pal: Palette, paper = true, PX = 3) {
  if (scene.textures.exists(key)) return;
  const w0 = Math.max(...rows.map(r => r.length)), h0 = rows.length;
  const pad = paper ? 2 : 1;
  const w = w0 + pad * 2, h = h0 + pad * 2;
  const grid: (string | null)[][] = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c !== "." && pal[c]) grid[y + pad][x + pad] = pal[c]; }));
  const ring = (fill: string) => {
    const add: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (grid[y][x]) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy]?.[x + dx]);
      if (near) add.push([x, y]);
    }
    add.forEach(([x, y]) => { grid[y][x] = fill; });
  };
  ring(INK);
  if (paper) ring(PAPER);
  const tex = scene.textures.createCanvas(key, w * PX, h * PX);
  if (!tex) return;
  const ctx = tex.getContext();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = grid[y][x];
    if (!c) continue;
    ctx.fillStyle = c;
    ctx.fillRect(x * PX, y * PX, PX, PX);
  }
  tex.refresh();
}

function hex(n: number) { return "#" + n.toString(16).padStart(6, "0"); }
function shade(n: number, f: number) {
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return hex((Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b));
}

// ---------- The player: a tiny plastic toy chef on a plastic base ----------
const CHEF = [
  "...WWWWW....",
  "..WWWWWWW...",
  "..WWWWWWW...",
  "...wwwww....",
  "...SSSSS....",
  "...SSSKS....",
  "...SSSSSs...",
  "...SSSSS....",
  "..WWAAAWW...",
  ".SWWAAAWWS..",
  "..WWAAAWW...",
  "...AAAAA....",
  "...AaAaA....",
  "...PP.PP....",
  "...PP.PP....",
  "..BBB.BBB...",
  "TTTTTTTTTTTT",
];
const CHEF_DUCK = [
  "............",
  "............",
  "............",
  "............",
  "...WWWWW....",
  "..WWWWWWW...",
  "...wwwww....",
  "...SSSSS....",
  "...SSSKS....",
  "...SSSSSs...",
  "..WWAAAWW...",
  ".SWWAAAWWS..",
  "..AAAAAAA...",
  "..AaAaAaA...",
  "..BBB.BBB...",
  "..BBB.BBB...",
  "TTTTTTTTTTTT",
];

export function chefTextures(scene: Phaser.Scene, apron: number) {
  const pal: Palette = {
    W: "#f3efe4", w: "#c9c3b5", S: "#f0b98d", s: "#d98f62", K: "#1d1a22",
    A: hex(apron), a: shade(apron, 0.7), P: "#4a4654", B: "#2a2730", T: "#b9a27a",
  };
  pixelTexture(scene, "chef", CHEF, pal);
  pixelTexture(scene, "chefDuck", CHEF_DUCK, pal);
}

// ---------- The weapon: a broken plastic fork (the handle snapped short) ----------
const FORK = [
  "......W.W.W",
  "WWWWWWWWWWW",
  "WWWWWW.....",
];

// ---------- Kitchen pests and hazards ----------
const ANT_A = [
  "........K.K",
  ".........K.",
  ".KK..KKKKK.",
  "KKKKKKKKKEK",
  ".KK..KKKKK.",
  "K..K..K..K.",
];
const ANT_B = [
  "........K.K",
  ".........K.",
  ".KK..KKKKK.",
  "KKKKKKKKKEK",
  ".KK..KKKKK.",
  ".K..K..K.K.",
];
const FLY_A = [
  ".ww...ww.",
  "wwww.wwww",
  ".wwwKwww.",
  "..KKKKK..",
  ".KKKKKKR.",
  "..KKKKK..",
  "...K.K...",
];
const FLY_B = [
  ".........",
  ".........",
  "..wwKww..",
  ".wwKKKKww",
  ".KKKKKKR.",
  "..KKKKK..",
  "...K.K...",
];
const DROP = [
  "..B..",
  "..B..",
  ".BBB.",
  ".BLB.",
  "BBLBB",
  "BBBBB",
  ".BBB.",
];
const APPLE = [
  ".....gG.....",
  "......G.....",
  "..RRRGRRR...",
  ".RRRRRRRRR..",
  "RRLLRRRRRRR.",
  "RRLRRRRRRRR.",
  "RRRRRRRRRRR.",
  "RRRRRRRRRRr.",
  "RRRRRRRRRrr.",
  ".RRRRRRRrr..",
  "..RRRRrrr...",
  "...rr.rr....",
];

// ---------- Ingredients ----------
const CRUMB = [
  "..ccc..",
  ".cBBBc.",
  "cBBbBBc",
  "cBbBBBc",
  ".cBBBc.",
  "..ccc..",
];
const CHEESE = [
  "....YY",
  "..YYYY",
  "YYoYYY",
  "YYYYoY",
  "YoYYYY",
  "yyyyyy",
];
const CEREAL = [
  "..OOO..",
  ".OOOOO.",
  "OOo.oOO",
  "OO...OO",
  "OOo.oOO",
  ".OOOOO.",
  "..OOO..",
];

// ---------- Small things ----------
const PEA = [".G.", "GgG", ".G."];
const HEART = [".RR.RR.", "RRRRRRR", "RRRRRRR", ".RRRRR.", "..RRR..", "...R..."];
const HEART_OFF = [".kk.kk.", "kkkkkkk", "kkkkkkk", ".kkkkk.", "..kkk..", "...k..."];
const SPLASH = ["L...L", ".L.L.", "L...L"];
const FLAME_A = ["..Y..", ".YYY.", ".YOY.", "YOOOY", "YOROY", ".ORO."];
const FLAME_B = [".Y...", "..YY.", ".YOY.", "YOOOY", "YOROY", ".ORO."];

// ---------- The head chef who judges your cooking. An original character: a grumpy toy chef. ----------
const BOSS = [
  "....WWWWWWWWWWW.....",
  "...WWWWWWWWWWWWW....",
  "...WWWWWWWWWWWWW....",
  "...WWwWWWWWWwWWW....",
  "....WWWWWWWWWWW.....",
  "....wwwwwwwwwww.....",
  "....SSSSSSSSSSS.....",
  "...SKKKKSSSKKKKS....",
  "...SSEPSSSSSEPSS....",
  "...SSSSSSsSSSSSS....",
  "...SSSSSssSSSSSS....",
  "...SSMMMMMMMMMSS....",
  "...SMMMSSSSSMMMS....",
  "....SSSDDDDDSSS.....",
  ".....SSSSSSSSS......",
  "...RRRRRRRRRRRRR....",
  ".WWWWWWRRRRWWWWWWW..",
  "WWWWWWWWRRWWWWWWWWW.",
  "WWWSSSSSSSSSSSSSWWW.",
  "WWWWWWWWWWWWWWWWWWW.",
  "WWWWWWWWbWWWWWWWWWW.",
  "WWWWWWWWWWWWWWWWWWW.",
  ".WWWWWWWbWWWWWWWWW..",
  ".WWWWWWWWWWWWWWWWW..",
  "TTTTTTTTTTTTTTTTTTTT",
];

// ---------- A wooden thread spool, seen from the side: you can ride it ----------
function spoolRows(): string[] {
  const n = 20, c = 9.5, rows: string[] = [];
  for (let y = 0; y < n; y++) {
    let r = "";
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - c, y - c);
      const notch = x > c + 4 && Math.abs(y - c) < 1.2; // a mark on the wood, so you can see it turning
      r += d > 9.6 ? "." : d > 7.6 ? (notch ? "N" : "W") : d > 2.2 ? (notch ? "N" : (x + y) % 4 === 0 ? "t" : "T") : d > 1.1 ? "w" : "H";
    }
    rows.push(r);
  }
  return rows;
}

export function makeArt(scene: Phaser.Scene) {
  chefTextures(scene, 0x7a4a26);
  pixelTexture(scene, "fork", FORK, { W: "#ecebe6" });
  pixelTexture(scene, "antA", ANT_A, { K: "#5a1a12", E: "#f4efe6" });
  pixelTexture(scene, "antB", ANT_B, { K: "#5a1a12", E: "#f4efe6" });
  pixelTexture(scene, "flyA", FLY_A, { w: "#cfe8ff", K: "#2b3a2b", R: "#d2322a" });
  pixelTexture(scene, "flyB", FLY_B, { w: "#cfe8ff", K: "#2b3a2b", R: "#d2322a" });
  pixelTexture(scene, "drop", DROP, { B: "#4aa8ff", L: "#cdeeff" });
  pixelTexture(scene, "apple", APPLE, { R: "#d8352a", r: "#9e2119", L: "#ff9d8a", G: "#5b3a1d", g: "#4f9a3a" });
  pixelTexture(scene, "crumb", CRUMB, { c: "#a86a32", B: "#e8c084", b: "#c99355" });
  pixelTexture(scene, "cheese", CHEESE, { Y: "#ffd23f", o: "#e0a91c", y: "#d39a12" });
  pixelTexture(scene, "cereal", CEREAL, { O: "#f08a24", o: "#c9661a" });
  pixelTexture(scene, "pea", PEA, { G: "#6fcf4a", g: "#a7f07f" }, false, 2);
  pixelTexture(scene, "heart", HEART, { R: "#e04a2f" }, false, 2);
  pixelTexture(scene, "heartOff", HEART_OFF, { k: "#4a4654" }, false, 2);
  pixelTexture(scene, "splash", SPLASH, { L: "#9fdcff" }, false, 2);
  pixelTexture(scene, "flameA", FLAME_A, { Y: "#ffe066", O: "#ff9b21", R: "#e8452c" }, false);
  pixelTexture(scene, "flameB", FLAME_B, { Y: "#ffe066", O: "#ff9b21", R: "#e8452c" }, false);
  pixelTexture(scene, "boss", BOSS, {
    W: "#f3efe4", w: "#c9c3b5", S: "#f0b98d", s: "#d98f62", K: "#2a2324", E: "#ffffff", P: "#1d1a22",
    M: "#8c8a93", D: "#6b2a20", R: "#c0392b", b: "#4a4654", T: "#b9a27a",
  });

  pixelTexture(scene, "spool", spoolRows(), { W: "#c99355", w: "#a86a32", N: "#7a4a26", T: "#3f6fc0", t: "#2f55a0", H: "#1d1a22" });
  pixelTexture(scene, "dust", [".D.", "DDD", ".D."], { D: "#fbf7ee" }, false, 2);

  if (!scene.anims.exists("antWalk")) {
    scene.anims.create({ key: "antWalk", frames: [{ key: "antA" }, { key: "antB" }], frameRate: 8, repeat: -1 });
    scene.anims.create({ key: "flyBuzz", frames: [{ key: "flyA" }, { key: "flyB" }], frameRate: 16, repeat: -1 });
    scene.anims.create({ key: "flame", frames: [{ key: "flameA" }, { key: "flameB" }], frameRate: 7, repeat: -1 });
  }
}

/**
 * Draws a flat paper cut-out box: colour, a lighter top strip, an ink line, a white paper edge and a soft shadow.
 * Used for counters, cereal boxes, books, mugs and the wall pieces behind.
 */
export function paperBox(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number, shadow = true) {
  if (shadow) { g.fillStyle(0x000000, 0.22); g.fillRect(x + 4, y + 5, w, h); }
  g.fillStyle(0xfbf7ee, 1); g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle(0x1d1a22, 1); g.fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle(color, 1); g.fillRect(x, y, w, h);
  g.fillStyle(0xffffff, 0.18); g.fillRect(x, y, w, Math.min(4, h));
  g.fillStyle(0x000000, 0.12); g.fillRect(x, y + h - Math.min(4, h), w, Math.min(4, h));
}
