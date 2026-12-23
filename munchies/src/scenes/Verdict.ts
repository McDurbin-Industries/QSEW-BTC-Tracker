// Potato Chef tastes your dish, shouts at it, and gives you a little XP.
// From level 5 on, a high-scoring dish (60 or more) also earns Munchies, the in-game money.
// A finished dish scoring 40 or more also wins a paper bag. You only see which kind when it is handed to you.
// From level 5 the bag has Munchies inside (how many is in gear.ts).
// Reaching level 3, 4 or 5 brings news: the free toothpick spear, a hint that something is hidden, and the shop.
//
// Made for a phone: big letters and two big buttons, all inside the 540 x 360 safe area (see view.ts).
// Wider screens just show more kitchen wall on both sides.

import Phaser from "phaser";
import { uiCamera, H } from "../view";
import { markScene, vibrate } from "../shell";
import { text, arcade, button, YELLOW, CREAM, DIM } from "../ui";
import { paperBox, brickTile, BAGS, CHAR_BIG } from "../art";
import { load, store, levelOf, xpForLevel, MAX_LEVEL, type BagKey } from "../save";
import { wasTapped, clearAll } from "../input";
import { SPEAR_LEVEL, MAGNET_LEVEL, MUNCHIES_LEVEL, BAG_MUNCHIES, LIVES } from "../gear";
import type { Dish } from "./Cook";
import type { Result } from "./Level";

const READY_AFTER = 1500; // ms before "go again" works, so a tap meant for the last flip can't skip what Potato Chef said
const LEFT = 78;          // middle of the left column: Potato Chef, and the bag under him
const RIGHT = 160;        // left edge of the right column: the numbers
const BAG_Y = 238;        // middle of the bag

