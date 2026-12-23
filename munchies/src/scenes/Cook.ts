// Cooking: your crumbs go in the bottle-cap pan over the birthday candle.
// A heat needle swings across the bar. Press Flip when it is in the golden zone. Three flips make the dish.
// At low levels the golden zone is thin and the needle is fast, so food burns easily. It gets kinder as you level up.

import Phaser from "phaser";
import { W, text, button } from "../ui";
import { paperBox } from "../art";
import { wasTapped, clearAll } from "../input";
import { load, levelOf } from "../save";
import type { Result } from "./Level";

const FLIPS = 3;
const BAR_X = 250, BAR_Y = 150, BAR_W = 340, BAR_H = 30;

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
  private needle!: Phaser.GameObjects.Rectangle;
  private pos = 0;
  private dir = 1;
  private zone = zoneFor(1);
  private food: Phaser.GameObjects.Image[] = [];
  private info!: Phaser.GameObjects.Text;
  private done = false;

  init(r: Result) { this.r = r; }

  create() {
    clearAll();
    this.flips = []; this.labels = []; this.pos = 0; this.dir = 1; this.done = false; this.food = [];
    this.zone = zoneFor(levelOf(load().xp));
    this.cameras.main.setBackgroundColor("#e9dcc4");
    const g = this.add.graphics();

    // The little stove: a saucer, a birthday candle and a bottle cap on top.
    paperBox(g, 40, 300, 180, 16, 0xfbf7ee);
    paperBox(g, 122, 214, 14, 86, 0xf6a6c8);
    g.fillStyle(0xffffff, 0.8); for (let y = 224; y < 296; y += 16) g.fillRect(122, y, 14, 5);
    this.add.sprite(129, 203, "flameA").play("flame");
    paperBox(g, 70, 168, 118, 18, 0xc7c9cf);
    g.fillStyle(0x9aa0a8, 1); for (let x = 74; x < 186; x += 8) g.fillRect(x, 182, 4, 4); // the cap's crimped edge

    // Your crumbs in the pan.
    const kinds = ["crumb", "cheese", "cereal"];
    const n = Math.max(0, Math.min(this.r.crumbs, 12));
    for (let i = 0; i < n; i++) {
      const im = this.add.image(84 + (i % 7) * 15, 162 - Math.floor(i / 7) * 10, kinds[i % 3]).setScale(0.6);
      this.food.push(im);
    }

    text(this, W / 2, 18, "Cook it!", 26, "#1d1a22", "center").setStroke("#fbf7ee", 5);
    text(this, BAR_X, 92, this.r.crumbs ? `You brought ${this.r.crumbs} of ${this.r.crumbsTotal} crumbs.` : "You brought no crumbs at all...", 13, "#1d1a22").setStroke("#fbf7ee", 4);
    text(this, BAR_X, 112, "Press Flip when the needle is in the golden zone.", 12, "#1d1a22").setStroke("#fbf7ee", 4);

    // The heat bar: raw (left), golden (the target), burnt (right).
    const zx = BAR_X + BAR_W * (this.zone.center - this.zone.width / 2), zw = BAR_W * this.zone.width;
    paperBox(g, BAR_X, BAR_Y, BAR_W, BAR_H, 0x8fa3b3);
    g.fillStyle(0xd9a514, 1); g.fillRect(zx, BAR_Y, zw, BAR_H);
    g.fillStyle(0x3a2622, 1); g.fillRect(zx + zw, BAR_Y, BAR_X + BAR_W - zx - zw, BAR_H);
    text(this, BAR_X + 6, BAR_Y + 34, "Raw", 11, "#1d1a22").setStroke("#fbf7ee", 3);
    text(this, zx + zw / 2, BAR_Y + 34, "Golden", 11, "#1d1a22", "center").setStroke("#fbf7ee", 3);
    text(this, BAR_X + BAR_W - 6, BAR_Y + 34, "Burnt", 11, "#1d1a22", "right").setStroke("#fbf7ee", 3);
    this.needle = this.add.rectangle(BAR_X, BAR_Y + BAR_H / 2, 6, BAR_H + 16, 0xfbf7ee).setStrokeStyle(2, 0x1d1a22);

    this.info = text(this, BAR_X, 214, "Flips: 0 / " + FLIPS, 15, "#1d1a22").setStroke("#fbf7ee", 4);
    button(this, BAR_X + BAR_W / 2, 296, 220, 50, "Flip!", () => this.flip());

    if (!this.r.crumbs) { this.done = true; this.time.delayedCall(1300, () => this.serve()); }
  }

  update(_t: number, delta: number) {
    if (this.done) return;
    this.pos += this.dir * this.zone.speed * (delta / 1000);
    if (this.pos >= 1) { this.pos = 1; this.dir = -1; }
    if (this.pos <= 0) { this.pos = 0; this.dir = 1; }
    this.needle.x = BAR_X + this.pos * BAR_W;
    if (wasTapped("jump") || wasTapped("shoot")) this.flip();
  }

  private flip() {
    if (this.done) return;
    const { center, width } = this.zone, half = width / 2, off = this.pos - center;
    let q: number, label: string;
    if (Math.abs(off) <= half) { q = Math.round(100 - (Math.abs(off) / half) * 20); label = "Golden!"; }  // 80 to 100
    else if (off > 0) { q = Math.round(Math.max(0, 60 * (1 - (off - half) / (1 - center - half)))); label = "Burnt!"; }
    else { q = Math.round(Math.max(0, 60 * (1 - (-off - half) / (center - half)))); label = "Raw!"; }
    this.flips.push(q); this.labels.push(label);

    // The food shows how it went: browner when burnt, paler when raw.
    const tint = label === "Burnt!" ? 0x6a4a3a : label === "Raw!" ? 0xffffff : 0xffe2a8;
    this.food.forEach(f => { f.setTint(tint); this.tweens.add({ targets: f, y: f.y - 14, duration: 140, yoyo: true, ease: "Quad.easeOut" }); });
    const t = text(this, this.needle.x, BAR_Y - 34, label, 18, label === "Golden!" ? "#d9a514" : label === "Burnt!" ? "#3a2622" : "#4a6a80", "center").setStroke("#fbf7ee", 5);
    this.tweens.add({ targets: t, y: t.y - 18, alpha: 0, delay: 350, duration: 500, onComplete: () => t.destroy() });

    this.info.setText(`Flips: ${this.flips.length} / ${FLIPS}   ` + this.labels.join(" "));
    if (this.flips.length >= FLIPS) { this.done = true; this.time.delayedCall(900, () => this.serve()); }
  }

  private serve() {
    const avg = this.flips.length ? this.flips.reduce((a, b) => a + b, 0) / this.flips.length : 0;
    const crumbPct = this.r.crumbsTotal ? this.r.crumbs / this.r.crumbsTotal : 0;
    const heartPct = this.r.heartsMax ? Math.min(1, this.r.hearts / this.r.heartsMax) : 0;
    // The dish score out of 100: how well it was cooked counts most, then how many crumbs you brought, then how unhurt you are.
    const score = this.r.crumbs ? Math.max(0, Math.min(100, Math.round(0.55 * avg + 35 * Math.min(1, crumbPct) + 10 * heartPct))) : 0;
    const dish: Dish = { ...this.r, flips: this.flips, burnt: this.labels.filter(l => l === "Burnt!").length, raw: this.labels.filter(l => l === "Raw!").length, score };
    this.scene.start("verdict", dish);
  }
}

