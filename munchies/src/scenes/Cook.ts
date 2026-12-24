// Frying: your potatoes go in the deep fryer.
// A heat needle swings across the bar. Tap (anywhere on the picture) when it is in the golden zone to pull a basket.
// Three baskets make the order. At low levels the golden zone is thin and the needle is fast, so fries burn easily.
// It gets kinder as you level up.
//
// Made for a phone: everything that matters sits inside the 540 x 360 safe area (see view.ts), the letters are big,
// and the whole screen is the Pull button. Wider screens just show more kitchen on both sides.

import Phaser from "phaser";
import { uiCamera, H } from "../view";
import { markScene, isTouch, vibrate } from "../shell";
import { text, arcade, button, CREAM, YELLOW } from "../ui";
import { paperBox, inkBox, brickTile, stoneFloor, hangingLamp, FRIES } from "../art";
import { wasTapped, clearAll } from "../input";
import { load, levelOf } from "../save";
import { play, feed } from "../sound/engine";
import type { Result } from "./Level";

const PULLS = 3;
const OPEN_AFTER = 400;                                     // ms before a tap counts, so the touch that ended the shift can't pull by accident
const BAR_X = 222, BAR_Y = 104, BAR_W = 300, BAR_H = 40;    // the heat bar
const FRYER_X = 108;                                        // middle of the fryer picture
const FLOOR_Y = 322;                                        // top of the stone floor the fryer stands on
const DECK_Y = 236;                                         // the fryer's top: the baskets hang in the oil below this line
const RAW_BLUE = "#9fc3e8", BURNT_RED = "#f0906c";
// The fries in the basket change colour with how the last basket came out.
const TINT_RAW = 0xffffff, TINT_GOLD = 0xffc24a, TINT_BURNT = 0x6a4630;

/** A shift plus how the frying went: what the pick-up window is told. */
export interface Dish extends Result { pulls: number[]; burnt: number; raw: number; score: number; }

export function zoneFor(level: number) {
  const width = Math.min(0.34, 0.12 + 0.03 * (level - 1)); // share of the bar that counts as golden
  const speed = Math.max(0.55, 0.95 - 0.05 * (level - 1)); // needle trips across the bar per second
  return { width, speed, center: 0.62 };                   // golden sits a bit past the middle: easy to overshoot into burnt
}

export class Cook extends Phaser.Scene {
  constructor() { super("cook"); }

  private r!: Result;
  private pulls: number[] = [];
  private labels: string[] = [];
  private needle!: Phaser.GameObjects.Container;
  private marks!: Phaser.GameObjects.Graphics;
  private pos = 0;
  private dir = 1;
  private zone = zoneFor(1);
  private basket: { frame: Phaser.GameObjects.Image; fries: Phaser.GameObjects.Image; lift: number } | null = null;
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
    this.pulls = []; this.labels = []; this.pos = 0; this.dir = 1; this.done = false; this.basket = null; this.chipText = []; this.age = 0;
    this.zone = zoneFor(levelOf(load().xp));
    this.cameras.main.setBackgroundColor("#0b0916");

    this.drawKitchen();
    this.drawFryer();

    arcade(this, 270, 8, "FRY IT!", 24, YELLOW, "center");

    if (!this.r.spuds) {
      // Nothing to fry: say so, and go straight to the pick-up window.
      arcade(this, BAR_X + BAR_W / 2, 128, "NOTHING\nTO FRY!", 24, BURNT_RED, "center");
      text(this, BAR_X + BAR_W / 2, 214, "Potato Chef is waiting...", 16, CREAM, "center");
      this.done = true;
      play("noFood");
      this.time.delayedCall(1300, () => this.serve());
      return;
    }

    text(this, 270, 46, isTouch() ? "Tap when the needle is in the gold" : "Press Space (or click) when the needle is in the gold", 16, CREAM, "center").setWordWrapWidth(500);
    this.drawHeatBar();

    this.counter = arcade(this, BAR_X, 182, "BASKETS 0/" + PULLS, 16, CREAM);
    this.chips = this.add.graphics();
    for (let i = 0; i < PULLS; i++) this.chipText.push(arcade(this, BAR_X + i * 102 + 48, 218, "", 12, CREAM, "center").setStroke("#14121a", 0));
    this.drawChips();

