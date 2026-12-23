// The start screen: logo, your level and XP, your aprons, and the button to start a mission.

import Phaser from "phaser";
import { text, button } from "../ui";
import { load, levelOf, xpForLevel, MAX_LEVEL, APRONS } from "../save";
import { paperBox } from "../art";
import { wasTapped } from "../input";

export class Menu extends Phaser.Scene {
  constructor() { super("menu"); }

  create() {
    wasTapped("jump"); wasTapped("shoot"); // ignore a press left over from the last screen
    const s = load();
    const lvl = levelOf(s.xp);
    this.cameras.main.setBackgroundColor("#0c0b10");

    const g = this.add.graphics();
    paperBox(g, 20, 16, 600, 328, 0x17151f, false);

    this.add.image(118, 128, "logo").setDisplaySize(176, 176);
    text(this, 118, 222, "Zone 1: Messy apartment counter", 11, "#b9b2a5", "center");

    // Your progress
    text(this, 230, 34, "Level " + lvl, 26, "#ffb21e");
    const next = lvl < MAX_LEVEL ? xpForLevel(lvl + 1) : xpForLevel(MAX_LEVEL);
    const from = xpForLevel(lvl);
    const pct = lvl < MAX_LEVEL ? (s.xp - from) / (next - from) : 1;
    paperBox(g, 232, 76, 360, 16, 0x2c2838, false);
    g.fillStyle(0x6fcf4a, 1); g.fillRect(232, 76, Math.round(360 * Math.max(0, Math.min(1, pct))), 16);
    text(this, 232, 96, lvl < MAX_LEVEL ? `XP ${s.xp} / ${next} to level ${lvl + 1}` : `XP ${s.xp} (top level)`, 12, "#f4efe6");
    text(this, 232, 116, lvl >= 5 ? `Munchies: ${s.munchies}` : `Munchies: earned from level 5`, 12, "#f4efe6");
    text(this, 232, 134, s.missions ? `Missions played: ${s.missions}   Best dish: ${s.best}/100` : "No missions played yet.", 12, "#b9b2a5");

    // Aprons. You start in brown. How the others are got (bought, unlocked, or both) is still to be decided.
    text(this, 232, 160, "Aprons", 13, "#f4efe6");
    APRONS.forEach((a, i) => {
      const x = 236 + i * 44, y = 182;
      const owned = i === 0;
      paperBox(g, x, y, 32, 24, a.color, false);
      if (!owned) { g.fillStyle(0x000000, 0.55); g.fillRect(x, y, 32, 24); }
      text(this, x + 16, y + 30, owned ? "Yours" : "Lv " + a.level, 10, owned ? "#ffb21e" : "#b9b2a5", "center");
    });
    text(this, 232, 226, "Shop for gear and aprons: coming in a later step.", 10, "#b9b2a5");

    button(this, 412, 266, 300, 42, "Start mission", () => this.start());
    const touch = this.sys.game.device.input.touch;
    text(this, 412, 300, touch ? "Move with the arrows. Jump and Shoot on the right." : "Arrows or WASD: move and aim.  Z / Space: jump.  X / J: shoot.", 10, "#b9b2a5", "center");
    text(this, 412, 316, "Hold Jump longer to jump higher. Duck and keep holding Down to look ahead.\nJump onto a thread spool to ride it. Down hops off.", 10, "#b9b2a5", "center");
    text(this, 118, 252, "Run the counter. Grab crumbs.\nDodge drops and pests.\nCook it. Survive the Chef.", 11, "#f4efe6", "center");
  }

  start() { this.scene.start("level"); }

  update() {
    if (wasTapped("jump") || wasTapped("shoot")) this.start();
  }
}
