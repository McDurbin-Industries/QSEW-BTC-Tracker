// All Munchies art is made here, in code. No downloaded picture files.
//
// Two kinds of picture:
//   - The Munchies team's own drawings: Fries Guy and Potato Chef (pixel maps in chars.ts), and the pick-up window,
//     the four bags, the fry basket and the potato (pixel maps in teamart.ts). All were copied square by square from
//     the owner's recording of the team's page.
//   - Everything else (the pests, what Fries Guy carries, the oil drum, the icons, the walls and floors): drawn here
//     with simple shapes to sit beside the team's drawings: fine pixels, strong colours, a black line round each thing.
//     The wall and floor colours and sizes were measured on the team's page.
//
// The setting is a real restaurant kitchen at life size. (Until 2026-12-23 it was a toy-sized world on a counter top.)

import Phaser from "phaser";
import { FRIES_GUY, FRIES_GUY_DUCK, POTATO_CHEF, type Sprite } from "./chars";
import { PICKUP_WINDOW, BAG_COMMON, BAG_RARE, BAG_EPIC, BAG_LEGENDARY, FRY_BASKET, SPUD, BAG_TILE } from "./teamart";
import type { BagKey } from "./save";

type Palette = Record<string, string>;

const INK = "#06030a";   // the black line round every figure

// ---------- Three ways to make a picture ----------

/**
 * 1. From a small map of letters, with a black line added round it.
 * PX: how many picture pixels wide each art pixel is drawn. paper: leave one more pixel of room round it.
 */
export function pixelTexture(scene: Phaser.Scene, key: string, rows: string[], pal: Palette, paper = true, PX = 3) {
  if (scene.textures.exists(key)) return;
  const w0 = Math.max(...rows.map(r => r.length)), h0 = rows.length;
  const pad = paper ? 2 : 1;
  const w = w0 + pad * 2, h = h0 + pad * 2;
  const grid: (string | null)[][] = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c !== "." && pal[c]) grid[y + pad][x + pad] = pal[c]; }));
  const add: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (grid[y][x]) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy]?.[x + dx])) add.push([x, y]);
  }
  add.forEach(([x, y]) => { grid[y][x] = INK; });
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

/**
 * 2. From one of the team's pixel maps: one picture pixel per art pixel, nothing added.
 * keep: draw only the art pixels it says yes to. recolour: change a colour on the way.
 */
function spriteTexture(scene: Phaser.Scene, key: string, sp: Sprite, keep?: (hex: string, x: number, y: number) => boolean, recolour?: (hex: string, x: number, y: number) => string) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, sp.w, sp.h);
  if (!tex) return;
  const ctx = tex.getContext();
  sp.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = row[x], hex = sp.pal[c];
      if (c === "." || !hex) continue;
      if (keep && !keep(hex, x, y)) continue;
      ctx.fillStyle = recolour ? recolour(hex, x, y) : hex;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  tex.refresh();
}

/** A small sheet of art pixels to draw on with simple shapes. Used for everything that is not the team's own drawing. */
class Px {
  private g: (string | null)[][];
  constructor(readonly w: number, readonly h: number) { this.g = Array.from({ length: h }, () => Array<string | null>(w).fill(null)); }
  px(x: number, y: number, c: string | null) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.g[y][x] = c;
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: string | null) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
    return this;
  }
  /** A filled oval: its middle, and half its width and height. */
  oval(cx: number, cy: number, rx: number, ry: number, c: string) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.px(x, y, c);
    }
    return this;
  }
  /** A line one pixel thick (or thicker: t pixels across). */
  line(x0: number, y0: number, x1: number, y1: number, c: string, t = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      if (t === 1) this.px(x, y, c); else this.rect(Math.round(x), Math.round(y), t, t, c);
    }
    return this;
  }
  /** Changes a colour only where something is already drawn (for shading inside a shape). */
  tint(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (this.g[Math.round(y + j)]?.[Math.round(x + i)]) this.px(x + i, y + j, c);
    return this;
  }
  /** The black line round everything drawn so far. */
  outline(c = INK) {
    const add: [number, number][] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.g[y][x]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.g[y + dy]?.[x + dx])) add.push([x, y]);
    }
    add.forEach(([x, y]) => { this.g[y][x] = c; });
    return this;
  }
  paintOn(ctx: CanvasRenderingContext2D) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.g[y][x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

/** 3. Drawn with shapes (see Px), one picture pixel per art pixel, with a black line round it unless told not to. */
function shapeTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (p: Px) => void, outline = true) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const p = new Px(w, h);
  paint(p);
  if (outline) p.outline();
  p.paintOn(tex.getContext());
  tex.refresh();
}

