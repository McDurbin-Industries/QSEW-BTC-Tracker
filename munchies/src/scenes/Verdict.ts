// Potato Chef tastes your dish, shouts at it, and gives you a little XP.
// From level 5 on, a high-scoring dish (60 or more) also earns Munchies, the in-game money.
// A finished dish scoring 40 or more also wins a paper bag. You only see which kind when it is handed to you.

import Phaser from "phaser";
import { uiCamera } from "../view";
import { markScene } from "../shell";
import { text, button } from "../ui";
import { paperBox, brickTile, BAGS } from "../art";
import { load, store, levelOf, xpForLevel, MAX_LEVEL, type BagKey } from "../save";
import { wasTapped, clearAll } from "../input";
import type { Dish } from "./Cook";
import type { Result } from "./Level";

// Potato Chef's lines. Original jokes, written for this game.
// He owns the kitchen, shouts at everything, and cries when nobody looks.
const LINES = {
  failed: [
    "YOU DIDN'T EVEN REACH THE STOVE! The ants are laughing at you. I can hear them!",
    "OUT OF HEARTS? Before the COOKING? Get out of my kitchen. ...Then come back.",
    "I waited at the pan. Nobody came. I'm NOT crying. It's onion. I'm a potato.",
  ],
  empty: [
    "AN EMPTY BOTTLE CAP?! You served me AIR! Warm air! From a CANDLE!",
    "Where is the food?! I can see the bottom of the pan! I HATE seeing the bottom!",
  ],
  burnt: [
    "THIS ISN'T FOOD! THIS IS EVIDENCE!",
    "Did you cook it or set it on FIRE? Don't answer. I can SMELL the answer!",
    "BURNT! Charcoal! Ashes! I'm a potato, I know what a fryer does to you!",
  ],
  raw: [
    "IT'S RAW! It's so raw it's still asking for DIRECTIONS!",
    "I said COOK it, not WARM it! Those are DIFFERENT WORDS!",
  ],
  bad: [
    "Edible. BARELY. The way a sock is edible!",
    "My HAT has more flavour than this! And my hat is PAPER!",
    "Who taught you to cook? I want their NAME! I want to SHOUT at them too!",
  ],
  ok: [
    "Hmph. Not terrible. DON'T let it go to your head!",
    "Almost good. ALMOST! The saddest word in my kitchen!",
    "I've had worse. Not today. But I HAVE.",
  ],
  great: [
    "...Fine. That's actually GOOD. Tell NO ONE I said so!",
    "Golden. Crispy. I'm not crying. YOU'RE crying. Get out.",
    "WELL. Somebody's been practising. Don't get COMFORTABLE!",
  ],
};

function pick(list: string[]) { return list[Math.floor(Math.random() * list.length)]; }

/** Which bag a dish wins (or none below 40). One roll: better dishes have a chance at rarer bags. */
export function rollBag(score: number, roll = Math.random()): BagKey | null {
  if (score < 40) return null;
  if (score >= 90 && roll < 0.05) return "legendary";
  if (score >= 75 && roll < 0.20) return "epic";
  if (score >= 55 && roll < 0.45) return "rare";
  return "common";
}

export class Verdict extends Phaser.Scene {
  constructor() { super("verdict"); }
  private d!: Dish;
  private readyAt = 0;

  init(d: Dish | Result) {
    const x = d as Partial<Dish> & Result; // a failed mission arrives without cooking results
    this.d = { ...x, flips: x.flips ?? [], burnt: x.burnt ?? 0, raw: x.raw ?? 0, score: x.score ?? 0 };
  }

