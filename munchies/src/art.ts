// All Munchies art is drawn here in code, as pixel maps. No downloaded art.
// Look: chunky pixel art with a dark outline, in a purple-brick fast-food kitchen,
// matching the look of the Munchies team's own site. Fries Guy and Potato Chef are the team's characters,
// redrawn here by hand in code.

import Phaser from "phaser";
import { APRONS } from "./save";


type Palette = Record<string, string>;

const INK = "#1d1a22";   // dark line around every figure
// The old paper-craft look added a white edge outside the line. The new look has none, but the space is kept so sizes stay the same.

/** Turns a pixel map into a texture with a dark outline round it. */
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

// ---------- The player: Fries Guy (fries for hair, red mask, dark glasses, black clothes, apron) ----------
const FRIES_GUY = [
  "...Y.Y..Y.....",
  "..YY.YY.YY.Y..",
  ".YYY.YYYYY.YY.",
  ".YYYYYYYYYYYY.",
  ".yYYYyYYYyYYy.",
  ".RRRRRRRRRRRR.",
  ".RRKKKKRKKKKR.",
  ".RRKgKKRKgKKR.",
  ".RRRRRRRRRRRR.",
  ".rRRRRRRRRRRr.",
  "..rRRRRRRRRr..",
  "..BBAAAAAABB..",
  ".BBBAAAAAABBB.",
  ".YBBALLLLABBY.",
  ".YBBALFFLABBY.",
  "...BALLLLAB...",
  "...BAAAAAAB...",
  "...BaAAAAaB...",
  "...BBBBBBBB...",
  "...BBB..BBB...",
  "...BBB..BBB...",
  "..KKKK..KKKK..",
];
const FRIES_GUY_DUCK = [
  "..............",
  "..............",
  "..............",
  "..............",
  "..............",
  "..............",
  "...Y.Y..Y.....",
  "..YY.YY.YY.Y..",
  ".YYYYYYYYYYYY.",
  ".yYYYyYYYyYYy.",
  ".RRRRRRRRRRRR.",
  ".RRKKKKRKKKKR.",
  ".RRKgKKRKgKKR.",
  ".rRRRRRRRRRRr.",
  "..BBAAAAAABB..",
  ".YBBALLLLABBY.",
  ".YBBALFFLABBY.",
  "..BBAAAAAABB..",
  "..BBBBBBBBBB..",
  "..BBBB..BBBB..",
  "..BBBB..BBBB..",
  ".KKKKK..KKKKK.",
];

/** Draws Fries Guy wearing the chosen apron colour. suffix lets several aprons exist side by side ("chef", "chef_a3", ...). */
export function chefTextures(scene: Phaser.Scene, apron: number, suffix = "") {
  const pal: Palette = {
    Y: "#ffd23f", y: "#e0a91c", R: "#d2322a", r: "#9e2119", K: "#14121a", g: "#5d6f96",
    B: "#2a2730", A: hex(apron), a: shade(apron, 0.75),
    L: apron === 0xc0392b ? "#f3efe4" : "#d2322a", // the badge on his chest is red, except on the red apron, where it would vanish
    F: "#ffd23f",
  };
  pixelTexture(scene, "chef" + suffix, FRIES_GUY, pal);
  pixelTexture(scene, "chefDuck" + suffix, FRIES_GUY_DUCK, pal);
}