// ---------- The team's characters ----------

/**
 * Sizes of the character pictures, in art pixels, and where their feet are as a share of the picture
 * (hand ox and oy to setOrigin and the picture stands on the point you give it, centred on the body,
 * not on the spatula or the fry basket the character carries).
 */
export const FRIES = { w: FRIES_GUY.w, h: FRIES_GUY.h, ox: FRIES_GUY.footX / FRIES_GUY.w, oy: FRIES_GUY.footY / FRIES_GUY.h };
export const POTATO = { w: POTATO_CHEF.w, h: POTATO_CHEF.h, ox: POTATO_CHEF.footX / POTATO_CHEF.w, oy: POTATO_CHEF.footY / POTATO_CHEF.h };
/**
 * How big to draw them. The art is fine-grained (Fries Guy is 99 art pixels tall), so it is shown at simple fractions:
 * two thirds on a shift (66 game pixels tall; on a Galaxy Z Flip 6 in full screen that is exactly 2 real pixels per
 * art pixel), full size beside the fryer and in the shop, and four thirds on the menu and at the pick-up window.
 */
export const CHAR_SMALL = 2 / 3, CHAR_FULL = 1, CHAR_BIG = 4 / 3;

// ---------- The team's bags ----------

/** The four bags, most common first, with the colours of the card each one is shown on (measured on the team's page). */
export const BAGS: { key: BagKey; name: string; tile: number; floor: number; ink: string }[] = [
  { key: "common", name: "Common", ...BAG_TILE.common, ink: "#e8b98a" },
  { key: "rare", name: "Rare", ...BAG_TILE.rare, ink: "#d6dbe4" },
  { key: "epic", name: "Epic", ...BAG_TILE.epic, ink: "#e6e04a" },
  { key: "legendary", name: "Legendary", ...BAG_TILE.legendary, ink: "#ffffff" },
];
const BAG_ART: Record<BagKey, Sprite> = { common: BAG_COMMON, rare: BAG_RARE, epic: BAG_EPIC, legendary: BAG_LEGENDARY };
const lum = (hex: string) => 0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16);

/**
 * A bag on its card, the way the team's page shows them: a coloured tile, a darker floor along the bottom, the bag
 * standing on its shadow. cx, cy: the middle of the card. dim: grey it out (a kind you have not won yet).
 */
export function bagCard(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, key: BagKey, cx: number, cy: number, w: number, h: number, scale = 1, dim = false) {
  const info = BAGS.find(b => b.key === key)!;
  const x = Math.round(cx - w / 2), y = Math.round(cy - h / 2);
  g.fillStyle(0x06030a, 1).fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle(info.tile, 1).fillRect(x, y, w, h);
  const floorH = Math.round(h * 0.2);
  g.fillStyle(info.floor, 1).fillRect(x, y + h - floorH, w, floorH);
  const bag = scene.add.image(cx, y + h - Math.round(floorH * 0.45), "bag_" + key).setOrigin(0.5, 1).setScale(scale);
  if (dim) { g.fillStyle(0x100c20, 0.62).fillRect(x, y, w, h); bag.setTint(0x4a4466).setAlpha(0.55); }
  return bag;
}

// ---------- Small pictures still made from letter maps ----------
const HEART = [".RR.RR.", "RRRRRRR", "RRRRRRR", ".RRRRR.", "..RRR..", "...R..."];
const FLAME_A = ["..Y..", ".YYY.", ".YOY.", "YOOOY", "YOROY", ".ORO."];
const FLAME_B = [".Y...", "..YY.", ".YOY.", "YOOOY", "YOROY", ".ORO."];
// A Munchies coin, a tick for "yours", a little sparkle, and a padlock for things whose level you have not reached.
const COIN = [
  "..YYYYY..",
  ".YYYYYYY.",
  "YYmYYYmYY",
  "YYmmYmmYY",
  "YYmYmYmYY",
  "YYmYYYmYY",
  ".YYYYYYY.",
  "..YYYYY..",
];
const TICK = [
  "......G",
  ".....GG",
  "G...GG.",
  "GG.GG..",
  ".GGG...",
  "..G....",
];
const GLINT = ["..W..", "..W..", "WWWWW", "..W..", "..W.."];
const LOCK = [
  ".GGG.",
  "G...G",
  "G...G",
  "YYYYY",
  "YYkYY",
  "YYYYY",
];
// A splash of drops (white, so each use can colour it: ketchup red, grease amber, bug green).
const SPLAT = [
  "..W......W...W..",
  "W....WW.....W...",
  "...W....W.W....W",
  ".W...W.WWW...W..",
  "....WWWWWWWW....",
];

