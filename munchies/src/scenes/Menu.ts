// The start screen, made for a phone: the logo, your level and XP, the four bags and how many of each you have,
// a big START button with SHOP beside it, and two smaller ones (how to play, full screen).
// Everything sits inside the 540 x 360 safe area, so it fits an upright phone, a sideways one and a computer alike.
// On wide screens the spare room left and right shows the kitchen, with Fries Guy and Potato Chef standing by,
// in front of the blue brick wall they stand in front of on the team's page.

import Phaser from "phaser";
import { uiCamera, viewW, onResize, SAFE_W, H } from "../view";
import { markScene, isTouch, canFullscreen, isFullscreen, toggleFullscreen } from "../shell";
import { text, arcade, button, YELLOW, CREAM, DIM } from "../ui";
import { load, levelOf, xpForLevel, MAX_LEVEL, BAG_KEYS, TESTER } from "../save";
import { paperBox, brickTile, stoneFloor, bagCard, hangingLamp, BAGS, FRIES, POTATO, CHAR_BIG } from "../art";
import { MUNCHIES_LEVEL } from "../gear";
import { wasTapped } from "../input";
import { play } from "../sound/engine";

const QUIET = 0xb9b2d0;   // colour of the two smaller buttons (pale purple, dark letters)
const FLOOR_Y = 312;      // top of the stone floor that runs along the bottom, behind the panel

export class Menu extends Phaser.Scene {
  constructor() { super("menu"); }

  private how: Phaser.GameObjects.GameObject[] = []; // the pieces of the "how to play" panel, while it is open

  create() {
    markScene("menu");
    uiCamera(this);
    wasTapped("jump"); wasTapped("shoot"); // ignore a press left over from the last screen
    this.how = [];
    const s = load();
    const lvl = levelOf(s.xp);

    this.backdrop();

    // The dark panel everything sits on. It fills the whole safe area, so an upright phone shows nothing but the menu;
    // on a wider screen its dark edges frame it against the kitchen wall.
    const g = this.add.graphics();
    g.fillStyle(0x14121a, 1).fillRect(-3, 0, SAFE_W + 6, H);
    g.fillStyle(0x1a1533, 1).fillRect(0, 0, SAFE_W, H);

    // ----- Top: the logo, then your level, XP and Munchies -----
    paperBox(g, 12, 6, 120, 120, 0x0c0b10, false);
    this.add.image(72, 66, "logo").setDisplaySize(120, 120); // the owner's logo, shown as supplied

    const x0 = 148;
    arcade(this, x0, 8, "LEVEL " + lvl, 24);
    const top = lvl >= MAX_LEVEL;
    const from = xpForLevel(lvl), next = top ? from : xpForLevel(lvl + 1);
    const pct = top ? 1 : Phaser.Math.Clamp((s.xp - from) / (next - from), 0, 1);
    paperBox(g, x0, 46, 348, 16, 0x2c2838, false);
    g.fillStyle(0x6fcf4a, 1).fillRect(x0, 46, Math.round(348 * pct), 16);
    g.fillStyle(0xffffff, 0.25).fillRect(x0, 46, Math.round(348 * pct), 4);
    arcade(this, x0, 69, top ? `XP ${s.xp} MAX` : `XP ${s.xp} / ${next}`, 16, CREAM);
    // Opened with ?tester at the end of the address: say so, because this is not the player's real progress.
    // (It sits at the end of the XP line, clear of the logo and of the page's own buttons in the top right corner.)
    if (TESTER) arcade(this, 496, 71, "TEST SAVE", 12, YELLOW, "right");

    if (lvl >= MUNCHIES_LEVEL) {
      const label = text(this, x0, 96, "Munchies", 16, CREAM);
      arcade(this, x0 + label.width + 8, 97, String(s.munchies), 16);
    } else {
      text(this, x0, 96, `Munchies: from level ${MUNCHIES_LEVEL}`, 16, DIM);
    }
    if (s.missions) text(this, 528, 96, "Best order " + s.best, 16, DIM, "right");

    // ----- Middle: the four bags, on their cards as on the team's page, with how many of each you have -----
    arcade(this, 12, 131, "YOUR BAGS", 12);
    text(this, 528, 127, "Parental guidance suggested", 16, DIM, "right"); // the kitchen language is bleeped, but it is a kitchen
    BAG_KEYS.forEach((k, i) => {
      const info = BAGS.find(b => b.key === k)!;
      const n = s.bags[k];
      const cx = 73 + i * 131;
      const bag = bagCard(this, g, k, cx, 176, 122, 48, 1, !n);        // greyed out until you have won one
      bag.setX(cx - 30);
      const shown = n > 999 ? "999+" : "x" + n;
      arcade(this, cx + 24, shown.length > 3 ? 170 : 168, shown, shown.length > 3 ? 12 : 16, n ? CREAM : "#6f678c", "center");
      arcade(this, cx, 202, info.name.toUpperCase(), 12, n ? info.ink : "#6f678c", "center");
    });

    // ----- Bottom: the buttons -----
    button(this, 172, 251, 320, 62, "Start", () => this.start(), 0xd2322a, 24);
    // ({} on purpose: without it Phaser would hand the shop whatever it was given the time before.)
    button(this, 434, 251, 188, 62, "Shop", () => this.scene.start("shop", {}), 0xffd23f, 16);
    if (canFullscreen() && isTouch()) {
      button(this, 120, 320, 220, 56, "How to play", () => this.openHow(), QUIET, 16);
      const fs = button(this, 385, 320, 290, 56, isFullscreen() ? "Exit full screen" : "Full screen", () => { void toggleFullscreen(); }, QUIET, 16);
      const label = fs.list[1] as Phaser.GameObjects.Text;
      const onChange = () => label.setText(isFullscreen() ? "EXIT FULL SCREEN" : "FULL SCREEN");
      document.addEventListener("fullscreenchange", onChange);
      this.events.once("shutdown", () => document.removeEventListener("fullscreenchange", onChange));
    } else {
      button(this, 270, 320, 320, 56, "How to play", () => this.openHow(), QUIET, 16);
    }
  }