    // The big button is the obvious thing to press, but the whole picture works: a press anywhere pulls the basket,
    // and it pulls the moment the finger lands (not when it lifts), because this is a timing game.
    button(this, BAR_X + BAR_W / 2, 300, BAR_W, 64, "Pull!", () => { /* the press-anywhere handler below does the pull */ }, undefined, 24, false);
    this.input.on("pointerdown", () => this.tryPull());
    // Bubbles in the oil.
    this.time.addEvent({ delay: 260, loop: true, callback: () => this.bubble() });
  }

  // ---------- Drawing ----------

  /** The back wall, the stone floor, and a hanging red lamp over the fryer. */
  private drawKitchen() {
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricks").setOrigin(0, 0); // from -270 to 810: covers the widest screen
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3); g.fillRect(-270, 0, 1080, H);         // dim the wall so the letters stand out
    stoneFloor(g, -280, 820, FLOOR_Y, H - FLOOR_Y);
    hangingLamp(g, FRYER_X, 6, FLOOR_Y, 0.11);

    // Only seen on wide screens (these sit outside the 540-wide safe area):
    // another lamp, Fries Guy watching his fries, and bags waiting on the floor.
    hangingLamp(g, -124, 6, FLOOR_Y, 0.1);
    this.add.image(-96, FLOOR_Y, "chef").setOrigin(0.5, FRIES.oy);
    this.add.image(612, FLOOR_Y + 3, "bag_common").setOrigin(0.5, 1);
    this.add.image(662, FLOOR_Y + 3, "bag_common").setOrigin(0.5, 1);
  }

  /** The deep fryer: a steel cabinet with a well of hot oil, and one of the team's fry baskets hanging in it. */
  private drawFryer() {
    const x = FRYER_X, left = x - 76, w = 152;
    text(this, x, 72, this.r.spuds ? `${this.r.spuds} of ${this.r.spudsTotal} potatoes` : "No potatoes at all...", 16, CREAM, "center");

    const back = this.add.graphics();
    inkBox(back, left + 10, DECK_Y - 62, w - 20, 64, 0x8690a0, 0xaeb7c4, 0x5a6478);   // the splash-back
    back.fillStyle(0x06030a, 1).fillRect(left + 20, DECK_Y - 52, 42, 18);              // its control box
    back.fillStyle(0x1f1838, 1).fillRect(left + 21, DECK_Y - 51, 40, 16);
    back.fillStyle(0xe8322a, 1).fillRect(left + 25, DECK_Y - 47, 6, 6);                // "hot" light
    back.fillStyle(0x6fcf4a, 1).fillRect(left + 36, DECK_Y - 47, 6, 6);
    back.fillStyle(0xf4b200, 1).fillRect(left + 47, DECK_Y - 47, 10, 2).fillRect(left + 47, DECK_Y - 42, 7, 2);
    back.fillStyle(0x06030a, 1).fillRect(left + 106, DECK_Y - 50, 13, 13);             // the dial
    back.fillStyle(0xe6ebf2, 1).fillRect(left + 107, DECK_Y - 49, 11, 11);
    back.fillStyle(0x06030a, 1).fillRect(left + 112, DECK_Y - 49, 1, 6);

    if (this.r.spuds) {
      // The basket, in two layers so that only the fries change colour. It hangs in the oil: what is under the
      // fryer's top is not drawn, and more of it shows when it is pulled up.
      const frame = this.add.image(x, DECK_Y + 36, "basketFrame").setOrigin(0.5, 1).setScale(2);
      const fries = this.add.image(x, DECK_Y + 36, "basketFries").setOrigin(0.5, 1).setScale(2).setTint(TINT_RAW);
      this.basket = { frame, fries, lift: 0 };
      this.placeBasket();
    }

    const g = this.add.graphics();
    inkBox(g, left, DECK_Y, w, FLOOR_Y - DECK_Y, 0xaeb7c4, 0xe6ebf2, 0x8690a0);       // the cabinet
    g.fillStyle(0xe6ebf2, 1).fillRect(left + 1, DECK_Y + 1, w - 2, 6);                 // its top deck
    g.fillStyle(0x06030a, 1).fillRect(left + 1, DECK_Y + 7, w - 2, 1);
    g.fillStyle(0x2a2118, 1).fillRect(left + 30, DECK_Y + 1, w - 60, 4);               // the well of oil
    g.fillStyle(0xc98a1e, 1).fillRect(left + 31, DECK_Y + 2, w - 62, 2);
    g.fillStyle(0x06030a, 1).fillRect(x, DECK_Y + 8, 1, FLOOR_Y - DECK_Y - 18);        // two doors
    g.fillStyle(0x5a6478, 1).fillRect(x - 12, DECK_Y + 18, 4, 24).fillRect(x + 9, DECK_Y + 18, 4, 24);
    g.fillStyle(0xffffff, 0.22).fillRect(left + 1, DECK_Y + 8, 3, FLOOR_Y - DECK_Y - 18);
    g.fillStyle(0x3d4558, 1).fillRect(left + 1, FLOOR_Y - 10, w - 2, 9);               // kick plate
    g.fillStyle(0x06030a, 1).fillRect(left + 10, FLOOR_Y - 6, 18, 2).fillRect(left + w - 28, FLOOR_Y - 6, 18, 2);
  }

  /** Shows the basket at its present height, hiding the part that is down in the oil. */
  private placeBasket() {
    const b = this.basket;
    if (!b) return;
    const y = DECK_Y + 36 - b.lift;                           // its bottom, in screen pixels (the picture is drawn twice its size)
    const shown = Math.min(38, Math.max(0, Math.ceil((DECK_Y - (y - 76)) / 2))); // rows of the picture above the fryer's top
    [b.frame, b.fries].forEach(im => im.setY(y).setCrop(0, 0, 33, shown));
  }

  private bubble() {
    if (this.done && !this.basket) return;
    const x = FRYER_X + Phaser.Math.Between(-40, 40);
    const s = this.add.rectangle(x, DECK_Y + 2, 3, 3, 0xf4b200).setDepth(3);
    this.tweens.add({ targets: s, y: DECK_Y - 6 - Math.random() * 8, alpha: 0, duration: 420, onComplete: () => s.destroy() });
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

    this.marks = this.add.graphics(); // where each pull landed

    // A thick needle with a head, easy to follow with the eye.
    const n = this.add.graphics();
    n.fillStyle(0x14121a, 1); n.fillRect(-6, -BAR_H / 2 - 8, 12, BAR_H + 13); n.fillRect(-11, -BAR_H / 2 - 16, 22, 12);
    n.fillStyle(0xf4efe6, 1); n.fillRect(-4, -BAR_H / 2 - 6, 8, BAR_H + 9); n.fillRect(-9, -BAR_H / 2 - 14, 18, 8);
    this.needle = this.add.container(BAR_X, BAR_Y + BAR_H / 2, [n]);
  }

  /** Three slots under the bar: each fills with the result of one basket. */
  private drawChips() {
    const g = this.chips;
    g.clear();
    for (let i = 0; i < PULLS; i++) {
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
    if (this.r.spuds) feed("fryer");                          // the oil bubbles for as long as this screen is up
    if (this.done) return;
    this.pos += this.dir * this.zone.speed * (delta / 1000);
    if (this.pos >= 1) { this.pos = 1; this.dir = -1; }
    if (this.pos <= 0) { this.pos = 0; this.dir = 1; }
    this.needle.x = BAR_X + this.pos * BAR_W;
    if (jump || shoot) this.tryPull();
  }

  private tryPull() {
    if (this.done || this.age < OPEN_AFTER) return;
    this.pull();
  }

  private pull() {
    if (this.done) return;
    const { center, width } = this.zone, half = width / 2, off = this.pos - center;
    let q: number, label: string;
    if (Math.abs(off) <= half) { q = Math.round(100 - (Math.abs(off) / half) * 20); label = "Golden!"; }  // 80 to 100
    else if (off > 0) { q = Math.round(Math.max(0, 60 * (1 - (off - half) / (1 - center - half)))); label = "Burnt!"; }
    else { q = Math.round(Math.max(0, 60 * (1 - (-off - half) / (center - half)))); label = "Raw!"; }
    this.pulls.push(q); this.labels.push(label);
    vibrate(10);
    play("basketUp");
    play(label === "Golden!" ? "golden" : label === "Burnt!" ? "overdone" : "raw", { delay: 0.13 });

    // The basket comes up out of the oil and shows how it went: dark when burnt, pale when raw.
    const b = this.basket;
    if (b) {
      b.fries.setTint(label === "Burnt!" ? TINT_BURNT : label === "Raw!" ? TINT_RAW : TINT_GOLD);
      this.tweens.killTweensOf(b);
      this.tweens.add({ targets: b, lift: 44, duration: 150, yoyo: true, hold: 330, ease: "Quad.easeOut", onUpdate: () => this.placeBasket(), onComplete: () => { b.lift = 0; this.placeBasket(); } });
    }

    // A mark stays on the bar where the needle was, and the result pops up above it.
    const nx = this.needle.x;
    this.marks.fillStyle(0x14121a, 1); this.marks.fillRect(nx - 2, BAR_Y, 4, BAR_H);
    this.marks.fillStyle(0xf4efe6, 1); this.marks.fillRect(nx - 1, BAR_Y + 2, 2, BAR_H - 4);
    const color = label === "Golden!" ? YELLOW : label === "Burnt!" ? BURNT_RED : RAW_BLUE;
    const t = arcade(this, Phaser.Math.Clamp(nx, BAR_X + 58, BAR_X + BAR_W - 58), BAR_Y - 36, label.toUpperCase(), 16, color, "center");
    this.tweens.add({ targets: t, alpha: 0, delay: 520, duration: 320, onComplete: () => t.destroy() }); // stays put (no drifting into the line above), then fades

    this.counter.setText(`BASKETS ${this.pulls.length}/${PULLS}`);
    this.drawChips();
    if (this.pulls.length >= PULLS) { this.done = true; this.time.delayedCall(900, () => this.serve()); }
  }

  private serve() {
    const avg = this.pulls.length ? this.pulls.reduce((a, b) => a + b, 0) / this.pulls.length : 0;
    const spudPct = this.r.spudsTotal ? this.r.spuds / this.r.spudsTotal : 0;
    // How unhurt you are: the hearts you still have, out of the 15 you started with.
    const heartPct = Math.max(0, Math.min(1, this.r.hearts / (this.r.heartsMax || 1)));
    // The order's score out of 100: how well it was fried counts most, then how many potatoes you brought, then how unhurt you are.
    const score = this.r.spuds ? Math.max(0, Math.min(100, Math.round(0.55 * avg + 35 * Math.min(1, spudPct) + 10 * heartPct))) : 0;
    const dish: Dish = { ...this.r, pulls: this.pulls, burnt: this.labels.filter(l => l === "Burnt!").length, raw: this.labels.filter(l => l === "Raw!").length, score };
    this.scene.start("verdict", dish);
  }
}
