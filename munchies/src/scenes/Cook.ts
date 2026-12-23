// Cooking: your crumbs go in the bottle-cap pan over the birthday candle.
// A heat needle swings across the bar. Tap (anywhere on the picture) when it is in the golden zone. Three flips make the dish.
// At low levels the golden zone is thin and the needle is fast, so food burns easily. It gets kinder as you level up.
//
// Made for a phone: everything that matters sits inside the 540 x 360 safe area (see view.ts), the letters are big,
// and the whole screen is the Flip button. Wider screens just show more kitchen wall on both sides.

import Phaser from "phaser";
import { uiCamera, H } from "../view";
import { markScene, isTouch, vibrate } from "../shell";
import { text, arcade, button, CREAM, YELLOW } from "../ui";
import { paperBox, brickTile, wornChef, FRIES } from "../art";
import { wasTapped, clearAll } from "../input";
import { load, levelOf } from "../save";
import { LIVES } from "../gear";
import type { Result } from "./Level";

const FLIPS = 3;
const OPEN_AFTER = 400;                                     // ms before a tap counts, so the touch that ended the mission can't flip by accident
const BAR_X = 222, BAR_Y = 104, BAR_W = 300, BAR_H = 40;    // the heat bar
const STOVE_X = 108;                                        // middle of the stove picture
const COUNTER_Y = 340;                                      // top of the steel counter the stove stands on
const RAW_BLUE = "#9fc3e8", BURNT_RED = "#f0906c";

export interface Dish extends Result { flips: number[]; burnt: number; raw: number; score: number; }

export function zoneFor(level: number) {
  const width = Math.min(0.34, 0.12 + 0.03 * (level - 1)); // share of the bar that counts as golden
  const speed = Math.max(0.55, 0.95 - 0.05 * (level - 1)); // needle trips across the bar per second
  return { width, speed, center: 0.62 };                   // golden sits a bit past the middle: easy to overshoot into burnt
}

export class Cook extends Phaser.Scene {
  constructor() { super("cook"); }

  private r!: Result;
  private flips: number[] = [];
  private labels: string[] = [];
  private needle!: Phaser.GameObjects.Container;
  private marks!: Phaser.GameObjects.Graphics;
  private pos = 0;
  private dir = 1;
  private zone = zoneFor(1);
  private food: Phaser.GameObjects.Image[] = [];
  private counter!: Phaser.GameObjects.Text;
  private chips!: Phaser.GameObjects.Graphics;
  private chipText: Phaser.GameObjects.Text[] = [];
  private done = false;
  private age = 0; // ms since this screen opened. (Counted here because the scene's own clock is stale inside create.)

  init(r: Result) { this.r = r; }

  create() {
    markScene("cook");
    uiCamera(this);
    clearAll();
    this.flips = []; this.labels = []; this.pos = 0; this.dir = 1; this.done = false; this.food = []; this.chipText = []; this.age = 0;
    this.zone = zoneFor(levelOf(load().xp));
    this.cameras.main.setBackgroundColor("#0b0916");

    this.drawKitchen();
    this.drawStove();

    arcade(this, 270, 8, "COOK IT!", 24, YELLOW, "center");

    if (!this.r.crumbs) {
      // Nothing to cook: say so, and go straight to Potato Chef.
      arcade(this, BAR_X + BAR_W / 2, 128, "NOTHING\nTO COOK!", 24, BURNT_RED, "center");
      text(this, BAR_X + BAR_W / 2, 214, "Potato Chef is waiting...", 16, CREAM, "center");
      this.done = true;
      this.time.delayedCall(1300, () => this.serve());
      return;
    }

    text(this, 270, 46, isTouch() ? "Tap when the needle is in the gold" : "Press Space (or click) when the needle is in the gold", 16, CREAM, "center").setWordWrapWidth(500);
    this.drawHeatBar();

    this.counter = arcade(this, BAR_X, 182, "FLIPS 0/" + FLIPS, 16, CREAM);
    this.chips = this.add.graphics();
    for (let i = 0; i < FLIPS; i++) this.chipText.push(arcade(this, BAR_X + i * 102 + 48, 218, "", 12, CREAM, "center").setStroke("#14121a", 0));
    this.drawChips();

    // The big button is the obvious thing to press, but the whole picture works: a press anywhere flips,
    // and it flips the moment the finger lands (not when it lifts), because this is a timing game.
    button(this, BAR_X + BAR_W / 2, 300, BAR_W, 64, "Flip!", () => { /* the press-anywhere handler below does the flip */ }, undefined, 24);
    this.input.on("pointerdown", () => this.tryFlip());
  }