// ---------- Pests (ours) ----------
// A cockroach, seen from the side, facing right. step: the other half of its scuttle.
// (Bigger than life, like everything that crawls in this kitchen: it has to be seen on a phone.)
function roach(p: Px, step: boolean) {
  const B = "#a04e16", D = "#5f2b08", S = "#d98236", K = "#2a1204";
  if (!step) { p.line(10, 16, 5, 22, K, 2); p.line(20, 17, 20, 22, K, 2); p.line(30, 16, 35, 22, K, 2); }
  else { p.line(10, 16, 13, 22, K, 2); p.line(20, 17, 15, 22, K, 2); p.line(30, 16, 28, 22, K, 2); }
  p.oval(20, 12, 15.5, 6.5, B);                 // the wing case
  p.oval(18, 9.5, 11, 2.4, S);                  // a greasy shine along its back
  p.line(7, 14, 33, 14, D);                     // where the wings meet the belly
  p.line(14, 8, 14, 13, D); p.line(24, 7, 24, 13, D);
  p.tint(4, 15, 32, 4, "#7a3a10");              // its darker underside
  p.oval(36, 12.5, 4.5, 4, "#4a2108");          // head
  p.rect(38, 11, 2, 2, "#f2ecf5");              // eye
  p.line(38, 9, 42, 3, K); p.line(39, 10, 43, 6, K); // feelers
}
// A fat housefly, facing right. up: wings up.
function fly(p: Px, up: boolean) {
  const W = "#cfe8ff", w = "#8fb4dc", K = "#1d1f28";
  p.line(11, 18, 10, 20, K); p.line(15, 18, 15, 20, K); p.line(19, 17, 20, 20, K); // legs
  if (up) { p.oval(11, 6.5, 5, 5, W); p.oval(17.5, 6.5, 4, 5, W); p.line(9, 10, 12, 3, w); p.line(16, 10, 18, 3, w); }
  else { p.oval(9.5, 11, 7, 2.5, W); p.oval(18, 8.5, 5, 2, W); p.line(4, 11, 14, 11, w); }
  p.oval(14, 14, 7, 4.5, "#2b2f3a");            // body
  p.oval(12, 15.5, 4, 1.5, "#4a5266");          // a dull green-grey sheen
  p.line(10, 11, 10, 16, K); p.line(14, 10, 14, 17, K);
  p.oval(22, 12.5, 3.5, 3.5, K);                // head
  p.rect(23, 11, 2, 3, "#d2322a");              // big red eye
}
// A kitchen rat at a run, facing LEFT (it comes at you from the right). step: legs stretched.
function rat(p: Px, step: boolean) {
  const G = "#6d7180", g = "#9a9eae", d = "#494d5b", P = "#e79ab0";
  p.line(40, 15, 44, 11, P, 2); p.line(44, 11, 45, 5, P, 2);                       // tail, up in the air
  if (!step) { p.rect(15, 20, 3, 4, d); p.rect(32, 20, 4, 4, d); p.rect(13, 23, 3, 1, P); p.rect(30, 23, 3, 1, P); }
  else { p.line(15, 20, 10, 23, d, 2); p.line(34, 20, 39, 23, d, 2); p.px(9, 24, P); p.px(40, 24, P); }
  p.oval(27, 14, 13, 7, G);                     // body
  p.oval(33.5, 13, 7.5, 8, G);                  // haunch
  p.oval(27, 10, 9, 2.5, d);                    // darker back
  p.oval(25, 18.5, 9, 2, g);                    // pale belly
  p.oval(12.5, 15, 7, 5.5, G);                  // head
  p.oval(6.5, 17, 4, 2.5, G);                   // snout
  p.rect(2, 16, 2, 2, P);                       // nose
  p.oval(16, 9.5, 3.2, 3.8, g); p.oval(16, 10, 1.6, 2.2, P);                       // ear
  p.rect(9, 13, 2, 2, INK); p.px(9, 13, "#f2ecf5");                                // eye
  p.rect(5, 19, 2, 2, "#f2ecf5");               // teeth
}
// A drop of hot fryer grease.
function grease(p: Px) {
  const A = "#f2a516", H = "#ffe08a", D = "#c97a0a";
  p.oval(6.5, 11.5, 4.5, 5, A);
  p.rect(6, 3, 1, 3, A); p.rect(5, 5, 3, 3, A);
  p.tint(8, 11, 3, 5, D);
  p.px(5, 10, H); p.px(5, 11, H); p.px(4, 12, H);
}