/** The picture names for Fries Guy in the apron at this place in APRONS (made the first time they are asked for). */
export function wornChef(scene: Phaser.Scene, apronIndex: number): { stand: string; duck: string } {
  const i = APRONS[apronIndex] ? apronIndex : 0;
  const suffix = i ? "_a" + i : "";
  chefTextures(scene, APRONS[i].color, suffix);
  return { stand: "chef" + suffix, duck: "chefDuck" + suffix };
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

// ---------- Potato Chef, who judges your cooking: a potato with a chef's hat, moustache and angry brows, holding a fry basket ----------
const POTATO_CHEF = [
  ".......HHHHHHHH...........",
  ".....HHHHHHHHHHHH.........",
  "....HHHHHHHHHHHHHH........",
  "....HHHHhHHHHhHHHH........",
  ".....HHHHHHHHHHHH.........",
  ".....hhhhhhhhhhhh.........",
  "....PPPPPPPPPPPPPP........",
  "...PPPPPPPPPPPPPPPP.......",
  "...PKKKPPPPPPPPKKKP.......",
  "...PPPKKKPPPPKKKPPP.......",
  "...PPEEKPPPdPPKEEPP.......",
  "...PPEKKPPPPPPKKEPP...Y.Y.",
  "...PPPPPPPPPPPPPPPP..YYYYY",
  "...PdPMMMMMMMMMMPPP..YYYYY",
  "...PPMMMPPPPPPMMMPP..GgGgG",
  "....PPPPKKKKKKPPPP...GgGgG",
  ".....PPPPPPPPPPPP....GGGGG",
  "......NNNNNNNNNN.......G..",
  "...JJJJJNNNNNNJJJJJ....G..",
  "..JJJJJJJNNNNJJJJJJJ..G...",
  "..JJJJJJJJNNJJJJJJJJ.G....",
  "..JJjJJJJJJJJJJJJjJPPG....",
  "..PPJJJJJKJJJJJJJJJPP.....",
  "..PPJJJJJJJJJJJJJJJJ......",
  "...JJJJJJJKJJJJJJJJ.......",
  "...JJJJJJJJJJJJJJJJ.......",
  "...JJJJJJJJJJJJJJJJ.......",
  "....BBBBB....BBBBB........",
  "...KKKKKK...KKKKKK........",
];

// ---------- The Bags you can win: a paper bag with an "M" ----------
const BAG = [
  ".CCCCCCCCCC.",
  ".cccccccccc.",
  ".CCCCCCCCCC.",
  ".CCMCCCCMCC.",
  ".CCMMCCMMCC.",
  ".CCMCMMCMCC.",
  ".CCMCCCCMCC.",
  ".CCMCCCCMCC.",
  ".CCCCCCCCCC.",
  ".CCCCCCCCCC.",
  ".cccccccccc.",
];
export const BAGS: { key: string; name: string; color: number; bag: string; fold: string; m: string }[] = [
  { key: "common", name: "Common", color: 0x2f62b8, bag: "#c98a4a", fold: "#a86a32", m: "#f08a24" },
  { key: "rare", name: "Rare", color: 0x7a2a3a, bag: "#b9bec6", fold: "#8c939c", m: "#ecebe6" },
  { key: "epic", name: "Epic", color: 0x5b3a9a, bag: "#a8d43a", fold: "#7fa82a", m: "#ffe066" },
  { key: "legendary", name: "Legendary", color: 0x2f7a4a, bag: "#f3efe4", fold: "#c9c3b5", m: "#ffb21e" },
];

// ---------- Gear ----------
const SPEAR = ["TTTTTTTTTTTTTt"];   // the toothpick spear, held in the hand
const PICK = ["TTTTTTTTt"];         // a thrown toothpick
// The fridge magnet (a little horseshoe magnet with steel tips).
const MAGNET = [
  ".RRRRR.",
  "RRRRRRR",
  "RR...RR",
  "RR...RR",
  "RR...RR",
  "GG...GG",
  "GG...GG",
];
// Rubber-band hook: a steel hook hanging from a loop of rubber band.
const HOOK = [
  ".TTTT.....",
  "TT..TT....",
  "TT..TT....",
  ".TTTT.....",
  "..GG......",
  "..GG......",
  "..GG....GG",
  "..GG....GG",
  "..GGG..GGG",
  "...GGGGGG.",
  "....GGGG..",
];
// Matchstick flamethrower: a lit match.
const MATCH = [
  "....YY....",
  "...YYYY...",
  "...YOOY...",
  "..YOOOOY..",
  "..YORROY..",
  "...ORRO...",
  "...MMMM...",
  "...MMMM...",
  "....WW....",
  "....WW....",
  "....WW....",
  "....WW....",
];
// A Munchies coin, a tick for "yours", and a little sparkle.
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

// A little apron, drawn once per colour (for the menu and the shop). A = apron, a = hem, P = pocket, S = straps and ties.
const APRON = [
  "....SSSS....",
  "...S....S...",
  "...S....S...",
  "...AAAAAA...",
  "...AAAAAA...",
  "SS.AAAAAA.SS",
  ".SAAAAAAAAS.",
  ".AAAAAAAAAA.",
  ".AAAPPPPAAA.",
  ".AAAPPPPAAA.",
  ".AAAAAAAAAA.",
  ".AAAAAAAAAA.",
  ".aaaaaaaaaa.",
];
// A padlock, for things whose level you have not reached yet.
const LOCK = [
  ".GGG.",
  "G...G",
  "G...G",
  "YYYYY",
  "YYkYY",
  "YYYYY",
];
// Darker (f below 1) or lighter (f above 1) version of a colour, as "#rrggbb".
function tone(n: number, f: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(f <= 1 ? v * f : v + (255 - v) * (f - 1))));
  return "#" + ((c((n >> 16) & 255) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, "0");
}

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
  chefTextures(scene, 0x7a4a26); // brown apron to start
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
  pixelTexture(scene, "boss", POTATO_CHEF, {
    H: "#f3efe4", h: "#c9c3b5", P: "#c58a4a", d: "#8a5a2a", E: "#ffffff", K: "#14121a", M: "#3a2318",
    N: "#c0392b", J: "#f3efe4", j: "#c9c3b5", B: "#2a2730", Y: "#ffd23f", G: "#9aa0a8", g: "#6c7680",
  });
  BAGS.forEach(b => pixelTexture(scene, "bag_" + b.key, BAG, { C: b.bag, c: b.fold, M: b.m }));
  pixelTexture(scene, "bagMystery", BAG, { C: "#c98a4a", c: "#a86a32", M: "#c98a4a" });

  pixelTexture(scene, "spool", spoolRows(), { W: "#c99355", w: "#a86a32", N: "#7a4a26", T: "#3f6fc0", t: "#2f55a0", H: "#1d1a22" });
  pixelTexture(scene, "dust", [".D.", "DDD", ".D."], { D: "#fbf7ee" }, false, 2);

  // Gear, and the small pictures the menu and the shop share.
  pixelTexture(scene, "spear", SPEAR, { T: "#e8d3a0", t: "#b99a5a" });
  pixelTexture(scene, "pick", PICK, { T: "#e8d3a0", t: "#b99a5a" }, false, 2);
  pixelTexture(scene, "magnet", MAGNET, { R: "#d2322a", G: "#cfd5dd" });
  pixelTexture(scene, "hookIcon", HOOK, { G: "#cfd5dd", T: "#d9b377" });
  pixelTexture(scene, "matchIcon", MATCH, { Y: "#ffe066", O: "#ff9b21", R: "#e8452c", M: "#b02a1f", W: "#e8d3a0" });
  pixelTexture(scene, "heartFoil", HEART, { R: "#cfd5dd" }, false, 2); // the extra heart that tin-foil armour gives
  pixelTexture(scene, "coin", COIN, { Y: "#ffd23f", m: "#b9770e" }, false, 2);
  pixelTexture(scene, "tick", TICK, { G: "#6fcf4a" }, false, 2);
  pixelTexture(scene, "glint", GLINT, { W: "#ffffff" }, false, 2);
  APRONS.forEach((a, i) => pixelTexture(scene, "menuApron" + i, APRON,
    { A: tone(a.color, 1), a: tone(a.color, 0.72), P: tone(a.color, 0.78), S: tone(a.color, 1.35) }, false, 2));
  pixelTexture(scene, "menuLock", LOCK, { G: "#c9c3b5", Y: "#ffd23f", k: "#14121a" }, false, 2);

  if (!scene.anims.exists("antWalk")) {
    scene.anims.create({ key: "antWalk", frames: [{ key: "antA" }, { key: "antB" }], frameRate: 8, repeat: -1 });
    scene.anims.create({ key: "flyBuzz", frames: [{ key: "flyA" }, { key: "flyB" }], frameRate: 16, repeat: -1 });
    scene.anims.create({ key: "flame", frames: [{ key: "flameA" }, { key: "flameB" }], frameRate: 7, repeat: -1 });
  }
}