  // ---------- Drawing ----------

  /** The back wall (purple kitchen bricks), the steel counter, and a hanging red lamp over the stove. */
  private drawKitchen() {
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricks").setOrigin(0, 0); // from -270 to 810: covers the widest screen
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.42); g.fillRect(-270, 0, 1080, H);        // dim the wall so the letters stand out
    paperBox(g, -280, COUNTER_Y, 1100, 30, 0x8c96a0, false);          // steel counter top, right across
    this.lamp(g, STOVE_X, 0.13);

    // Only seen on wide screens (these sit outside the 540-wide safe area):
    // another lamp, Fries Guy watching his crumbs cook, and paper bags waiting on the counter.
    this.lamp(g, -124, 0.1);
    this.add.image(-96, COUNTER_Y + 6, wornChef(this, load().apron).stand).setOrigin(0.5, FRIES.oy);
    this.add.image(612, COUNTER_Y + 6, "bagMystery").setOrigin(0.5, 1);
    this.add.image(668, COUNTER_Y + 6, "bagMystery").setOrigin(0.5, 1);
    this.add.image(640, COUNTER_Y - 30, "bagMystery").setOrigin(0.5, 1);
  }

  private lamp(g: Phaser.GameObjects.Graphics, x: number, glow: number) {
    g.fillStyle(0x14121a, 1); g.fillRect(x - 1, 0, 2, 20);            // cord
    paperBox(g, x - 22, 20, 44, 14, 0xd2322a, false);                 // red shade
    g.fillStyle(0xffe08a, glow);                                      // soft cone of light
    g.fillTriangle(x - 20, 34, x + 20, 34, x + 80, COUNTER_Y); g.fillTriangle(x - 20, 34, x - 80, COUNTER_Y, x + 80, COUNTER_Y);
  }

  /** The little stove: a saucer, a birthday candle, and a bottle cap held over the flame on two toothpicks. */
  private drawStove() {
    const x = STOVE_X;
    text(this, x, 72, this.r.crumbs ? `${this.r.crumbs} of ${this.r.crumbsTotal} crumbs` : "No crumbs at all...", 16, CREAM, "center");

    const g = this.add.graphics();
    paperBox(g, x - 80, COUNTER_Y - 14, 160, 12, 0xe8e4dc);           // saucer
    paperBox(g, x - 52, 214, 5, COUNTER_Y - 14 - 214, 0xe8d3a0, false); // the stand: two toothpicks, so the cap does not float
    paperBox(g, x + 47, 214, 5, COUNTER_Y - 14 - 214, 0xe8d3a0, false);
    paperBox(g, x - 7, 248, 14, COUNTER_Y - 14 - 248, 0xf6a6c8, false); // birthday candle
    g.fillStyle(0xffffff, 0.8); for (let y = 256; y < COUNTER_Y - 20; y += 16) g.fillRect(x - 7, y, 14, 5);
    g.fillStyle(0x14121a, 1); g.fillRect(x - 1, 241, 2, 6);           // wick
    this.add.sprite(x, 229, "flameA").play("flame").setScale(1.3);

    const cap = this.add.graphics();                                  // drawn after the flame, so the flame licks the cap from below
    paperBox(cap, x - 59, 196, 118, 18, 0xc7c9cf);                    // bottle cap, used as the pan
    cap.fillStyle(0x9aa0a8, 1); for (let cx = x - 55; cx < x + 57; cx += 8) cap.fillRect(cx, 210, 4, 4); // the cap's crimped edge

    // Your crumbs in the pan (up to 12 shown), in tidy rows.
    const kinds = ["crumb", "cheese", "cereal"];
    const n = Math.max(0, Math.min(this.r.crumbs, 12));
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 7), inRow = Math.min(7, n - row * 7);
      const im = this.add.image(x - (inRow - 1) * 7.5 + (i % 7) * 15, 190 - row * 10, kinds[i % 3]).setScale(0.6);
      this.food.push(im);
    }
  }

  /** The heat bar: raw (left), golden (the target), burnt (right), with the swinging needle. */
  private drawHeatBar() {
    const g = this.add.graphics();
    const zx = BAR_X + BAR_W * (this.zone.center - this.zone.width / 2), zw = BAR_W * this.zone.width;
    paperBox(g, BAR_X, BAR_Y, BAR_W, BAR_H, 0x6f8aa8);
    g.fillStyle(0xffd23f, 1); g.fillRect(zx, BAR_Y, zw, BAR_H);
    g.fillStyle(0xffffff, 0.35); g.fillRect(zx, BAR_Y, zw, 5);         // a shine on the gold, so the target catches the eye
    g.fillStyle(0x4a2a24, 1); g.fillRect(zx + zw, BAR_Y, BAR_X + BAR_W - zx - zw, BAR_H);
    g.fillStyle(0x14121a, 1); g.fillRect(zx - 2, BAR_Y, 2, BAR_H); g.fillRect(zx + zw, BAR_Y, 2, BAR_H);
    arcade(this, BAR_X + 2, BAR_Y + BAR_H + 10, "RAW", 12, RAW_BLUE);
    arcade(this, Math.min(zx + zw / 2, BAR_X + BAR_W - 110), BAR_Y + BAR_H + 10, "GOLDEN", 12, YELLOW, "center"); // kept clear of the word BURNT
    arcade(this, BAR_X + BAR_W - 2, BAR_Y + BAR_H + 10, "BURNT", 12, BURNT_RED, "right");

    this.marks = this.add.graphics(); // where each flip landed

    // A thick needle with a head, easy to follow with the eye.
    const n = this.add.graphics();
    n.fillStyle(0x14121a, 1); n.fillRect(-6, -BAR_H / 2 - 8, 12, BAR_H + 13); n.fillRect(-11, -BAR_H / 2 - 16, 22, 12);
    n.fillStyle(0xf4efe6, 1); n.fillRect(-4, -BAR_H / 2 - 6, 8, BAR_H + 9); n.fillRect(-9, -BAR_H / 2 - 14, 18, 8);
    this.needle = this.add.container(BAR_X, BAR_Y + BAR_H / 2, [n]);
  }

  /** Three slots under the bar: each fills with the result of one flip. */
  private drawChips() {
    const g = this.chips;
    g.clear();
    for (let i = 0; i < FLIPS; i++) {
      const x = BAR_X + i * 102, y = 210, w = 96, h = 28;
      const label = this.labels[i];
      const fill = !label ? 0x1f1838 : label === "Golden!" ? 0xffd23f : label === "Burnt!" ? 0x4a2a24 : 0x6f8aa8;
      g.fillStyle(0x14121a, 1); g.fillRect(x - 2, y - 2, w + 4, h + 4);
      g.fillStyle(fill, 1); g.fillRect(x, y, w, h);
      g.fillStyle(0xffffff, label ? 0.2 : 0.06); g.fillRect(x, y, w, 4);
      this.chipText[i]
        .setText(label ? label.replace("!", "").toUpperCase() : String(i + 1))
        .setColor(!label ? "#6a5f95" : label === "Burnt!" ? BURNT_RED : "#14121a");
    }
  }

  // ---------- Playing ----------

  update(_t: number, delta: number) {
    this.age += delta;
    const jump = wasTapped("jump"), shoot = wasTapped("shoot"); // read both, so neither is left over for the next screen
    if (this.done) return;
    this.pos += this.dir * this.zone.speed * (delta / 1000);
    if (this.pos >= 1) { this.pos = 1; this.dir = -1; }
    if (this.pos <= 0) { this.pos = 0; this.dir = 1; }
    this.needle.x = BAR_X + this.pos * BAR_W;
    if (jump || shoot) this.tryFlip();
  }

  private tryFlip() {
    if (this.done || this.age < OPEN_AFTER) return;
    this.flip();
  }

  private flip() {
    if (this.done) return;
    const { center, width } = this.zone, half = width / 2, off = this.pos - center;
    let q: number, label: string;
    if (Math.abs(off) <= half) { q = Math.round(100 - (Math.abs(off) / half) * 20); label = "Golden!"; }  // 80 to 100
    else if (off > 0) { q = Math.round(Math.max(0, 60 * (1 - (off - half) / (1 - center - half)))); label = "Burnt!"; }
    else { q = Math.round(Math.max(0, 60 * (1 - (-off - half) / (center - half)))); label = "Raw!"; }
    this.flips.push(q); this.labels.push(label);
    vibrate(10);

    // The food shows how it went: browner when burnt, paler when raw.
    const tint = label === "Burnt!" ? 0x6a4a3a : label === "Raw!" ? 0xffffff : 0xffe2a8;
    this.food.forEach(f => { f.setTint(tint); this.tweens.add({ targets: f, y: f.y - 14, duration: 140, yoyo: true, ease: "Quad.easeOut" }); });

    // A mark stays on the bar where the needle was, and the result pops up above it.
    const nx = this.needle.x;
    this.marks.fillStyle(0x14121a, 1); this.marks.fillRect(nx - 2, BAR_Y, 4, BAR_H);
    this.marks.fillStyle(0xf4efe6, 1); this.marks.fillRect(nx - 1, BAR_Y + 2, 2, BAR_H - 4);
    const color = label === "Golden!" ? YELLOW : label === "Burnt!" ? BURNT_RED : RAW_BLUE;
    const t = arcade(this, Phaser.Math.Clamp(nx, BAR_X + 58, BAR_X + BAR_W - 58), BAR_Y - 36, label.toUpperCase(), 16, color, "center");
    this.tweens.add({ targets: t, alpha: 0, delay: 520, duration: 320, onComplete: () => t.destroy() }); // stays put (no drifting into the line above), then fades

    this.counter.setText(`FLIPS ${this.flips.length}/${FLIPS}`);
    this.drawChips();
    if (this.flips.length >= FLIPS) { this.done = true; this.time.delayedCall(900, () => this.serve()); }
  }

  private serve() {
    const avg = this.flips.length ? this.flips.reduce((a, b) => a + b, 0) / this.flips.length : 0;
    const crumbPct = this.r.crumbsTotal ? this.r.crumbs / this.r.crumbsTotal : 0;
    // How unhurt you are: the hearts you still have, counting whole spare lives, out of all you started with.
    const perLife = this.r.heartsMax || 1;
    const heartPct = Math.max(0, Math.min(1, (((this.r.lives ?? LIVES) - 1) * perLife + this.r.hearts) / (LIVES * perLife)));
    // The dish score out of 100: how well it was cooked counts most, then how many crumbs you brought, then how unhurt you are.
    const score = this.r.crumbs ? Math.max(0, Math.min(100, Math.round(0.55 * avg + 35 * Math.min(1, crumbPct) + 10 * heartPct))) : 0;
    const dish: Dish = { ...this.r, flips: this.flips, burnt: this.labels.filter(l => l === "Burnt!").length, raw: this.labels.filter(l => l === "Raw!").length, score };
    this.scene.start("verdict", dish);
  }
}