// ---------- What Fries Guy carries and squirts (ours) ----------
// Both bottles lie on their side, nozzle to the right; they are shown at the same two-thirds size as he is.
function ketchupBottle(p: Px) {
  const R = "#cf0000", W = "#f2ecf5";
  p.rect(2, 4, 24, 10, R); p.rect(1, 6, 1, 6, R);
  p.rect(26, 5, 3, 8, R);
  p.rect(3, 5, 22, 2, "#ff5a4a");               // shine
  p.rect(3, 12, 23, 1, "#7a0000");              // shade
  p.rect(10, 4, 8, 10, W); p.rect(12, 7, 4, 4, R); // label with a tomato dot
  p.rect(29, 6, 2, 6, W); p.rect(31, 7, 5, 4, W); p.rect(36, 8, 5, 2, W); // cap and nozzle
}
function sauceBottle(p: Px) {
  const O = "#e8452c", C = "#f2e6c4";
  p.rect(2, 5, 18, 8, O); p.rect(1, 7, 1, 4, O);
  p.rect(3, 6, 16, 1, "#ff8a6a");
  p.rect(7, 5, 8, 8, C); p.rect(9, 7, 4, 4, "#cf0000"); p.px(13, 7, "#2f9a3a"); // plain label with a chilli
  p.rect(20, 7, 9, 4, O);                       // neck
  p.rect(29, 6, 5, 6, "#16141e");               // black cap
  p.rect(34, 8, 3, 2, "#f2ecf5");               // dripper
}
function blob(p: Px) {
  p.oval(5, 5, 3.5, 3.5, "#cf0000");
  p.px(3, 3, "#ff8a7a"); p.px(4, 3, "#ff8a7a"); p.px(3, 4, "#ff8a7a");
  p.tint(5, 6, 3, 3, "#9c0000");
}
function jet(p: Px) {
  p.rect(0, 2, 12, 2, "#c93a12");
  p.rect(4, 1, 15, 4, "#ff7a1a");
  p.rect(9, 2, 12, 2, "#ffe066");
  p.px(21, 2, "#ffffff"); p.px(21, 3, "#ffffff");
}

// ---------- The oil drum you can ride (ours): seen end-on, so it rolls like a wheel ----------
function drum(p: Px) {
  const c = 33;
  p.oval(c, c, 30, 30, "#27446c");              // the rim
  p.oval(c, c, 27.5, 27.5, "#4f7fb5");          // the lid
  p.oval(c - 7, c - 9, 15, 11, "#5e90c8");      // light catching it
  p.oval(c, c, 21, 21, "#3b679a"); p.oval(c, c, 19.5, 19.5, "#4f7fb5"); // a pressed ring
  p.oval(c - 5, c - 6, 10, 7, "#5e90c8");
  p.oval(c + 12, c - 9, 5.5, 5.5, "#c9d3de"); p.oval(c + 12, c - 9, 2.5, 2.5, "#27446c"); // the big bung
  p.oval(c - 11, c + 12, 3.5, 3.5, "#c9d3de"); p.px(c - 11, c + 12, "#27446c");            // the small one
  p.rect(c - 3, c - 29, 6, 7, "#f4b200"); p.rect(c - 3, c + 23, 6, 6, "#f4b200");          // yellow paint marks: you can see it turning
}

