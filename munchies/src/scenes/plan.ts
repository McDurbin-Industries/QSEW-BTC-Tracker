// The plan of the kitchen: how long it is, where the floor, the pits and the furniture are, and how the furniture is
// painted. The flat kitchen (Level.ts), the 3D kitchen (Kitchen3D.ts) and the physics all read the same numbers from here,
// so what you see and what you bump into can never disagree.

import { inkBox, type Painter } from "../art";
import type { BagKey } from "../save";

export const GROUND = 292;      // height of the kitchen floor on screen
export const WORLD = 3600;             // length of the kitchen

// Scenery behind the floor.
export const BELT_Y = 238, BELT_SPEED = 20, BELT_GAP = 150, BELT_FROM = -330, BELT_LOOP = 3600; // the conveyor belt and what rides on it
export const BELT_TILE = 460;          // the belt's picture repeats every so many pixels (studs every 10, rollers every 20)
export const LAMP_GAP = 300;
export const FAR = 0.35, NEAR = 0.7;   // how fast the wall + lamps, and the belt, move compared with the floor (1 = same speed)
export const CHUNK = 1000;             // the painted kitchen is cut into pictures this wide (cuts fall where nothing see-through crosses)
// The view may run a little past both ends of the kitchen, so Fries Guy is not squeezed against the screen edge
// (and under your thumb) at the start, and the fryer is not under the Jump and Shoot buttons at the finish.
// The kitchen simply carries on there: more wall, floor and belt, with a tall walk-in fridge blocking the way.
export const RUNOFF_L = 400, RUNOFF_R = 460, FRIDGE_W = 120;

// Stretches of floor with pits between them. Fall in a pit and you lose a heart.
export const FLOORS: [number, number][] = [[0, 900], [980, 1900], [1990, 2900], [2980, WORLD]];
export const GOAL_X = 3420;            // the deep fryer

export type Thing = { x: number; w: number; h: number; y?: number; shelf?: boolean; kind?: string };
// Things standing in the kitchen that you can climb on. "shelf" ones hang on the wall and can be jumped up through from below.
export const THINGS: Thing[] = [
  { x: 330, w: 56, h: 78, kind: "boxes" },                        // stacked cardboard boxes of potatoes
  { x: 600, w: 40, h: 44, kind: "bin" },                          // the rubbish bin
  { x: 1150, w: 96, h: 34, kind: "prep" },                        // a low steel prep fridge
  { x: 1168, w: 62, h: 28, y: GROUND - 34 - 28, kind: "crate" },  // a bread crate left on top of it
  { x: 1420, w: 48, h: 70, kind: "fridge" },                      // an upright fridge
  { x: 1600, w: 120, h: 10, y: 216, shelf: true },                // steel wall shelf
  { x: 2150, w: 96, h: 60, kind: "range" },                       // the cooker
  { x: 2350, w: 110, h: 10, y: 212, shelf: true },                // steel wall shelf
  { x: 2600, w: 140, h: 12, kind: "pallet" },                     // a wooden pallet
  { x: 2760, w: 60, h: 64, kind: "sacks" },                       // sacks of flour
  { x: 3160, w: 70, h: 40, kind: "freezer" },                     // a chest freezer
];

export const DRIPS = [940, 1520, 2470, 3060]; // greasy pipes above

// What rides the belt, in the order the team's page shows it: a potato, a bag, a basket of fries. Then round again.
export const BELT_BAGS: BagKey[] = ["common", "common", "rare", "common", "epic", "common", "rare", "legendary"];

/**
 * A stand-in for Phaser's drawing tool that paints onto a plain picture instead of the live screen.
 * The scenery that never moves is painted once with this, so a phone does not have to redraw
 * hundreds of rectangles sixty (or 120) times a second.
 */
