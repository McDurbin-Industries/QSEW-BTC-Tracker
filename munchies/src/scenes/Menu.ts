// The start screen, made for a phone: the logo, your level and XP, your bags and aprons as icons,
// a big START button with SHOP beside it, and two smaller ones (how to play, full screen).
// Everything sits inside the 540 x 360 safe area, so it fits an upright phone, a sideways one and a computer alike.
// On wide screens the spare room left and right shows the kitchen, with Fries Guy and Potato Chef standing by.

import Phaser from "phaser";
import { uiCamera, viewW, onResize, SAFE_W, H } from "../view";
import { markScene, isTouch, canFullscreen, isFullscreen, toggleFullscreen } from "../shell";
import { text, arcade, button, YELLOW, CREAM, DIM } from "../ui";
import { load, levelOf, xpForLevel, MAX_LEVEL, APRONS, BAG_KEYS, TESTER } from "../save";
import { paperBox, brickTile, wornChef, BAGS, FRIES, POTATO, CHAR_BIG } from "../art";
import { MUNCHIES_LEVEL } from "../gear";
import { wasTapped } from "../input";

const QUIET = 0xb9b2d0;   // colour of the two smaller buttons (pale purple, dark letters)
const COUNTER_Y = 312;    // top of the steel counter that runs along the bottom, behind the panel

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

    this.backdrop(s.apron);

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
    if (s.missions) text(this, 528, 96, "Best dish " + s.best, 16, DIM, "right");

    // ----- Middle: what you have collected, as icons -----
    arcade(this, 12, 132, "BAGS", 12);
    BAG_KEYS.forEach((k, i) => {
      const info = BAGS.find(b => b.key === k)!;
      const n = s.bags[k];
      const cx = 40 + i * 56;
      paperBox(g, cx - 23, 150, 46, 36, info.color, false);          // each bag sits on its own colour, like on the team's site
      if (!n) g.fillStyle(0x1a1533, 0.72).fillRect(cx - 23, 150, 46, 36);
      this.add.image(cx, 168, "bag_" + k).setScale(0.75).setAlpha(n ? 1 : 0.4);
      const shown = n > 999 ? "999+" : String(n);
      arcade(this, cx, shown.length > 3 ? 191 : 189, shown, shown.length > 3 ? 12 : 16, n ? CREAM : "#6f678c", "center");
    });

    // Aprons: brown is yours from the start. The number is the level each one needs; after that it is bought in the shop.
    // The one you wear has a yellow frame; ones you could buy but have not are a little faded; a padlock means the level is not reached.
    arcade(this, 250, 132, "APRONS BY LEVEL", 12);
    paperBox(g, 250, 150, 278, 36, 0x2f2755, false);
    APRONS.forEach((a, i) => {
      const cx = 268 + i * 34.6;
      const worn = i === s.apron, owned = s.aprons[i], reached = lvl >= a.level;
      if (worn) { g.fillStyle(0xffd23f, 1).fillRect(cx - 17, 150, 34, 36); g.fillStyle(0x2f2755, 1).fillRect(cx - 15, 152, 30, 32); }
      const pic = this.add.image(cx, 168, "menuApron" + i);
      if (reached && !owned) pic.setAlpha(0.55);
      if (!reached) this.add.image(cx + 9, 178, "menuLock");
      arcade(this, cx + 1, 191, String(a.level), 12, worn ? YELLOW : owned ? CREAM : "#8f88ad", "center");
    });
    // Tapping the aprons opens the shop, where they are bought and put on.
    this.add.zone(389, 176, 282, 62).setInteractive({ useHandCursor: true }).on("pointerup", () => this.scene.start("shop", { pick: "apron" + s.apron }));

    // ----- Bottom: the buttons -----
    button(this, 172, 248, 320, 64, "Start", () => this.start(), 0xd2322a, 24);
    // ({} on purpose: without it Phaser would hand the shop whatever it was given the time before.)
    button(this, 434, 248, 188, 64, "Shop", () => this.scene.start("shop", {}), 0xffd23f, 16);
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

  private backdrop(apron: number) {
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricks").setOrigin(0, 0);          // wide enough for the widest phone
    const g = this.add.graphics();
    paperBox(g, -274, COUNTER_Y, 1088, 12, 0x9aa3ad, false);                  // steel counter top
    g.fillStyle(0x2a2440, 1).fillRect(-274, COUNTER_Y + 12, 1088, H - COUNTER_Y - 12);
    for (let x = -262; x < 810; x += 96) {                                    // counter front panels with rivets
      g.fillStyle(0x3a3550, 1).fillRect(x, COUNTER_Y + 18, 84, 26);
      g.fillStyle(0x6c6784, 1).fillRect(x + 4, COUNTER_Y + 22, 3, 3).fillRect(x + 77, COUNTER_Y + 22, 3, 3);
    }

    // On a wide screen there is spare room on both sides of the panel: Fries Guy stands on the left, Potato Chef on the right,
    // each under a hanging lamp. On an upright phone there is no spare room, so they are not shown.
    const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
    const lamp = () => {
      const l = this.add.graphics();
      const top = 80; // how far down the lamp hangs: low enough to stay clear of the page's own buttons in the top right corner
      l.fillStyle(0xffe9a8, 0.1).fillPoints([v(-12, top + 26), v(12, top + 26), v(78, COUNTER_Y), v(-78, COUNTER_Y)], true); // soft light
      l.fillStyle(0x14121a, 1).fillRect(-1, 0, 3, top + 2);                                                                   // cord
      l.fillStyle(0x14121a, 1).fillPoints([v(-10, top), v(10, top), v(31, top + 24), v(-31, top + 24)], true);
      l.fillStyle(0xd2322a, 1).fillPoints([v(-8, top + 2), v(8, top + 2), v(27, top + 22), v(-27, top + 22)], true);         // red shade
      l.fillStyle(0xffe066, 1).fillRect(-10, top + 22, 20, 5);                                                                // bulb
      return l;
    };
    const fries = this.add.image(0, COUNTER_Y + 6, wornChef(this, apron).stand).setOrigin(0.5, FRIES.oy);
    const potato = this.add.image(0, COUNTER_Y + 5, "boss").setOrigin(0.5, POTATO.oy);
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
    const touch = isTouch();
    const rows: [string, string][] = touch ? [
      ["RUN", "Slide your left thumb on the pad."],
      ["AIM", "Slide up or diagonally to aim that way."],
      ["SHOOT", "Hold Shoot to flick peas."],
      ["JUMP", "Hold Jump longer to go higher. Let go to jump."],
      ["DUCK", "Slide down to duck. Hold it to look ahead."],
      ["RIDE", "Jump onto a thread spool to ride it.\nJump flips it. Down hops off."],
      ["GOAL", "Grab crumbs and reach the bottle-cap pan.\nCook, then face Potato Chef."],
      ["LIVES", "3 hearts is one life. You get 5 lives."],
    ] : [
      ["RUN", "Arrow keys or WASD."],
      ["AIM", "Hold Up to aim up. Add a side key for diagonal."],
      ["SHOOT", "X or J. Hold it to keep flicking peas."],
      ["JUMP", "Z or Space. Hold longer to go higher, then let go."],
      ["DUCK", "Hold Down to duck. Keep holding to look ahead."],
      ["RIDE", "Jump onto a thread spool to ride it.\nJump flips it. Down hops off."],
      ["GOAL", "Grab crumbs and reach the bottle-cap pan.\nCook, then face Potato Chef."],
      ["LIVES", "3 hearts is one life. You get 5 lives."],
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
