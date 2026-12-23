// Cooking: your crumbs go in the bottle-cap pan over the birthday candle.
// A heat needle swings across the bar. Press Flip when it is in the golden zone. Three flips make the dish.
// At low levels the golden zone is thin and the needle is fast, so food burns easily. It gets kinder as you level up.

import Phaser from "phaser";
import { uiCamera } from "../view";
import { markScene } from "../shell";
import { H, text, arcade, button, CREAM, YELLOW, DIM } from "../ui";
const W = 640; // TODO(mobile): old fixed width, to be replaced by viewW(this) / the 540-wide safe area
import { paperBox, brickTile } from "../art";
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
    markScene("cook");
    uiCamera(this);
    clearAll();
    this.flips = []; this.labels = []; this.pos = 0; this.dir = 1; this.done = false; this.food = [];
    this.zone = zoneFor(levelOf(load().xp));
    this.cameras.main.setBackgroundColor("#0b0916");
    // The back wall: purple kitchen bricks, a steel counter and a hanging red lamp over the stove.
    brickTile(this);
    this.add.tileSprite(0, 0, W, H, "bricks").setOrigin(0, 0);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35); g.fillRect(0, 0, W, H);                   // dim the wall so text stands out
    paperBox(g, -4, 316, W + 8, 50, 0x8c96a0, false);                       // steel counter top
    g.fillStyle(0x14121a, 1); g.fillRect(128, 0, 2, 40);                    // lamp cord
    paperBox(g, 108, 40, 42, 14, 0xd2322a, false);                          // red lamp shade
    g.fillStyle(0xffe08a, 0.12); g.fillTriangle(110, 54, 148, 54, 200, 300); g.fillTriangle(110, 54, 58, 300, 200, 300);

    // The little stove: a saucer, a birthday candle and a bottle cap on top.
    paperBox(g, 40, 300, 180, 16, 0xe8e4dc);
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

    arcade(this, W / 2, 20, "COOK IT!", 24, YELLOW, "center");
    text(this, BAR_X, 66, this.r.crumbs ? `You brought ${this.r.crumbs} of ${this.r.crumbsTotal} crumbs.` : "You brought no crumbs at all...", 13, CREAM);
    text(this, BAR_X, 86, "Press Flip when the needle is in the golden zone.", 12, DIM);

    // The heat bar: raw (left), golden (the target), burnt (right).
    const zx = BAR_X + BAR_W * (this.zone.center - this.zone.width / 2), zw = BAR_W * this.zone.width;
    paperBox(g, BAR_X, BAR_Y, BAR_W, BAR_H, 0x6f8aa8);
    g.fillStyle(0xffd23f, 1); g.fillRect(zx, BAR_Y, zw, BAR_H);
    g.fillStyle(0x4a2a24, 1); g.fillRect(zx + zw, BAR_Y, BAR_X + BAR_W - zx - zw, BAR_H);
    arcade(this, BAR_X + 4, BAR_Y + 38, "RAW", 8, "#9fc3e8");
    arcade(this, zx + zw / 2, BAR_Y + 38, "GOLDEN", 8, YELLOW, "center");
    arcade(this, BAR_X + BAR_W - 4, BAR_Y + 38, "BURNT", 8, "#e07a5a", "right");
    this.needle = this.add.rectangle(BAR_X, BAR_Y + BAR_H / 2, 6, BAR_H + 16, 0xf4efe6).setStrokeStyle(2, 0x14121a);

    this.info = arcade(this, BAR_X, 214, "FLIPS 0/" + FLIPS, 12, CREAM);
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
    const t = arcade(this, Phaser.Math.Clamp(this.needle.x, BAR_X + 50, BAR_X + BAR_W - 50), BAR_Y - 32, label.toUpperCase(), 14, label === "Golden!" ? YELLOW : label === "Burnt!" ? "#e07a5a" : "#9fc3e8", "center");
    this.tweens.add({ targets: t, y: t.y - 18, alpha: 0, delay: 350, duration: 500, onComplete: () => t.destroy() });

    this.info.setText(`FLIPS ${this.flips.length}/${FLIPS}  ` + this.labels.map(l => l.replace("!", "").toUpperCase()).join(" "));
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