  // ---------- The kitchen behind the panel ----------

  private backdrop() {
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricksBlue").setOrigin(0, 0);      // wide enough for the widest phone
    const g = this.add.graphics();
    stoneFloor(g, -274, 814, FLOOR_Y, H - FLOOR_Y);

    // On a wide screen there is spare room on both sides of the panel: Fries Guy stands on the left, Potato Chef on the right,
    // each under a hanging lamp. On an upright phone there is no spare room, so they are not shown.
    // (The lamps hang low enough to stay clear of the page's own buttons in the top right corner.)
    const lamp = () => { const l = this.add.graphics(); hangingLamp(l, 0, 80, FLOOR_Y, 0.1); return l; };
    const fries = this.add.image(0, FLOOR_Y + 4, "chef").setOrigin(0.5, FRIES.oy);
    const potato = this.add.image(0, FLOOR_Y + 4, "boss").setOrigin(0.5, POTATO.oy);
    const left = this.add.container(0, 0, [lamp(), fries]);
    const right = this.add.container(0, 0, [lamp(), potato]);
    this.tweens.add({ targets: fries, y: fries.y - 4, duration: 520, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });   // Fries Guy bounces on his toes
    this.tweens.add({ targets: potato, angle: { from: -2, to: 2 }, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" }); // Potato Chef sways, unimpressed

    const place = () => {
      const side = (viewW(this) - SAFE_W) / 2;       // spare room on each side, in logical pixels
      const show = side >= 124;
      left.setVisible(show).setX(-side / 2);
      right.setVisible(show).setX(SAFE_W + side / 2);
      const size = side >= 200 ? 5 / 3 : CHAR_BIG;   // whole thirds, so each art pixel lands on whole screen pixels on a phone
      fries.setScale(size); potato.setScale(size);
    };
    place();
    onResize(this, place);
  }

  // ---------- How to play ----------

  private openHow() {
    if (this.how.length) return;
    play("open");
    const touch = isTouch();
    const rows: [string, string][] = touch ? [
      ["RUN", "Slide your left thumb on the pad."],
      ["AIM", "Slide up or diagonally to aim that way."],
      ["SHOOT", "Hold Shoot to squirt ketchup."],
      ["JUMP", "Hold Jump longer to go higher. Let go to jump."],
      ["DUCK", "Slide down to duck. Hold it to look ahead."],
      ["RIDE", "Jump onto an oil drum to ride it.\nJump flips it. Down hops off."],
      ["GOAL", "Grab potatoes and reach the fryer.\nFry them, then grab your bag."],
      ["HEARTS", "You get 15 hearts for the whole shift."],
    ] : [
      ["RUN", "Arrow keys or WASD."],
      ["AIM", "Hold Up to aim up. Add a side key for diagonal."],
      ["SHOOT", "X or J. Hold it to keep squirting ketchup."],
      ["JUMP", "Z or Space. Hold longer to go higher, then let go."],
      ["DUCK", "Hold Down to duck. Keep holding to look ahead."],
      ["RIDE", "Jump onto an oil drum to ride it.\nJump flips it. Down hops off."],
      ["GOAL", "Grab potatoes and reach the fryer.\nFry them, then grab your bag."],
      ["HEARTS", "You get 15 hearts for the whole shift."],
    ];

    const add = <T extends Phaser.GameObjects.GameObject & { setDepth(d: number): unknown }>(o: T, depth: number): T => { o.setDepth(depth); this.how.push(o); return o; };

    // A dark sheet over everything: it also soaks up taps, so the buttons underneath can't be pressed by mistake.
    add(this.add.rectangle(SAFE_W / 2, H / 2, 1080, H, 0x0b0916, 0.8).setInteractive(), 100);
    const g = add(this.add.graphics(), 101);
    paperBox(g, 8, 6, SAFE_W - 16, H - 12, 0x1f1838, false);
    add(arcade(this, SAFE_W / 2, 12, "HOW TO PLAY", 16, YELLOW, "center"), 102);

    // Lay the lines out one under another, squeezing the gaps a little if a phone's letters run wide.
    const TOP = 38, BOTTOM = 280;
    const made = rows.map(([label, line]) => ({
      label: add(arcade(this, 20, 0, label, 12), 102),
      line: add(text(this, 94, 0, line, 16, CREAM).setWordWrapWidth(428), 102),
    }));
    const total = made.reduce((sum, r) => sum + r.line.height, 0);
    const gap = Phaser.Math.Clamp((BOTTOM - TOP - total) / (made.length - 1), 0, 7);
    let y = TOP;
    made.forEach(r => { r.line.setY(y); r.label.setY(y + 4); y += r.line.height + gap; });

    add(button(this, SAFE_W / 2, 320, 240, 56, "Got it", () => this.closeHow(), 0xd2322a, 16), 103);
  }

  private closeHow() {
    play("close");
    this.how.forEach(o => o.destroy());
    this.how = [];
  }

  // ---------- Starting ----------

  start() { this.scene.start("level"); }

  update() {
    const jump = wasTapped("jump"), shoot = wasTapped("shoot"); // read both, so neither press is left over for later
    if (!jump && !shoot) return;
    if (this.how.length) this.closeHow(); else this.start();
  }
}
