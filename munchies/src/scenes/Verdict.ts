// The Chef tastes your dish, insults it, and gives you a little XP.
// From level 5 on, a high-scoring dish (60 or more) also earns Munchies, the in-game money.

import Phaser from "phaser";
import { text, button } from "../ui";
import { paperBox } from "../art";
import { load, store, levelOf, xpForLevel, MAX_LEVEL } from "../save";
import { wasTapped, clearAll } from "../input";
import type { Dish } from "./Cook";
import type { Result } from "./Level";

// The Chef's lines. Original jokes, written for this game.
const LINES = {
  failed: [
    "You didn't even reach the stove. The ants are laughing at you.",
    "Out of hearts before the cooking started? Impressive. Impressively bad.",
    "I waited at the pan. Nobody came. Story of my life.",
  ],
  empty: [
    "An empty bottle cap. Bold choice. Wrong, but bold.",
    "You served me air. Warm air. From a candle.",
  ],
  burnt: [
    "This isn't food, it's evidence.",
    "Did you cook this, or just threaten it with fire?",
    "Charcoal called. It wants its look back.",
  ],
  raw: [
    "It's so raw it's still asking for directions.",
    "Warm it up? I said COOK it. Those are different words.",
  ],
  bad: [
    "Edible. Barely. The way a sock is edible.",
    "My plastic base has more flavour than this.",
    "I've tasted better from the bottom of the toy box.",
  ],
  ok: [
    "Hmph. Not terrible. Don't let it go to your hat.",
    "Almost good. 'Almost' is the saddest word in a kitchen.",
    "I've had worse. Not recently, but I have.",
  ],
  great: [
    "...Fine. That's actually good. Tell no one I said so.",
    "Golden. Crispy. I hate that I like it.",
    "Well. Somebody's been practising. Don't get comfortable.",
  ],
};

function pick(list: string[]) { return list[Math.floor(Math.random() * list.length)]; }

export class Verdict extends Phaser.Scene {
  constructor() { super("verdict"); }
  private d!: Dish;
  private readyAt = 0;

  init(d: Dish | Result) {
    const x = d as Partial<Dish> & Result; // a failed mission arrives without cooking results
    this.d = { ...x, flips: x.flips ?? [], burnt: x.burnt ?? 0, raw: x.raw ?? 0, score: x.score ?? 0 };
  }

  create() {
    clearAll();
    this.readyAt = this.time.now + 1500;
    const d = this.d;
    const save = load();
    const before = levelOf(save.xp);

    // Tiny XP, as asked: a little for trying, more for a good dish.
    const xp = d.failed ? 3 : 5 + Math.round(d.score / 4);
    const munchies = before >= 5 && !d.failed && d.score >= 60 ? Math.round(d.score / 10) : 0;
    save.xp += xp; save.munchies += munchies; save.missions += 1;
    if (!d.failed) save.best = Math.max(save.best, d.score);
    store(save);
    const after = levelOf(save.xp);

    const line = d.failed ? pick(LINES.failed)
      : !d.crumbs ? pick(LINES.empty)
      : d.score >= 85 ? pick(LINES.great)
      : d.score >= 60 ? pick(LINES.ok)
      : d.burnt >= 2 ? pick(LINES.burnt)
      : d.raw >= 2 ? pick(LINES.raw)
      : pick(LINES.bad);

    this.cameras.main.setBackgroundColor("#0c0b10");
    const g = this.add.graphics();
    paperBox(g, 20, 16, 600, 328, 0x17151f, false);

    // The Chef, big, with a little head shake while he talks.
    const chef = this.add.image(118, 200, "boss").setScale(2);
    this.tweens.add({ targets: chef, angle: { from: -3, to: 3 }, duration: 260, yoyo: true, repeat: 3 });

    // Speech bubble, cut from paper.
    paperBox(g, 226, 36, 370, 96, 0xfbf7ee);
    g.fillStyle(0xfbf7ee, 1); g.fillTriangle(226, 96, 226, 122, 200, 118);
    text(this, 240, 44, "Chef says:", 12, "#7a4a26").setStroke("#fbf7ee", 0);
    text(this, 240, 62, line, 15, "#1d1a22").setStroke("#fbf7ee", 0).setWordWrapWidth(344);

    const y0 = 150;
    text(this, 232, y0, d.failed ? "Mission failed" : `Dish score: ${d.score} / 100`, 20, d.failed ? "#e04a2f" : "#ffb21e");
    if (!d.failed) text(this, 232, y0 + 28, `Crumbs ${d.crumbs}/${d.crumbsTotal}   Pests popped ${d.pests}   Hearts left ${d.hearts}/${d.heartsMax}`, 11, "#b9b2a5");
    text(this, 232, y0 + 48, `+${xp} XP` + (munchies ? `   +${munchies} Munchies` : ""), 16, "#6fcf4a");
    if (after > before) {
      const up = text(this, 232, y0 + 72, `Level up! You are now level ${after}.`, 16, "#ffb21e");
      this.tweens.add({ targets: up, scale: { from: 0.7, to: 1 }, duration: 300, ease: "Back.easeOut" });
    } else if (after < MAX_LEVEL) {
      text(this, 232, y0 + 72, `${xpForLevel(after + 1) - save.xp} XP to level ${after + 1}.`, 12, "#b9b2a5");
    }
    if (after >= 5 && !munchies && !d.failed) text(this, 232, y0 + 94, "Score 60 or more to earn Munchies.", 11, "#b9b2a5");
    if (after < 5) text(this, 232, y0 + 94, "Munchies (the in-game money) start at level 5.", 11, "#b9b2a5");

    button(this, 330, 300, 190, 44, "Go again", () => this.scene.start("level"));
    button(this, 520, 300, 140, 44, "Menu", () => this.scene.start("menu"), 0xc9c3b5);
  }

  update(time: number) {
    // Keys only work after a moment, so a flip pressed too late doesn't skip what the Chef said.
    const go = wasTapped("jump") || wasTapped("shoot");
    if (go && time > this.readyAt) this.scene.start("level");
  }
}