export class Pen implements Painter {
  constructor(private ctx: CanvasRenderingContext2D, private ox = 0) {}
  fillStyle(color: number, alpha = 1) {
    this.ctx.fillStyle = `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;
    return this;
  }
  fillRect(x: number, y: number, w: number, h: number) { this.ctx.fillRect(x - this.ox, y, w, h); return this; }
  /** A filled shape through the given corners: x0, y0, x1, y1, ... */
  fillShape(...p: number[]) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(p[0] - this.ox, p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] - this.ox, p[i + 1]);
    c.closePath();
    c.fill();
    return this;
  }
}

export const INK = 0x06030a;           // the black line round things
export const STEEL = 0xaeb7c4, STEEL_LIGHT = 0xe6ebf2, STEEL_DARK = 0x8690a0, STEEL_DEEP = 0x5a6478;

/** One of the things you can climb on, drawn so it reads as what it is. Everything stays inside its own outline. */
export function paintThing(pen: Pen, t: Thing) {
  const x = t.x, y = t.y ?? GROUND - t.h, w = t.w, h = t.h;
  if (t.shelf) {                                                       // a steel shelf on two brackets
    pen.fillStyle(STEEL_DEEP).fillShape(x + 12, y + h, x + 22, y + h, x + 12, y + h + 12).fillShape(x + w - 12, y + h, x + w - 22, y + h, x + w - 12, y + h + 12);
    pen.fillStyle(INK).fillRect(x + 11, y + h, 1, 13).fillRect(x + w - 12, y + h, 1, 13);
    inkBox(pen, x, y, w, h, STEEL, STEEL_LIGHT, STEEL_DARK);
    pen.fillStyle(STEEL_DARK).fillRect(x + 1, y + 5, w - 2, 1);
    return;
  }
  switch (t.kind) {
    case "boxes":      // three cardboard boxes of potatoes
      for (let i = 0; i < 3; i++) {
        const by = y + i * 26;
        inkBox(pen, x, by, w, 26, 0xb98a52, 0xd3a66c, 0x8f6a3c);
        pen.fillStyle(0xe4cf9a).fillRect(x + 20 + (i % 2) * 8, by + 1, 7, 24);                    // packing tape
        pen.fillStyle(0x8f6a3c).fillRect(x + 4, by + 16, 11, 1).fillRect(x + 4, by + 19, 8, 1);   // printing
        pen.fillStyle(0x6b4a26).fillRect(x + 41, by + 8, 9, 7).fillRect(x + 42, by + 7, 7, 9);    // a potato stamped on the side
        pen.fillStyle(0xb98a52).fillRect(x + 44, by + 10, 1, 1).fillRect(x + 47, by + 12, 1, 1);
      }
      break;
    case "bin":        // the rubbish bin, lid on
      inkBox(pen, x + 2, y + 7, w - 4, h - 7, 0x6c7686, 0x8f9bb0, 0x4a5262);
      for (let i = 0; i < 4; i++) pen.fillStyle(0x596273).fillRect(x + 8 + i * 8, y + 11, 2, h - 15);
      inkBox(pen, x, y, w, 8, 0x4a5262, 0x6c7686, 0x3d4558);
      pen.fillStyle(INK).fillRect(x + 14, y + 2, 12, 3);
      pen.fillStyle(0x8f9bb0).fillRect(x + 15, y + 3, 10, 1);
      pen.fillStyle(0x6fcf4a).fillRect(x + 5, y + 8, 4, 3).fillRect(x + 6, y + 11, 2, 5).fillRect(x + 30, y + 8, 3, 2); // something green got out
      break;
    case "prep":       // a low steel fridge with a worktop
      inkBox(pen, x, y, w, h, STEEL, STEEL_LIGHT, STEEL_DARK);
      pen.fillStyle(STEEL_LIGHT).fillRect(x + 1, y + 1, w - 2, 4);
      pen.fillStyle(INK).fillRect(x + 1, y + 5, w - 2, 1).fillRect(x + 47, y + 6, 1, h - 12);
      pen.fillStyle(STEEL_DEEP).fillRect(x + 40, y + 10, 3, 11).fillRect(x + 52, y + 10, 3, 11);  // door handles
      pen.fillStyle(0x3d4558).fillRect(x + 1, y + h - 6, w - 2, 5);
      for (let i = 0; i < 5; i++) pen.fillStyle(INK).fillRect(x + 66 + i * 5, y + h - 5, 3, 3);   // vent
      break;
    case "crate":      // a plastic bread crate
      inkBox(pen, x, y, w, h, 0xf4b200, 0xffd23f, 0xb97a00);
      pen.fillStyle(0xb97a00).fillRect(x + 1, y + 6, w - 2, 1);
      for (let i = 0; i < 9; i++) pen.fillStyle(0x7a5200).fillRect(x + 5 + i * 6, y + 10, 3, 11); // slots
      pen.fillStyle(0x7a5200).fillRect(x + 24, y + 2, 14, 3);                                      // hand hole
      break;
    case "fridge":     // an upright fridge: freezer door above, fridge door below
      inkBox(pen, x, y, w, h, STEEL, STEEL_LIGHT, STEEL_DARK);
      pen.fillStyle(0xffffff, 0.25).fillRect(x + 1, y + 2, 2, h - 9);
      pen.fillStyle(INK).fillRect(x + 1, y + 22, w - 2, 1);
      pen.fillStyle(STEEL_DEEP).fillRect(x + 6, y + 7, 3, 10).fillRect(x + 6, y + 28, 3, 22);
      pen.fillStyle(INK).fillRect(x + 29, y + 5, 13, 7);
      pen.fillStyle(0x6fcf4a).fillRect(x + 31, y + 7, 5, 3);
      pen.fillStyle(0xfdd204).fillRect(x + 28, y + 31, 9, 9);                                      // a note stuck on the door
      pen.fillStyle(0xcf0000).fillRect(x + 31, y + 30, 3, 2);
      pen.fillStyle(0x3d4558).fillRect(x + 1, y + h - 7, w - 2, 6);
      break;
    case "range":      // the cooker: black grates on top, a row of knobs, the oven door
      inkBox(pen, x, y + 4, w, h - 4, STEEL_DARK, STEEL, STEEL_DEEP);
      pen.fillStyle(INK).fillRect(x, y, w, 5);
      for (let i = 0; i < 4; i++) pen.fillStyle(0x2a2730).fillRect(x + 4 + i * 23, y + 1, 19, 3);
      for (let i = 0; i < 5; i++) { pen.fillStyle(INK).fillRect(x + 9 + i * 18, y + 8, 6, 6); pen.fillStyle(0xe8322a).fillRect(x + 11 + i * 18, y + 9, 2, 2); }
      inkBox(pen, x + 8, y + 18, w - 16, 32, STEEL_DEEP, STEEL_DARK, 0x3d4558);
      pen.fillStyle(STEEL_LIGHT).fillRect(x + 14, y + 21, w - 28, 2);                              // handle
      pen.fillStyle(INK).fillRect(x + 16, y + 27, w - 32, 17);
      pen.fillStyle(0x4a1c0a).fillRect(x + 17, y + 28, w - 34, 15);
      pen.fillStyle(0xff9b21).fillRect(x + 20, y + 38, w - 40, 4);                                 // the oven is on
      pen.fillStyle(0xffe066).fillRect(x + 28, y + 39, 10, 2).fillRect(x + 54, y + 39, 8, 2);
      pen.fillStyle(INK).fillRect(x + 4, y + h - 3, 8, 3).fillRect(x + w - 12, y + h - 3, 8, 3);   // feet
      break;
    case "pallet":     // a wooden pallet
      pen.fillStyle(0x07050f).fillRect(x, y + 3, w, 6);
      [0, 62, 124].forEach(k => inkBox(pen, x + k, y + 3, 16, 6, 0x8f6a3c, 0xa67a46, 0x6b4a26));
      inkBox(pen, x, y, w, 4, 0xb98a52, 0xd3a66c, 0x8f6a3c);
      for (let i = 1; i < 5; i++) pen.fillStyle(INK).fillRect(x + i * 28, y + 1, 1, 2);
      inkBox(pen, x, y + 8, w, 4, 0xa67a46, 0xb98a52, 0x6b4a26);
      break;
    case "sacks":      // three fat sacks of flour, one on another
      for (let i = 0; i < 3; i++) {
        const by = y + i * 21, hh = i === 2 ? 22 : 21;
        pen.fillStyle(INK).fillRect(x + 2, by, w - 4, hh).fillRect(x, by + 3, w, hh - 6).fillRect(x + 1, by + 1, w - 2, hh - 2);
        pen.fillStyle(0xcdb98b).fillRect(x + 3, by + 1, w - 6, hh - 2).fillRect(x + 1, by + 4, w - 2, hh - 8).fillRect(x + 2, by + 2, w - 4, hh - 4);
        pen.fillStyle(0xe6d7ae).fillRect(x + 4, by + 2, w - 8, 2);                                  // the light on its top
        pen.fillStyle(0xa89466).fillRect(x + 3, by + hh - 4, w - 6, 2);                             // its shadowed belly
        for (let j = 5; j < hh - 5; j += 3) pen.fillStyle(0x7d6c44).fillRect(x + 6, by + j, 1, 2).fillRect(x + w - 7, by + j, 1, 2); // stitched ends
        pen.fillStyle(0x3f6fc0).fillRect(x + 19, by + 7, 22, 3);                                    // the mill's blue band
        pen.fillStyle(0x7d6c44).fillRect(x + 23, by + 12, 14, 1).fillRect(x + 26, by + 14, 8, 1);   // small print
      }
      break;
    case "freezer":    // a chest freezer: lid, handle, grille
      inkBox(pen, x, y + 8, w, h - 8, 0xdfe3ea, 0xffffff, 0xaeb7c4);
      inkBox(pen, x, y, w, 10, 0xc9d3de, 0xf2f5f9, 0x8f9bb0);                                       // the lid
      pen.fillStyle(INK).fillRect(x + 25, y + 11, 20, 4);
      pen.fillStyle(STEEL_DEEP).fillRect(x + 26, y + 12, 18, 2);                                    // handle
      pen.fillStyle(0xffffff, 0.5).fillRect(x + 2, y + 10, 2, h - 16);
      pen.fillStyle(INK).fillRect(x + 44, y + 22, 20, 12);
      for (let i = 0; i < 5; i++) pen.fillStyle(0x8690a0).fillRect(x + 45, y + 23 + i * 2, 18, 1);  // grille
      pen.fillStyle(0x2bb3e4).fillRect(x + 8, y + 19, 12, 6);                                       // the maker's plate
      pen.fillStyle(0xffffff).fillRect(x + 10, y + 21, 8, 1);
      pen.fillStyle(0xe8322a).fillRect(x + 8, y + 29, 3, 3);                                        // "on" light
      pen.fillStyle(0x3d4558).fillRect(x + 1, y + h - 4, w - 2, 3);
      break;
  }
}