// Potato Chef's lines. Original jokes, written for this game.
// He owns the kitchen, shouts at everything, and cries when nobody looks.
const LINES = {
  failed: [
    "YOU DIDN'T EVEN REACH THE STOVE! The ants are laughing at you. I can hear them!",
    "FIVE LIVES and you used them ALL? Before the COOKING? Get out of my kitchen. ...Then come back.",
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
  private age = 0;        // ms since this screen opened. (Counted here because the scene's own clock is stale inside create.)
  private ready = false;  // true once the buttons and keys work
  private buttons: Phaser.GameObjects.Container[] = [];

  init(d: Dish | Result) {
    const x = d as Partial<Dish> & Result; // a failed mission arrives without cooking results
    this.d = { ...x, flips: x.flips ?? [], burnt: x.burnt ?? 0, raw: x.raw ?? 0, score: x.score ?? 0 };
  }

  create() {
    markScene("verdict");
    uiCamera(this);
    clearAll();
    this.age = 0; this.ready = false; this.buttons = [];
    const d = this.d;
    const save = load();
    const before = levelOf(save.xp);

    // Tiny XP, as asked: a little for trying, more for a good dish.
    const xp = d.failed ? 3 : 5 + Math.round(d.score / 4);
    const munchies = before >= MUNCHIES_LEVEL && !d.failed && d.score >= 60 ? Math.round(d.score / 10) : 0;
    const bag = d.failed ? null : rollBag(d.score);
    const inBag = bag && before >= MUNCHIES_LEVEL ? BAG_MUNCHIES[bag] : 0; // Munchies inside the bag, once Munchies have started
    save.xp += xp; save.munchies += munchies + inBag; save.missions += 1;
    if (!d.failed) save.best = Math.max(save.best, d.score);
    if (bag) save.bags[bag] += 1;
    store(save); // saved now, so leaving early never loses the bag
    const after = levelOf(save.xp);
    // News that comes with a new level (only one at a time: the levels are far apart).
    const reached = (level: number) => before < level && after >= level;
    const news = reached(SPEAR_LEVEL) ? "spear" : reached(MAGNET_LEVEL) ? "magnet" : reached(MUNCHIES_LEVEL) ? "shop" : "";

    const line = news === "spear" ? "HERE. A TOOTHPICK. Stop TICKLING the ants with peas!" // he hands over the spear himself
      : d.failed ? pick(LINES.failed)
      : !d.crumbs ? pick(LINES.empty)
      : d.score >= 85 ? pick(LINES.great)
      : d.score >= 60 ? pick(LINES.ok)
      : d.burnt >= 2 ? pick(LINES.burnt)
      : d.raw >= 2 ? pick(LINES.raw)
      : pick(LINES.bad);

    // Purple brick kitchen wall (from -270 to 810: covers the widest screen), with a dark card in the middle.
    this.cameras.main.setBackgroundColor("#0b0916");
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricks").setOrigin(0, 0);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3); g.fillRect(-270, 0, 1080, H);
    g.fillStyle(0x14121a, 1); g.fillRect(4, 4, 532, 352);
    g.fillStyle(0x15112a, 0.93); g.fillRect(6, 6, 528, 348); // dark card, bricks just showing through

    // Potato Chef, with a little angry shake while he shouts.
    const chef = this.add.image(LEFT, 84, "boss").setScale(CHAR_BIG);
    this.tweens.add({ targets: chef, angle: { from: -3, to: 3 }, duration: 200, yoyo: true, repeat: 4, onComplete: () => chef.setAngle(0) });

    // The headline.
    arcade(this, RIGHT - 4, 14, d.failed ? "MISSION FAILED" : `DISH ${d.score}/100`, 24, d.failed ? "#f0674c" : YELLOW);

    // What he says, in a speech bubble. The bubble grows to fit up to three lines.
    const BX = 154, BY = 52, BW = 376;
    arcade(this, BX + 12, BY + 9, "POTATO CHEF", 12, "#c0392b").setStroke("#f3efe4", 0);
    let size = 17;
    const say = text(this, BX + 12, BY + 28, line, size, "#14121a").setStroke("#f3efe4", 0).setWordWrapWidth(BW - 24);
    while (say.height > 62 && size > 13) say.setFontSize(--size); // a long line on a phone with wide letters: shrink a little rather than spill out
    const BH = Math.max(88, 28 + say.height + 10);
    paperBox(g, BX, BY, BW, BH, 0xf3efe4);
    g.fillStyle(0x14121a, 1); g.fillTriangle(BX - 2, BY + 30, BX - 2, BY + 58, BX - 22, BY + 47);
    g.fillStyle(0xf3efe4, 1); g.fillTriangle(BX, BY + 34, BX, BY + 54, BX - 16, BY + 46);

    // What you earned.
    const y0 = 158;
    const xpText = arcade(this, RIGHT, y0, `+${xp} XP`, 16, "#6fcf4a");
    if (munchies) arcade(this, RIGHT + xpText.width + 20, y0, `+${munchies} MUNCHIES`, 16, YELLOW);
    if (after > before) {
      const up = arcade(this, RIGHT, y0 + 26, `LEVEL UP! NOW LEVEL ${after}`, 16, YELLOW);
      this.tweens.add({ targets: up, scale: { from: 0.7, to: 1 }, duration: 300, ease: "Back.easeOut" });
    } else if (after < MAX_LEVEL) {
      text(this, RIGHT, y0 + 26, `${xpForLevel(after + 1) - save.xp} XP to level ${after + 1}.`, 16, CREAM);
    }
    // Under that: news if a new level brought some; otherwise one short hint at most (how to earn a bag, or when Munchies start).
    const NEWS: Record<string, [string, string]> = {
      spear: ["NEW: TOOTHPICK SPEAR!", "Your shots hit harder and go through pests."],
      magnet: ["PSST...", "Something useful is hidden in the kitchen."],
      shop: ["THE SHOP IS OPEN!", "Good dishes and bags now pay Munchies."],
    };
    const hint = news ? ""
      : !d.failed && !bag ? "Score 40 or more to earn a bag."
      : after < MUNCHIES_LEVEL ? `Munchies (game money) start at level ${MUNCHIES_LEVEL}.`
      : !munchies && !d.failed ? "Score 60 or more to earn Munchies."
      : "";
    if (news) {
      arcade(this, RIGHT, y0 + 53, NEWS[news][0], 12, YELLOW);
      text(this, RIGHT, y0 + 69, NEWS[news][1], 16, CREAM).setWordWrapWidth(366);
    } else if (hint) text(this, RIGHT, y0 + 52, hint, 16, DIM).setWordWrapWidth(366);

    // How the mission went, as small pictures with numbers: crumbs brought, lives left, pests popped.
    if (!d.failed) {
      const sy = news ? 254 : hint ? 246 : 224;
      let sx = RIGHT;
      const stat = (key: string, scale: number, s: string) => {
        g.fillStyle(0x3a2f63, 1); g.fillRect(sx - 3, sy - 2, 26, 22); // a lighter tile, so dark pictures (the ant) still show
        this.add.image(sx + 10, sy + 9, key).setScale(scale);
        const t = arcade(this, sx + 30, sy + 1, s, 12, CREAM);
        sx += 30 + t.width + 18;
      };
      stat("crumb", 0.55, `${d.crumbs}/${d.crumbsTotal}`);
      stat("life", 0.5, `${d.lives ?? LIVES}/${LIVES}`);
      stat("antA", 0.5, String(d.pests));
    }

    // Under Potato Chef: the bag he hands over, or why there is none.
    if (bag) this.revealBag(bag, inBag);
    else if (!d.failed) {
      arcade(this, LEFT, 172, "NO BAG", 12, DIM, "center");
      this.add.image(LEFT, BAG_Y, "bagMystery").setScale(1.3).setAlpha(0.3);
    } else {
      arcade(this, LEFT, 166, "OUT OF\nLIVES", 12, DIM, "center");
      for (let i = 0; i < LIVES; i++) this.add.image(LEFT + (i - (LIVES - 1) / 2) * 24, BAG_Y, "life").setScale(0.5).setAlpha(0.3);
    }

    // Two big buttons. They wake up after a moment (see READY_AFTER), so a stray tap can't skip this screen.
    this.buttons = [
      button(this, 354, 316, 348, 60, "Go again", () => this.go("level"), undefined, 20),
      button(this, 86, 316, 150, 60, "Menu", () => this.go("menu"), 0xc9c3b5, 16),
    ];
    this.buttons.forEach(b => b.setAlpha(0.4));
  }

  private go(scene: string) {
    if (this.ready) this.scene.start(scene);
  }

  /** The closed bag shakes, then pops open to show which kind it is. */
  private revealBag(kind: BagKey, inside: number) {
    const info = BAGS.find(b => b.key === kind)!;
    const label = text(this, LEFT, 158, "He hands\nyou a bag...", 16, CREAM, "center");
    const bag = this.add.image(LEFT, BAG_Y, "bagMystery").setScale(1.3).setDepth(1);
    this.tweens.add({
      targets: bag, angle: { from: -10, to: 10 }, duration: 90, yoyo: true, repeat: 3,
      onComplete: () => {
        bag.setAngle(0);
        this.tweens.add({
          targets: bag, scale: 0, duration: 120, ease: "Quad.easeIn",
          onComplete: () => {
            bag.setTexture("bag_" + kind);
            const glow = this.add.graphics().setDepth(0.5); // a coloured tile behind the bag, like on the team's site
            glow.fillStyle(0x14121a, 1); glow.fillRect(LEFT - 42, BAG_Y - 38, 84, 76);
            glow.fillStyle(info.color, 1); glow.fillRect(LEFT - 40, BAG_Y - 36, 80, 72);
            glow.fillStyle(0xffffff, 0.16); glow.fillRect(LEFT - 40, BAG_Y - 36, 80, 4);
            this.tweens.add({ targets: bag, scale: 1.3, duration: 260, ease: "Back.easeOut" });
            label.destroy();
            // Its name, and from level 5 how many Munchies were inside (with a coin beside the number).
            const second = inside ? `BAG! +${inside}` : "BAG!";
            const cx = inside ? LEFT - 10 : LEFT;
            arcade(this, cx, 162, info.name.toUpperCase() + "\n" + second, 12, info.m, "center");
            if (inside) this.add.image(cx + second.length * 6 + 11, 191, "coin").setScale(0.8);
            vibrate([20, 40, 30]);
            if (kind === "epic" || kind === "legendary") this.sparkle(LEFT, BAG_Y, info.m);
          },
        });
      },
    });
  }

  private sparkle(x: number, y: number, color: string) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const s = text(this, x, y, "*", 16, color, "center").setDepth(2);
      this.tweens.add({ targets: s, x: x + Math.cos(a) * 48, y: y + Math.sin(a) * 40 - 8, alpha: 0, duration: 700, ease: "Quad.easeOut", onComplete: () => s.destroy() });
    }
  }

  update(_t: number, delta: number) {
    this.age += delta;
    if (!this.ready && this.age >= READY_AFTER) { this.ready = true; this.buttons.forEach(b => b.setAlpha(1)); }
    // Keys and buttons only work after a moment, so a flip pressed too late doesn't skip what the Chef said.
    const jump = wasTapped("jump"), shoot = wasTapped("shoot");
    if ((jump || shoot) && this.ready) this.scene.start("level");
  }
}
