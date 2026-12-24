// The on-screen display during a shift: your 15 hearts, the potato count, and the big message at the end.
// It is its own scene, drawn on top of the kitchen, so it sits still in the corner of the screen
// while the kitchen's camera moves underneath.
//
// The kitchen does not talk to this scene directly. It writes the numbers into the game's shared notebook
// (the "registry") and this scene shows whatever is written there.

import Phaser from "phaser";
import { uiCamera, viewW, safeInsets, onResize } from "../view";
import { text, arcade, YELLOW, CREAM } from "../ui";
import { HEARTS, HEARTS_PER_LIFE } from "../gear";

export const HUD_KEY = "hud";

/** What the kitchen wants shown. A new object is written every time something changes. */
export interface HudState {
  hearts: number;                          // hearts left, out of heartsMax (15 for the whole shift)
  heartsMax: number;
  spuds: number;                           // potatoes grabbed so far
  spudsTotal: number;
  banner?: { text: string; bad: boolean }; // the end-of-shift message, once there is one
  toast?: { id: number; title: string; text: string }; // a short message that shows for a few seconds (a new id = a new message)
}

// All 15 hearts are shown, in groups of three (the owner's rule: "3 hearts is one life", 5 of them, 15 hearts in total).
const HEART_SCALE = 1.5;    // one and a half times the picture: big enough to count, and it still lands on whole screen pixels
const HEART_STEP = 24;      // from one heart to the next
const GROUP_GAP = 9;        // extra room between two groups of three
const PANEL_W = 104, PANEL_H = 26;

export class Hud extends Phaser.Scene {
  constructor() { super("hud"); }

  private hearts: Phaser.GameObjects.Image[] = [];
  private panelEdge!: Phaser.GameObjects.Rectangle;
  private panel!: Phaser.GameObjects.Rectangle;
  private icon!: Phaser.GameObjects.Image;
  private count!: Phaser.GameObjects.Text;
  private bannerBand: Phaser.GameObjects.Rectangle | null = null;
  private bannerText: Phaser.GameObjects.Text | null = null;
  private shown: HudState | null = null;
  private toastId = 0;
  private toastBits: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[] = [];

  create() {
    uiCamera(this, false); // x = 0 is the left edge of the screen, viewW(this) is the right edge
    this.hearts = []; this.bannerBand = null; this.bannerText = null; this.shown = null; this.toastId = 0; this.toastBits = [];

    const first = this.registry.get(HUD_KEY) as HudState | undefined;
    const n = first?.heartsMax ?? HEARTS;
    for (let i = 0; i < n; i++) this.hearts.push(this.add.image(0, 0, "heart").setScale(HEART_SCALE));

    // The potato counter, under the hearts: a small dark plate with a potato and "got / total" in arcade letters.
    this.panelEdge = this.add.rectangle(0, 0, PANEL_W + 4, PANEL_H + 4, 0x06030a).setOrigin(0, 0);
    this.panel = this.add.rectangle(0, 0, PANEL_W, PANEL_H, 0x1f1838).setOrigin(0, 0);
    this.icon = this.add.image(0, 0, "spud").setScale(2);
    this.count = arcade(this, 0, 0, "0/0", 16, CREAM);

    this.layout();
    onResize(this, () => this.layout());
    if (first) this.show(first);
  }

  // Top-left corner, pushed in past any camera hole or rounded corner.
  // The top-right 240 x 64 of the screen is left empty on purpose: on a phone held sideways the page's back,
  // sound, full screen and pause buttons float there. (15 hearts end 400 pixels in; the narrowest sideways view is over 700 wide.)
  private layout() {
    const safe = safeInsets(this);
    const x0 = 14 + safe.l, y0 = 10 + safe.t;
    this.hearts.forEach((h, i) => h.setPosition(x0 + 13 + i * HEART_STEP + Math.floor(i / HEARTS_PER_LIFE) * GROUP_GAP, y0 + 12));
    const px = x0, py = y0 + 32;
    this.panelEdge.setPosition(px - 2, py - 2);
    this.panel.setPosition(px, py);
    this.icon.setPosition(px + 17, py + PANEL_H / 2);
    this.count.setPosition(px + 36, py + 5);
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
      this.add.rectangle(0, 84, w, 62, 0x0b0916, 0.78).setOrigin(0, 0),
      arcade(this, w / 2, 93, t.title, 16, YELLOW, "center"),
      text(this, w / 2, 117, t.text, 16, CREAM, "center"),
    ];
    this.toastBits = bits;
    this.tweens.add({ targets: bits, alpha: 0, delay: 3200, duration: 400, onComplete: () => { bits.forEach(o => o.destroy()); if (this.toastBits === bits) this.toastBits = []; } });
  }

  private show(s: HudState) {
    const before = this.shown;
    this.shown = s;
    this.hearts.forEach((h, i) => {
      const on = i < s.hearts;
      h.setTexture(on ? "heart" : "heartOff");
      // The heart just lost gives a little jump, so your eye catches which one went.
      if (!on && before && i < before.hearts) this.tweens.add({ targets: h, scale: { from: HEART_SCALE * 1.7, to: HEART_SCALE }, duration: 260, ease: "Quad.easeOut" });
    });
    if (s.toast && s.toast.id !== this.toastId) this.showToast(s.toast);
    this.count.setText(s.spuds + "/" + s.spudsTotal);
    if (s.banner && !this.bannerText) {
      const w = viewW(this);
      // A dark band across the screen, so the message reads over a busy kitchen.
      this.bannerBand = this.add.rectangle(0, 96, w, 68, 0x0b0916, 0.78).setOrigin(0, 0);
      this.bannerText = arcade(this, w / 2, 119, s.banner.text.toUpperCase(), 20, s.banner.bad ? "#ff6a4d" : YELLOW, "center");
      this.bannerText.setScale(0.6);
      this.tweens.add({ targets: this.bannerText, scale: 1, duration: 220, ease: "Back.easeOut" });
    }
  }
}