// ---------- Gear icons for the shop and the messages (ours) ----------
function icoSauce(p: Px) {
  const O = "#e8452c";
  p.rect(9, 11, 9, 13, O); p.rect(8, 13, 11, 10, O);
  p.rect(8, 15, 11, 6, "#f2e6c4"); p.rect(12, 16, 3, 4, "#cf0000"); p.px(14, 16, "#2f9a3a"); // plain label with a chilli
  p.rect(11, 6, 5, 5, O);
  p.rect(10, 3, 7, 3, "#16141e");               // black cap
  p.rect(9, 12, 1, 3, "#ff8a6a"); p.rect(12, 7, 1, 3, "#ff8a6a");
}
function icoTongs(p: Px) {
  const S = "#c9d3de", D = "#8f9bb0";
  p.line(12, 4, 6, 20, S, 2); p.line(14, 4, 20, 20, S, 2);
  p.line(13, 6, 8, 20, D); p.line(15, 6, 20, 19, D);
  p.rect(11, 2, 5, 4, D); p.rect(12, 3, 3, 2, S);
  p.rect(4, 20, 5, 3, S); p.rect(19, 20, 5, 3, S);
  p.px(5, 23, S); p.px(7, 23, S); p.px(20, 23, S); p.px(22, 23, S);
}
function icoMitts(p: Px) {
  const R = "#cf0000", W = "#f2ecf5";
  p.oval(11, 9, 6, 7, R); p.rect(5, 9, 12, 9, R);
  p.oval(19.5, 12, 3, 4.5, R);
  p.rect(7, 4, 1, 9, "#ff5a4a");
  p.tint(14, 10, 3, 8, "#9c0000");
  p.rect(5, 18, 12, 5, W); p.rect(5, 20, 12, 1, "#b5b9ca");
}
function icoDrink(p: Px) {    // a made-up can: purple, with a yellow bolt
  const C = "#6a3fb5", N = "#fdd204";
  p.rect(8, 4, 10, 19, C);
  p.rect(8, 3, 10, 2, "#c9d3de"); p.rect(8, 22, 10, 1, "#8f9bb0"); p.rect(11, 2, 3, 1, "#8f9bb0");
  p.rect(9, 6, 1, 15, "#8a63d2"); p.rect(16, 6, 1, 15, "#4a2a86");
  p.line(15, 7, 12, 13, N); p.line(14, 7, 11, 13, N); p.rect(11, 13, 5, 1, N); p.line(15, 14, 12, 20, N); p.line(14, 14, 11, 20, N);
}
function icoTorch(p: Px) {
  p.rect(5, 11, 9, 12, "#3f6fc0"); p.rect(6, 12, 2, 10, "#6a9bd0"); p.rect(5, 21, 9, 2, "#27446c"); // gas can
  p.rect(4, 7, 11, 4, "#8f9bb0"); p.rect(4, 7, 11, 1, "#c9d3de");                                   // head
  p.rect(15, 8, 4, 2, "#c9d3de");                                                                    // nozzle
  p.rect(2, 10, 2, 5, "#cf0000");                                                                    // trigger
  p.rect(20, 7, 2, 4, "#2bb3e4"); p.rect(22, 8, 2, 2, "#b9f1fe"); p.px(19, 8, "#2bb3e4"); p.px(19, 9, "#2bb3e4"); // blue flame
}

// Darker (f below 1) or lighter (f above 1) version of a colour, as a number.
export function tone(n: number, f: number): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(f <= 1 ? v * f : v + (255 - v) * (f - 1))));
  return (c((n >> 16) & 255) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255);
}

