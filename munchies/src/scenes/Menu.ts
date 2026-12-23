// The start screen: logo, your level and XP, your aprons, your bags, and the button to start a mission.

import Phaser from "phaser";
import { uiCamera } from "../view";
import { markScene } from "../shell";
import { text, button } from "../ui";
import { load, levelOf, xpForLevel, MAX_LEVEL, APRONS, BAG_KEYS } from "../save";
import { paperBox, brickTile, BAGS } from "../art";
import { wasTapped } from "../input";

export class Menu extends Phaser.Scene {
  constructor() { super("menu"); }

  create() {
    markScene("menu");
    uiCamera(this);
    wasTapped("jump"); wasTapped("shoot"); // ignore a press left over from the last screen
    const s = load();
    const lvl = levelOf(s.xp);

    // Purple brick kitchen wall behind a dark panel.
    brickTile(this);
    this.add.tileSprite(320, 180, 640, 360, "bricks");
    const g = this.add.graphics();
    g.fillStyle(0x14121a, 1).fillRect(18, 12, 604, 336);
    g.fillStyle(0x15112a, 0.88).fillRect(20, 14, 600, 332);

    // Left: the logo and what the game is.
    this.add.image(118, 106, "logo").setDisplaySize(150, 150);
    text(this, 118, 186, "Zone 1: Messy apartment counter", 10, "#b9b2a5", "center");
    text(this, 118, 206, "Run the counter as Fries Guy.\nGrab crumbs. Dodge drops and pests.\nCook it. Survive Potato Chef.", 11, "#f4efe6", "center");

    // Right: your progress.
    const x0 = 232;
    text(this, x0, 26, "Level " + lvl, 24, "#ffd23f");
    const next = lvl < MAX_LEVEL ? xpForLevel(lvl + 1) : xpForLevel(MAX_LEVEL);
    const from = xpForLevel(lvl);
    const pct = lvl < MAX_LEVEL ? (s.xp - from) / (next - from) : 1;
    paperBox(g, x0, 64, 360, 12, 0x2c2838, false);
    g.fillStyle(0x6fcf4a, 1); g.fillRect(x0, 64, Math.round(360 * Math.max(0, Math.min(1, pct))), 12);
    text(this, x0, 80, lvl < MAX_LEVEL ? `XP ${s.xp} / ${next} to level ${lvl + 1}` : `XP ${s.xp} (top level)`, 11, "#f4efe6");
    text(this, x0, 96, (lvl >= 5 ? `Munchies: ${s.munchies}` : "Munchies: earned from level 5") + (s.missions ? `     Best dish: ${s.best}/100` : ""), 11, "#f4efe6");

    // Aprons. You start in brown; the others unlock by level and are then bought.
    text(this, x0, 116, "Aprons", 12, "#f4efe6");
    APRONS.forEach((a, i) => {
      const x = x0 + 4 + i * 44, y = 134;
      const owned = i === 0;
      paperBox(g, x, y, 32, 18, a.color, false);
      if (!owned) { g.fillStyle(0x000000, 0.55); g.fillRect(x, y, 32, 18); }
      text(this, x + 16, y + 22, owned ? "Yours" : "Lv " + a.level, 9, owned ? "#ffd23f" : "#b9b2a5", "center");
    });

    // Bags won from Potato Chef.
    text(this, x0, 170, "Bags", 12, "#f4efe6");
    BAG_KEYS.forEach((k, i) => {
      const info = BAGS.find(b => b.key === k)!;
      const n = s.bags[k];
      const x = x0 + 30 + i * 90, y = 204;
      this.add.image(x, y, "bag_" + k).setScale(0.7).setAlpha(n ? 1 : 0.3);
      text(this, x + 20, y - 8, "x" + n, 12, n ? "#f4efe6" : "#6b6478");
      text(this, x, y + 17, info.name, 9, n ? info.m : "#6b6478", "center");
    });

    button(this, 412, 268, 300, 36, "Start mission", () => this.start());
    const touch = this.sys.game.device.input.touch;
    text(this, 412, 296, touch ? "Move with the arrows. Jump and Shoot on the right." : "Arrows or WASD: move and aim.  Z / Space: jump.  X / J: shoot.", 9, "#b9b2a5", "center");
    text(this, 412, 310, "Hold Jump longer to jump higher. Duck and keep holding Down to look ahead.\nJump onto a thread spool to ride it. Down hops off.", 9, "#b9b2a5", "center");
  }

  start() { this.scene.start("level"); }

  update() {
    if (wasTapped("jump") || wasTapped("shoot")) this.start();
  }
}