/**
 * Draws a flat pixel-art block: colour, a lighter top strip, a dark outline and a soft shadow.
 * Used for counters, boxes, signs and the kitchen pieces behind.
 */
export function paperBox(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number, shadow = true) {
  if (shadow) { g.fillStyle(0x000000, 0.3); g.fillRect(x + 4, y + 5, w, h); }
  g.fillStyle(0x14121a, 1); g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle(color, 1); g.fillRect(x, y, w, h);
  g.fillStyle(0xffffff, 0.16); g.fillRect(x, y, w, Math.min(4, h));
  g.fillStyle(0x000000, 0.16); g.fillRect(x, y + h - Math.min(4, h), w, Math.min(4, h));
}

/** A tile of purple kitchen bricks, used to fill the back wall. */
export function brickTile(scene: Phaser.Scene) {
  if (scene.textures.exists("bricks")) return;
  const t = scene.textures.createCanvas("bricks", 64, 32);
  if (!t) return;
  const c = t.getContext();
  c.fillStyle = "#1a1530"; c.fillRect(0, 0, 64, 32);                   // mortar
  const brick = (x: number, y: number, w: number) => {
    c.fillStyle = "#3a2f63"; c.fillRect(x + 1, y + 1, w - 2, 14);
    c.fillStyle = "#4a3d7a"; c.fillRect(x + 1, y + 1, w - 2, 3);        // light top edge
    c.fillStyle = "#2e2550"; c.fillRect(x + 1, y + 12, w - 2, 3);       // dark bottom edge
  };
  brick(0, 0, 32); brick(32, 0, 32); brick(-16, 16, 32); brick(16, 16, 32); brick(48, 16, 32);
  t.refresh();
}