export function makeArt(scene: Phaser.Scene) {
  // The team's drawings.
  spriteTexture(scene, "chef", FRIES_GUY);
  spriteTexture(scene, "chefDuck", FRIES_GUY_DUCK);
  spriteTexture(scene, "boss", POTATO_CHEF);
  if (!scene.textures.exists("chefBox")) scene.textures.createCanvas("chefBox", 54, 78); // an empty picture: the unseen box the physics moves (see Level.ts)
  spriteTexture(scene, "window", PICKUP_WINDOW);
  (Object.keys(BAG_ART) as BagKey[]).forEach(k => spriteTexture(scene, "bag_" + k, BAG_ART[k]));
  // A bag you have not opened yet: the Common bag's shape in the dark, so nothing gives its kind away.
  spriteTexture(scene, "bagMystery", BAG_COMMON, undefined, hex => { const l = lum(hex); return l < 14 ? "#000000" : l < 120 ? "#241d42" : l < 165 ? "#30285a" : "#3d3372"; });
  spriteTexture(scene, "spud", SPUD);
  spriteTexture(scene, "basket", FRY_BASKET);
  // The same basket in two layers, so the fries alone can change colour as they cook.
  const isFry = (hex: string, _x: number, y: number) => y < 19 && parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(5, 7), 16) > 40 && lum(hex) > 120;
  spriteTexture(scene, "basketFries", FRY_BASKET, isFry);
  spriteTexture(scene, "basketFrame", FRY_BASKET, (hex, x, y) => !isFry(hex, x, y));

  // Ours.
  shapeTexture(scene, "handKetchup", 44, 18, ketchupBottle);
  shapeTexture(scene, "handSauce", 40, 18, sauceBottle);
  shapeTexture(scene, "blob", 10, 10, blob);
  shapeTexture(scene, "jet", 22, 6, jet, false);
  shapeTexture(scene, "roachA", 46, 25, p => roach(p, false));
  shapeTexture(scene, "roachB", 46, 25, p => roach(p, true));
  shapeTexture(scene, "flyA", 30, 22, p => fly(p, true));
  shapeTexture(scene, "flyB", 30, 22, p => fly(p, false));
  shapeTexture(scene, "ratA", 48, 26, p => rat(p, false));
  shapeTexture(scene, "ratB", 48, 26, p => rat(p, true));
  shapeTexture(scene, "drop", 13, 18, grease);
  shapeTexture(scene, "drum", 66, 66, drum);
  shapeTexture(scene, "icoSauce", 26, 26, icoSauce);
  shapeTexture(scene, "icoTongs", 28, 26, icoTongs);
  shapeTexture(scene, "icoMitts", 26, 26, icoMitts);
  shapeTexture(scene, "icoDrink", 26, 26, icoDrink);
  shapeTexture(scene, "icoTorch", 26, 26, icoTorch);
  pixelTexture(scene, "splat", SPLAT, { W: "#ffffff" }, false, 1);
  pixelTexture(scene, "heart", HEART, { R: "#e8322a" }, false, 2);
  pixelTexture(scene, "heartOff", HEART, { R: "#3a3550" }, false, 2);
  pixelTexture(scene, "flameA", FLAME_A, { Y: "#ffe066", O: "#ff9b21", R: "#e8452c" }, false);
  pixelTexture(scene, "flameB", FLAME_B, { Y: "#ffe066", O: "#ff9b21", R: "#e8452c" }, false);
  pixelTexture(scene, "dust", [".D.", "DDD", ".D."], { D: "#fbf7ee" }, false, 2);
  pixelTexture(scene, "coin", COIN, { Y: "#ffd23f", m: "#b9770e" }, false, 2);
  pixelTexture(scene, "tick", TICK, { G: "#6fcf4a" }, false, 2);
  pixelTexture(scene, "glint", GLINT, { W: "#ffffff" }, false, 2);
  pixelTexture(scene, "menuLock", LOCK, { G: "#c9c3b5", Y: "#ffd23f", k: "#14121a" }, false, 2);

  if (!scene.anims.exists("roachRun")) {
    scene.anims.create({ key: "roachRun", frames: [{ key: "roachA" }, { key: "roachB" }], frameRate: 10, repeat: -1 });
    scene.anims.create({ key: "flyBuzz", frames: [{ key: "flyA" }, { key: "flyB" }], frameRate: 16, repeat: -1 });
    scene.anims.create({ key: "ratRun", frames: [{ key: "ratA" }, { key: "ratB" }], frameRate: 10, repeat: -1 });
    scene.anims.create({ key: "flame", frames: [{ key: "flameA" }, { key: "flameB" }], frameRate: 7, repeat: -1 });
  }
}

// ---------- Walls and floors, as on the team's page ----------

/** Anything with fillStyle and fillRect can be painted on: Phaser's Graphics, or the mission's own Pen (see Level.ts). */
export interface Painter { fillStyle(color: number, alpha?: number): unknown; fillRect(x: number, y: number, w: number, h: number): unknown }

/**
 * Draws a flat block for menus and signs: colour, a lighter top strip, a dark outline and a soft shadow.
 */