  create() {
    markScene("verdict");
    uiCamera(this);
    clearAll();
    this.readyAt = this.time.now + 1500;
    const d = this.d;
    const save = load();
    const before = levelOf(save.xp);

    // Tiny XP, as asked: a little for trying, more for a good dish.
    const xp = d.failed ? 3 : 5 + Math.round(d.score / 4);
    const munchies = before >= 5 && !d.failed && d.score >= 60 ? Math.round(d.score / 10) : 0;
    const bag = d.failed ? null : rollBag(d.score);
    save.xp += xp; save.munchies += munchies; save.missions += 1;
    if (!d.failed) save.best = Math.max(save.best, d.score);
    if (bag) save.bags[bag] += 1;
    store(save); // saved now, so leaving early never loses the bag
    const after = levelOf(save.xp);

    const line = d.failed ? pick(LINES.failed)
      : !d.crumbs ? pick(LINES.empty)
      : d.score >= 85 ? pick(LINES.great)
      : d.score >= 60 ? pick(LINES.ok)
      : d.burnt >= 2 ? pick(LINES.burnt)
      : d.raw >= 2 ? pick(LINES.raw)
      : pick(LINES.bad);

    // Purple brick kitchen wall behind a dark panel.
    brickTile(this);
    this.add.tileSprite(320, 180, 640, 360, "bricks");
    const g = this.add.graphics();
    g.fillStyle(0x14121a, 1).fillRect(18, 12, 604, 336);
    g.fillStyle(0x15112a, 0.88).fillRect(20, 14, 600, 332); // dark panel, bricks just showing through

    // Potato Chef, with a little angry shake while he shouts.
    const chef = this.add.image(112, 150, "boss").setScale(1.4);
    this.tweens.add({ targets: chef, angle: { from: -3, to: 3 }, duration: 200, yoyo: true, repeat: 4 });

    // Speech bubble.
    paperBox(g, 222, 28, 382, 92, 0xf3efe4);
    g.fillStyle(0x14121a, 1); g.fillTriangle(220, 62, 220, 92, 190, 84);
    g.fillStyle(0xf3efe4, 1); g.fillTriangle(222, 66, 222, 88, 196, 82);
    text(this, 234, 34, "Potato Chef says:", 11, "#c0392b").setStroke("#f3efe4", 0);
    text(this, 234, 52, line, 14, "#14121a").setStroke("#f3efe4", 0).setWordWrapWidth(358);

    const x0 = 232, y0 = 132;
    text(this, x0, y0, d.failed ? "Mission failed" : `Dish score: ${d.score} / 100`, 20, d.failed ? "#e04a2f" : "#ffd23f");
    if (!d.failed) text(this, x0, y0 + 28, `Crumbs ${d.crumbs}/${d.crumbsTotal}   Pests popped ${d.pests}   Hearts left ${d.hearts}/${d.heartsMax}`, 11, "#b9b2a5");
    text(this, x0, y0 + 46, `+${xp} XP` + (munchies ? `   +${munchies} Munchies` : ""), 16, "#6fcf4a");
    if (after > before) {
      const up = text(this, x0, y0 + 70, `Level up! You are now level ${after}.`, 16, "#ffd23f");
      this.tweens.add({ targets: up, scale: { from: 0.7, to: 1 }, duration: 300, ease: "Back.easeOut" });
    } else if (after < MAX_LEVEL) {
      text(this, x0, y0 + 70, `${xpForLevel(after + 1) - save.xp} XP to level ${after + 1}.`, 12, "#b9b2a5");
    }
    if (after >= 5 && !munchies && !d.failed) text(this, x0, y0 + 92, "Score 60 or more to earn Munchies.", 11, "#b9b2a5");
    if (after < 5) text(this, x0, y0 + 92, "Munchies (the in-game money) start at level 5.", 11, "#b9b2a5");

    // The bag, under Potato Chef.
    if (bag) this.revealBag(bag);
    else if (!d.failed) text(this, 112, 262, "No bag this time.\nScore 40 or more\nto earn one.", 11, "#b9b2a5", "center");

    button(this, 330, 304, 190, 44, "Go again", () => this.scene.start("level"));
    button(this, 520, 304, 140, 44, "Menu", () => this.scene.start("menu"), 0xc9c3b5);
  }

  /** The closed bag shakes, then pops open to show which kind it is. */
  private revealBag(kind: BagKey) {
    const info = BAGS.find(b => b.key === kind)!;
    const label = text(this, 112, 238, "He hands you a bag...", 10, "#f4efe6", "center");
    const bag = this.add.image(112, 296, "bagMystery").setScale(1.3).setDepth(1);
    this.tweens.add({
      targets: bag, angle: { from: -10, to: 10 }, duration: 90, yoyo: true, repeat: 3,
      onComplete: () => {
        bag.setAngle(0);
        this.tweens.add({
          targets: bag, scale: 0, duration: 120, ease: "Quad.easeIn",
          onComplete: () => {
            bag.setTexture("bag_" + kind);
            const glow = this.add.graphics().setDepth(0.5); // a coloured tile behind the bag, like on the team's site
            glow.fillStyle(0x14121a, 1).fillRect(112 - 40, 296 - 36, 80, 72);
            glow.fillStyle(info.color, 1).fillRect(112 - 38, 296 - 34, 76, 68);
            this.tweens.add({ targets: bag, scale: 1.3, duration: 260, ease: "Back.easeOut" });
            label.setText(info.name + " bag!").setColor(info.m).setFontSize(14);
            if (kind === "epic" || kind === "legendary") this.sparkle(112, 296, info.m);
          },
        });
      },
    });
  }

  private sparkle(x: number, y: number, color: string) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const s = text(this, x, y, "*", 14, color, "center").setDepth(2);
      this.tweens.add({ targets: s, x: x + Math.cos(a) * 44, y: y + Math.sin(a) * 38 - 8, alpha: 0, duration: 700, ease: "Quad.easeOut", onComplete: () => s.destroy() });
    }
  }

  update(time: number) {
    // Keys only work after a moment, so a flip pressed too late doesn't skip what the Chef said.
    const go = wasTapped("jump") || wasTapped("shoot");
    if (go && time > this.readyAt) this.scene.start("level");
  }
}
