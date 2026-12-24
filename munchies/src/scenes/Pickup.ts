// The pick-up window: where the bag you earned is handed over.
// The team's page says of the bags: "Four paper bags. You find out which one you got when it is handed to you."
// So the bag waits in the window, you grab it, and only then does it show which of the four it is.
//
// Nothing is decided or saved here: the screen before this one (Verdict.ts) rolled the bag and saved it at once,
// so leaving early never loses it. This screen only shows it.
//
// The window, the bags and the two characters are the team's own drawings, all shown at the same size
// (four thirds), the way the team's page shows them together.
//
// Made for a phone: everything sits inside the 540 x 360 safe area (see view.ts); wider screens show more wall.

import Phaser from "phaser";
import { uiCamera, H } from "../view";
import { markScene, vibrate } from "../shell";
import { text, arcade, button, YELLOW, CREAM } from "../ui";
import { brickTile, floorTile, bagCard, hangingLamp, BAGS, FRIES, POTATO, CHAR_BIG } from "../art";
import { BAG_KEYS, type BagKey } from "../save";
import { wasTapped, clearAll } from "../input";
import { play, hush } from "../sound/engine";

/** What the pick-up window is told: which bag, and how many Munchies are inside it. */
export interface Handover { bag: BagKey; inside: number }

const FLOOR_Y = 270;      // top of the stone floor
const WIN_X = 270;        // middle of the window
const LEDGE_Y = 246;      // the bottom of the window's ledge
const GRAB_AFTER = 500;   // ms before the bag can be grabbed, so the tap that opened this screen can't grab it too
const NEXT_AFTER = 900;   // ms after the bag is shown before "go again" works, so a double tap can't skip the reveal

export class Pickup extends Phaser.Scene {
  constructor() { super("pickup"); }
  private h: Handover = { bag: "common", inside: 0 };
  private age = 0;          // ms since this screen opened
  private grabbedAt = -1;   // when the bag was grabbed (-1: not yet)
  private ready = false;    // true once "go again" works
  private grabButton: Phaser.GameObjects.Container | null = null;
  private nextButtons: Phaser.GameObjects.Container[] = [];
  private hint: Phaser.GameObjects.GameObject[] = [];
  private sub!: Phaser.GameObjects.Text;

  init(d: Partial<Handover>) {
    this.h = { bag: d && BAG_KEYS.includes(d.bag as BagKey) ? (d.bag as BagKey) : "common", inside: d && typeof d.inside === "number" ? d.inside : 0 };
  }

  create() {
    markScene("pickup");
    uiCamera(this);
    clearAll();
    this.age = 0; this.grabbedAt = -1; this.ready = false; this.grabButton = null; this.nextButtons = []; this.hint = [];
    this.cameras.main.setBackgroundColor("#0b0916");

    // The wall and the floor, drawn at the same four-thirds size as the team's pictures in front of them.
    brickTile(this);
    floorTile(this);
    this.add.tileSprite(-270, 0, 1080, FLOOR_Y, "bricks").setOrigin(0, 0).setTileScale(CHAR_BIG);
    this.add.tileSprite(-270, FLOOR_Y, 1080, H - FLOOR_Y, "floor").setOrigin(0, 0).setTileScale(CHAR_BIG);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.18).fillRect(-270, 0, 1080, FLOOR_Y);

    // The stone base under the window's ledge, in the colours of the window's own stone.
    for (let row = 0; row < 2; row++) {
      const y = LEDGE_Y + row * 12, off = row % 2 ? 0 : 9;
      g.fillStyle(0x06030a, 1).fillRect(WIN_X - 90, y, 180, 12);
      for (let x = WIN_X - 89 - off; x < WIN_X + 89; x += 18) {
        const a = Math.max(x, WIN_X - 89), b = Math.min(x + 17, WIN_X + 89);
        if (b <= a) continue;
        g.fillStyle(0x8e7586, 1).fillRect(a, y + 1, b - a, 11);
        g.fillStyle(0xb99fa9, 1).fillRect(a, y + 1, b - a, 1);
        g.fillStyle(0x795f74, 1).fillRect(a, y + 10, b - a, 1);
      }
    }
    // Two hanging lamps, one over each character.
    [78, 452].forEach(x => hangingLamp(g, x, 16, FLOOR_Y, 0.09));