export function paperBox(g: Painter, x: number, y: number, w: number, h: number, color: number, shadow = true) {
  if (shadow) { g.fillStyle(0x000000, 0.3); g.fillRect(x + 4, y + 5, w, h); }
  g.fillStyle(0x14121a, 1); g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle(color, 1); g.fillRect(x, y, w, h);
  g.fillStyle(0xffffff, 0.16); g.fillRect(x, y, w, Math.min(4, h));
  g.fillStyle(0x000000, 0.16); g.fillRect(x, y + h - Math.min(4, h), w, Math.min(4, h));
}

/** A thing with a one-pixel black line round it and a lighter top edge: the finer look used in the kitchen itself. */
export function inkBox(g: Painter, x: number, y: number, w: number, h: number, color: number, light = tone(color, 1.25), dark = tone(color, 0.78)) {
  g.fillStyle(0x06030a, 1); g.fillRect(x, y, w, h);
  g.fillStyle(color, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(light, 1); g.fillRect(x + 1, y + 1, w - 2, 1);
  g.fillStyle(dark, 1); g.fillRect(x + 1, y + h - 2, w - 2, 1);
}

/**
 * A hanging lamp, as on the team's page: a cord, a red shade, and a soft cone of light down to floorY.
 * top: how far down it hangs. glow: how strong the light is (0 to 1).
 */
export function hangingLamp(g: Phaser.GameObjects.Graphics, x: number, top: number, floorY: number, glow = 0.1) {
  g.fillStyle(0xffe9a8, glow).fillTriangle(x - 12, top + 26, x + 12, top + 26, x + 78, floorY).fillTriangle(x - 12, top + 26, x - 78, floorY, x + 78, floorY);
  g.fillStyle(0x06030a, 1).fillRect(x - 1, 0, 3, top + 2);
  g.fillStyle(0x06030a, 1).fillTriangle(x - 10, top, x + 10, top, x + 31, top + 24).fillTriangle(x - 10, top, x - 31, top + 24, x + 31, top + 24);
  g.fillStyle(0xcf0000, 1).fillTriangle(x - 8, top + 2, x + 8, top + 2, x + 27, top + 22).fillTriangle(x - 8, top + 2, x - 27, top + 22, x + 27, top + 22);
  g.fillStyle(0xe8564a, 1).fillTriangle(x - 8, top + 2, x - 2, top + 2, x - 27, top + 22).fillTriangle(x - 2, top + 2, x - 15, top + 22, x - 27, top + 22); // light catching the shade
  g.fillStyle(0xffe066, 1).fillRect(x - 10, top + 22, 20, 5);
}

/** A number that looks random but is always the same for the same n (so scenery comes out the same every time). */
function rnd(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

// The two brick walls on the team's page: the dark one behind the pick-up window, and the brighter blue one
// behind the two characters at the top of the page. Bricks are 4 pixels tall and 8 to 11 wide, as measured there.
const WALL_DARK = { mortar: "#121026", plain: "#2d2846", dim: "#252231", light: "#3e3853", lighter: "#4f5268" };
const WALL_BLUE = { mortar: "#15193c", plain: "#363975", dim: "#2e3065", light: "#4a4f7b", lighter: "#5f6ba4" };

function wallTile(scene: Phaser.Scene, key: string, c: typeof WALL_DARK) {
  if (scene.textures.exists(key)) return;
  const W = 256, Hh = 160;
  const t = scene.textures.createCanvas(key, W, Hh);
  if (!t) return;
  const ctx = t.getContext();
  ctx.fillStyle = c.mortar; ctx.fillRect(0, 0, W, Hh);
  let n = 0;
  for (let row = 0; row < Hh / 5; row++) {
    const y = row * 5;
    let x = 0, first = true;
    while (x < W) {
      let w = first ? 3 + Math.floor(rnd(row * 7.3) * 9) : 8 + Math.floor(rnd(++n) * 4); // 8 to 11 wide; each row starts with a cut brick, so the joints do not line up
      first = false;
      if (W - (x + w + 1) < 6) w = W - 1 - x;           // the last brick of a row runs to the edge (less one pixel of mortar), so the tile repeats cleanly
      const kind = rnd(n * 3.7 + row);
      const a = kind < 0.56 ? c.plain : kind < 0.68 ? c.dim : kind < 0.86 ? c.light : kind < 0.93 ? c.lighter : c.plain;
      const b = kind < 0.56 ? c.plain : kind < 0.68 ? c.plain : kind < 0.80 ? c.light : kind < 0.86 ? c.plain : kind < 0.93 ? c.light : c.dim;
      for (let j = 0; j < 4; j++) for (let i = 0; i < w; i++) {
        ctx.fillStyle = (i + j) % 2 ? b : a;            // two colours in a checker give the speckled bricks the page has
        ctx.fillRect(x + i, y + j, 1, 1);
      }
      x += w + 1;
    }
  }
  t.refresh();
}

/** The kitchen's brick walls: "bricks" (dark, used behind the game) and "bricksBlue" (brighter, behind the two characters on the menu). */
export function brickTile(scene: Phaser.Scene) {
  wallTile(scene, "bricks", WALL_DARK);
  wallTile(scene, "bricksBlue", WALL_BLUE);
}

/** The stone floor as a strip that repeats ("floor"), for screens that show it bigger than life (see Pickup.ts). */
export function floorTile(scene: Phaser.Scene) {
  if (scene.textures.exists("floor")) return;
  const W = 512, Hh = 76;
  const t = scene.textures.createCanvas("floor", W, Hh);
  if (!t) return;
  const ctx = t.getContext();
  const pen: Painter = {
    fillStyle(color: number, alpha = 1) { ctx.fillStyle = `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`; },
    fillRect(x: number, y: number, w: number, h: number) { ctx.fillRect(x, y, w, h); },
  };
  stoneFloor(pen, 0, W - 2, 0, Hh);
  pen.fillStyle(0x0a0818); pen.fillRect(W - 2, 0, 2, Hh); // a joint where the strip repeats
  t.refresh();
}

/**
 * A course of stone slabs with courses of smaller, darker slabs under it, fading into the dark: the floor on the
 * team's page. Painted from x0 to x1 with its top at y, h tall. Slabs always fall in the same places for the same x,
 * so two stretches painted separately still line up.
 */
export function stoneFloor(g: Painter, x0: number, x1: number, y: number, h: number) {
  g.fillStyle(0x0a0818, 1); g.fillRect(x0, y, x1 - x0, h);
  const course = (top: number, tall: number, minW: number, spread: number, seed: number, body: number, hi: number, lo: number, left: number, right: number, specks: boolean) => {
    if (top + tall > y + h) return;
    let x = -4000 - Math.floor(rnd(seed) * 20), n = 0;
    while (x < x1) {
      const w = minW + Math.floor(rnd(seed * 31 + ++n) * spread);
      const a = Math.max(x, x0), b = Math.min(x + w, x1);
      if (b > a) {
        g.fillStyle(body, 1); g.fillRect(a, top, b - a, tall);
        g.fillStyle(hi, 1); g.fillRect(a, top, b - a, 1);
        g.fillStyle(lo, 1); g.fillRect(a, top + tall - 1, b - a, 1);
        if (x >= x0) { g.fillStyle(left, 1); g.fillRect(x, top, 1, tall - 1); }
        if (x + w - 1 < x1 && x + w - 1 >= x0) { g.fillStyle(right, 1); g.fillRect(x + w - 1, top + 1, 1, tall - 1); }
        if (specks && w > 10) {
          g.fillStyle(lo, 1);
          const sx = x + 3 + Math.floor(rnd(seed + n * 5.1) * (w - 7)), sy = top + 2 + Math.floor(rnd(seed + n * 9.7) * (tall - 4));
          if (sx >= x0 && sx < x1) g.fillRect(sx, sy, 1, 1);
          const tx = x + 3 + Math.floor(rnd(seed + n * 2.3) * (w - 7)), ty = top + 2 + Math.floor(rnd(seed + n * 4.9) * (tall - 4));
          if (tx >= x0 && tx < x1) g.fillRect(tx, ty, 1, 1);
        }
      }
      x += w + 2;                                        // a dark joint between slabs
    }
  };
  course(y, 9, 17, 6, 1, 0x5e556c, 0x8c889b, 0x584c64, 0x8f8497, 0x453b59, true);       // the big slabs you walk on
  let top = y + 11, f = 1;
  for (let i = 0; i < 6; i++) {                           // smaller courses below, each a little darker
    course(top, 4, 9, 4, 2 + i, tone(0x3c3254, f), tone(0x59526e, f), tone(0x372d4b, f), tone(0x59526e, f), tone(0x28203e, f), false);
    top += 6; f *= 0.74;
  }
}
