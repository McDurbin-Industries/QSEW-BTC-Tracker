// The mission's on-screen display: hearts, lives, the crumb count, and the big message at the end.
// It is its own scene, drawn on top of the mission, so it sits still in the corner of the screen
// while the mission's camera moves and zooms underneath.
//
// The mission does not talk to this scene directly. It writes the numbers into the game's shared notebook
// (the "registry") and this scene shows whatever is written there.

import Phaser from "phaser";
import { uiCamera, viewW, safeInsets, onResize } from "../view";
import { text, arcade, YELLOW, CREAM } from "../ui";

export const HUD_KEY = "hud";

/** What the mission wants shown. A new object is written every time something changes. */
export interface HudState {
  hearts: number;                          // hearts left in this life
  heartsMax: number;
  lives: number;                           // lives left, counting the one being played
  crumbs: number;
  crumbsTotal: number;
  foil?: boolean;                          // true when the last heart is the extra one from tin-foil armour (drawn in silver)
  banner?: { text: string; bad: boolean }; // the end-of-mission message, once there is one
  toast?: { id: number; title: string; text: string }; // a short message that shows for a few seconds (a new id = a new message)
}

const HEART_SCALE = 2;      // hearts are drawn twice their art size, so they read on a phone
const HEART_STEP = 40;      // distance from one heart to the next
const PANEL_W = 140, PANEL_H = 36;

export class Hud extends Phaser.Scene {
  constructor() { super("hud"); }

  private hearts: Phaser.GameObjects.Image[] = [];
  private panelEdge!: Phaser.GameObjects.Rectangle;
  private panel!: Phaser.GameObjects.Rectangle;
  private icon!: Phaser.GameObjects.Image;
  private count!: Phaser.GameObjects.Text;
  private lifeIcon!: Phaser.GameObjects.Image;
  private lifeCount!: Phaser.GameObjects.Text;
  private bannerBand: Phaser.GameObjects.Rectangle | null = null;
  private bannerText: Phaser.GameObjects.Text | null = null;
  private shown: HudState | null = null;
  private toastId = 0;
  private toastBits: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[] = [];

  create() {
    uiCamera(this, false); // x = 0 is the left edge of the screen, viewW(this) is the right edge
    this.hearts = []; this.bannerBand = null; this.bannerText = null; this.shown = null; this.toastId = 0; this.toastBits = [];

    const first = this.registry.get(HUD_KEY) as HudState | undefined;
    const n = first?.heartsMax ?? 3;
    for (let i = 0; i < n; i++) this.hearts.push(this.add.image(0, 0, "heart").setScale(HEART_SCALE));

    // The crumb counter: a small dark plate with the crumb picture and "got / total" in arcade letters.
    this.panelEdge = this.add.rectangle(0, 0, PANEL_W + 4, PANEL_H + 4, 0x14121a).setOrigin(0, 0);
    this.panel = this.add.rectangle(0, 0, PANEL_W, PANEL_H, 0x1f1838).setOrigin(0, 0);
    this.icon = this.add.image(0, 0, "crumb").setScale(0.9);
    this.count = arcade(this, 0, 0, "0/0", 16, CREAM);
    // Lives, under the hearts: Fries Guy's head and how many are left, the way old arcade games show it.
    this.lifeIcon = this.add.image(0, 0, "life").setScale(0.5);
    this.lifeCount = arcade(this, 0, 0, "x" + (first?.lives ?? 5), 12, CREAM);

    this.layout();
    onResize(this, () => this.layout());
    if (first) this.show(first);
  }

  // Top-left corner, pushed in past any camera hole or rounded corner.
  // The top-right 190 x 64 of the screen is left empty on purpose: the page's back, full screen and pause buttons float there.
  private layout() {
    const safe = safeInsets(this);
    const x0 = 14 + safe.l, y0 = 12 + safe.t;
    this.hearts.forEach((h, i) => h.setPosition(x0 + 18 + i * HEART_STEP, y0 + 16));
    const px = x0 + this.hearts.length * HEART_STEP + 10, py = y0 - 2;
    this.panelEdge.setPosition(px - 2, py - 2);
    this.panel.setPosition(px, py);
    this.icon.setPosition(px + 22, py + PANEL_H / 2);
    this.count.setPosition(px + 44, py + 10);
    this.lifeIcon.setPosition(x0 + 12, y0 + 48);
    this.lifeCount.setPosition(x0 + 27, y0 + 43);
    const w = viewW(this);
    this.bannerBand?.setPosition(0, 96).setSize(w, 68);
    this.bannerText?.setPosition(w / 2, 119);
    this.toastBits.forEach((o, i) => { if (i === 0) (o as Phaser.GameObjects.Rectangle).setSize(w, 62); else o.setX(w / 2); });
  }

  update() {
    const s = this.registry.get(HUD_KEY) as HudState | undefined;
    if (s && s !== this.shown) this.show(s);
  }

  /** A short message across the screen (say, when you find something). It fades by itself. */
  private showToast(t: NonNullable<HudState["toast"]>) {
    this.toastId = t.id;
    this.toastBits.forEach(o => o.destroy());
    const w = viewW(this);
    const bits = [
      this.add.rectangle(0, 78, w, 62, 0x0b0916, 0.78).setOrigin(0, 0),
      arcade(this, w / 2, 87, t.title, 16, YELLOW, "center"),
      text(this, w / 2, 111, t.text, 16, CREAM, "center"),
    ];
    this.toastBits = bits;
    this.tweens.add({ targets: bits, alpha: 0, delay: 3200, duration: 400, onComplete: () => { bits.forEach(o => o.destroy()); if (this.toastBits === bits) this.toastBits = []; } });
  }

  private show(s: HudState) {
    this.shown = s;
    const last = this.hearts.length - 1;
    this.hearts.forEach((h, i) => h.setTexture(i >= s.hearts ? "heartOff" : s.foil && i === last ? "heartFoil" : "heart"));
    if (s.toast && s.toast.id !== this.toastId) this.showToast(s.toast);
    this.count.setText(s.crumbs + "/" + s.crumbsTotal);
    this.lifeCount.setText("x" + s.lives);
    if (s.banner && !this.bannerText) {
      const w = viewW(this);
      // A dark band across the screen, so the message reads over a busy kitchen.
      this.bannerBand = this.add.rectangle(0, 96, w, 68, 0x0b0916, 0.72).setOrigin(0, 0);
      this.bannerText = arcade(this, w / 2, 119, s.banner.text.toUpperCase(), 20, s.banner.bad ? "#ff6a4d" : YELLOW, "center");
      this.bannerText.setScale(0.6);
      this.tweens.add({ targets: this.bannerText, scale: 1, duration: 220, ease: "Back.easeOut" });
    }
  }
}