    // The team's pick-up window, with Potato Chef on one side and Fries Guy on the other.
    const win = this.add.image(WIN_X, LEDGE_Y, "window").setOrigin(0.5, 1).setScale(CHAR_BIG);
    const chef = this.add.image(86, FLOOR_Y + 4, "boss").setOrigin(POTATO.ox, POTATO.oy).setScale(CHAR_BIG);
    const fries = this.add.image(446, FLOOR_Y + 4, "chef").setOrigin(FRIES.ox, FRIES.oy).setScale(-CHAR_BIG, CHAR_BIG); // turned to face the window
    this.tweens.add({ targets: chef, angle: { from: -1.5, to: 1.5 }, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    this.tweens.add({ targets: fries, y: fries.y - 3, duration: 520, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    arcade(this, WIN_X, 8, "THE PICK-UP WINDOW", 16, YELLOW, "center");
    this.sub = text(this, WIN_X, 34, "You find out which bag you got when it is handed to you.", 16, CREAM, "center").setWordWrapWidth(520);

    // A sparkle on the bag in the window, and one big button. Tapping the window works too.
    const glint = this.add.image(WIN_X - 4, 204, "glint").setAlpha(0);
    this.tweens.add({ targets: glint, alpha: { from: 0, to: 1 }, scale: { from: 0.6, to: 2.2 }, angle: 90, duration: 420, yoyo: true, repeat: -1, repeatDelay: 500 });
    this.hint = [glint];
    // The bell on the ledge, and something moving in the bag.
    play("orderUp", { delay: 0.2, tag: "window" });
    [1.3, 3.1].forEach(delay => play("rustle", { delay, tag: "window" }));
    this.events.once("shutdown", () => hush("window"));
    this.grabButton = button(this, WIN_X, 322, 340, 60, "Grab the bag!", () => this.grab(), undefined, 20);
    win.setInteractive({ useHandCursor: true }).on("pointerup", () => this.grab());
  }

  /** The bag comes out of the window and shows which kind it is. */
  private grab() {
    if (this.grabbedAt >= 0 || this.age < GRAB_AFTER) return;
    this.grabbedAt = this.age;
    const info = BAGS.find(b => b.key === this.h.bag)!;
    this.hint.forEach(o => o.destroy()); this.hint = [];
    this.grabButton?.destroy(); this.grabButton = null;
    vibrate([20, 40, 30]);
    hush("window");
    play("grabBag");
    play(({ common: "bagCommon", rare: "bagRare", epic: "bagEpic", legendary: "bagLegendary" } as const)[this.h.bag], { delay: 0.16 });
    if (this.h.inside) play("coins", { delay: 0.75 });

    // A flash, then the bag on its card, the way the team's page shows the four bags.
    const flash = this.add.rectangle(WIN_X, 170, 1080, H, 0xffffff, 0.7).setDepth(5);
    this.tweens.add({ targets: flash, alpha: 0, duration: 260, onComplete: () => flash.destroy() });
    const g = this.add.graphics().setDepth(6);
    const SIZE = 148, CY = 162;
    g.fillStyle(0x000000, 0.45).fillRect(WIN_X - SIZE / 2 + 5, CY - SIZE / 2 + 6, SIZE, SIZE);
    g.fillStyle(0xf3dfb0, 1).fillRect(WIN_X - SIZE / 2 - 6, CY - SIZE / 2 - 6, SIZE + 12, SIZE + 12);   // the cream frame of the page's cards
    const bag = bagCard(this, g, this.h.bag, WIN_X, CY, SIZE, SIZE, 2 * CHAR_BIG);
    bag.setDepth(7);
    this.tweens.add({ targets: bag, scale: { from: 0.4, to: 2 * CHAR_BIG }, duration: 300, ease: "Back.easeOut" });

    this.sub.setText("");
    const name = arcade(this, WIN_X, 30, info.name.toUpperCase() + " BAG!", 24, info.ink, "center").setDepth(7);
    this.tweens.add({ targets: name, scale: { from: 0.6, to: 1 }, duration: 260, ease: "Back.easeOut" });
    if (this.h.inside) {
      // From level 5 the bag has Munchies inside: the number, with a coin beside it.
      const t = arcade(this, WIN_X - 12, 246, `+${this.h.inside} MUNCHIES`, 16, YELLOW, "center").setDepth(7);
      this.add.image(WIN_X - 12 + t.width / 2 + 16, 254, "coin").setDepth(7);
    }
    if (this.h.bag === "epic" || this.h.bag === "legendary") this.sparkle(WIN_X, CY, info.ink);

    this.nextButtons = [
      button(this, 354, 322, 348, 60, "Go again", () => this.go("level"), undefined, 20),
      button(this, 86, 322, 150, 60, "Menu", () => this.go("menu"), 0xc9c3b5, 16),
    ];
    this.nextButtons.forEach(b => b.setAlpha(0.4).setDepth(8));
  }

  private sparkle(x: number, y: number, color: string) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const s = text(this, x, y, "*", 20, color, "center").setDepth(9);
      this.tweens.add({ targets: s, x: x + Math.cos(a) * 110, y: y + Math.sin(a) * 96 - 8, alpha: 0, duration: 800, ease: "Quad.easeOut", onComplete: () => s.destroy() });
    }
  }

  private go(scene: string) {
    if (this.ready) this.scene.start(scene, {}); // ({} on purpose: without it Phaser would hand that screen whatever it was given the time before)
  }

  update(_t: number, delta: number) {
    this.age += delta;
    if (this.grabbedAt >= 0 && !this.ready && this.age - this.grabbedAt >= NEXT_AFTER) { this.ready = true; this.nextButtons.forEach(b => b.setAlpha(1)); }
    const jump = wasTapped("jump"), shoot = wasTapped("shoot"); // read both, so neither is left over for the next screen
    if (!jump && !shoot) return;
    if (this.grabbedAt < 0) this.grab(); else this.go("level");
  }
}
