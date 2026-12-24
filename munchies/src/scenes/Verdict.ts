// Potato Chef tastes your order, shouts at it, and gives you a little XP.
// From level 5 on, a high-scoring order (60 or more) also earns Munchies, the in-game money.
// A finished order scoring 40 or more also earns a paper bag. Which kind is only shown when it is handed to you,
// at the pick-up window (Pickup.ts). From level 5 the bag has Munchies inside (how many is in gear.ts).
// Everything is saved here, at once, so leaving before the pick-up window never loses the bag.
// Reaching level 3, 4 or 5 brings news: the free hot sauce, a hint that something is hidden, and the shop.
//
// Made for a phone: big letters and big buttons, all inside the 540 x 360 safe area (see view.ts).
// Wider screens just show more kitchen wall on both sides.

import Phaser from "phaser";
import { uiCamera, H } from "../view";
import { markScene } from "../shell";
import { text, arcade, button, YELLOW, CREAM, DIM } from "../ui";
import { paperBox, brickTile, CHAR_BIG } from "../art";
import { load, store, levelOf, xpForLevel, MAX_LEVEL, type BagKey } from "../save";
import { wasTapped, clearAll } from "../input";
import { SAUCE_LEVEL, TONGS_LEVEL, MUNCHIES_LEVEL, BAG_MUNCHIES } from "../gear";
import { play, speak, hush } from "../sound/engine";
import type { Dish } from "./Cook";
import type { Result } from "./Level";
import type { Handover } from "./Pickup";

const READY_AFTER = 1500; // ms before the buttons work, so a tap meant for the last basket can't skip what Potato Chef said
const LEFT = 78;          // middle of the left column: Potato Chef, and the bag under him
const RIGHT = 160;        // left edge of the right column: the numbers
const BAG_Y = 236;        // middle of the bag

// Potato Chef's lines. Original jokes, written for this game: a kitchen boss who shouts like the angriest chef on
// television (no real person's words are used). He owns the kitchen, shouts at everything, and cries when nobody
// looks. The swearing is bleeped: parental guidance suggested, not required.
const LINES = {
  failed: [
    "FIFTEEN hearts! You had FIFTEEN! The roaches are putting your name on the STAFF BOARD!",
    "You didn't even reach the FRYER! I've seen MOP BUCKETS with more hustle! Clock out. ...Then clock back in.",
    "I waited at the window. Nobody came. I'm NOT crying. It's the onions. We don't even SERVE onions.",
  ],
  empty: [
    "An EMPTY basket?! You fried me a basket of AIR! Hot, greasy AIR!",
    "Where are the potatoes?! You walked past a whole KITCHEN of them! What the [BLEEP] were you grabbing?!",
  ],
  burnt: [
    "Did you fry it or CREMATE it?! I'm a POTATO! That's FAMILY in there!",
    "BURNT! That's not a fry, that's a [BLEEP]ing CRAYON!",
    "This isn't food. This is EVIDENCE. Bag it. No, the OTHER kind of bag.",
  ],
  raw: [
    "RAW! It's still got DIRT on it! It's still got HOPES and DREAMS!",
    "I said FRY it! Not show it a PICTURE of the fryer!",
  ],
  bad: [
    "Edible. BARELY. The way a napkin is edible.",
    "My HAT has more flavour than this! And my hat is PAPER!",
    "Who trained you? I want a NAME. I want to scream at them TOO.",
  ],
  ok: [
    "Hmph. Not a disaster. Don't put it on a [BLEEP]ing T-shirt.",
    "Almost good. ALMOST! The saddest word in my kitchen.",
    "I've had worse. Not today. But I HAVE.",
  ],
  great: [
    "...Fine. That's actually GOOD. Tell NO ONE I said that.",
    "Golden. Crispy. I'm not crying. YOU'RE crying. Get the [BLEEP] out. ...Good job.",
    "WELL. Somebody's been practising. Don't get COMFORTABLE.",
  ],
};

function pick(list: string[]) { return list[Math.floor(Math.random() * list.length)]; }

/** Which bag an order earns (or none below 40). One roll: better orders have a chance at rarer bags. */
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
  private handover: Handover | null = null; // the bag waiting at the pick-up window, if this order earned one

  init(d: Dish | Result) {
    const x = d as Partial<Dish> & Result; // a failed shift arrives without frying results
    this.d = { ...x, pulls: x.pulls ?? [], burnt: x.burnt ?? 0, raw: x.raw ?? 0, score: x.score ?? 0 };
  }

  create() {
    markScene("verdict");
    uiCamera(this);
    clearAll();
    this.age = 0; this.ready = false; this.buttons = []; this.handover = null;
    const d = this.d;
    const save = load();
    const before = levelOf(save.xp);

    // Tiny XP, as asked: a little for trying, more for a good order.
    const xp = d.failed ? 3 : 5 + Math.round(d.score / 4);
    const munchies = before >= MUNCHIES_LEVEL && !d.failed && d.score >= 60 ? Math.round(d.score / 10) : 0;
    const bag = d.failed ? null : rollBag(d.score);
    const inBag = bag && before >= MUNCHIES_LEVEL ? BAG_MUNCHIES[bag] : 0; // Munchies inside the bag, once Munchies have started
    save.xp += xp; save.munchies += munchies + inBag; save.missions += 1;
    if (!d.failed) save.best = Math.max(save.best, d.score);
    if (bag) save.bags[bag] += 1;
    store(save); // saved now, so leaving early never loses the bag
    if (bag) this.handover = { bag, inside: inBag };
    const after = levelOf(save.xp);
    // News that comes with a new level (only one at a time: the levels are far apart).
    const reached = (level: number) => before < level && after >= level;
    const news = reached(SAUCE_LEVEL) ? "sauce" : reached(TONGS_LEVEL) ? "tongs" : reached(MUNCHIES_LEVEL) ? "shop" : "";

    const line = news === "sauce" ? "HERE. HOT SAUCE. Stop TICKLING the roaches with ketchup!" // he hands over the hot sauce himself
      : d.failed ? pick(LINES.failed)
      : !d.spuds ? pick(LINES.empty)
      : d.score >= 85 ? pick(LINES.great)
      : d.score >= 60 ? pick(LINES.ok)
      : d.burnt >= 2 ? pick(LINES.burnt)
      : d.raw >= 2 ? pick(LINES.raw)
      : pick(LINES.bad);

    // The kitchen wall (from -270 to 810: covers the widest screen), with a dark card in the middle.
    this.cameras.main.setBackgroundColor("#0b0916");
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricks").setOrigin(0, 0);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.25); g.fillRect(-270, 0, 1080, H);
    g.fillStyle(0x06030a, 1); g.fillRect(4, 4, 532, 352);
    g.fillStyle(0x15112a, 0.93); g.fillRect(6, 6, 528, 348); // dark card, bricks just showing through

    // Potato Chef, with a little angry shake while he shouts.
    const chef = this.add.image(LEFT, 84, "boss").setScale(CHAR_BIG);
    this.tweens.add({ targets: chef, angle: { from: -3, to: 3 }, duration: 200, yoyo: true, repeat: 4, onComplete: () => chef.setAngle(0) });

    // The headline.
    arcade(this, RIGHT - 4, 14, d.failed ? "SHIFT FAILED" : `ORDER ${d.score}/100`, 24, d.failed ? "#f0674c" : YELLOW);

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
      sauce: ["NEW: HOT SAUCE!", "Your squirts hit harder and go through pests."],
      tongs: ["PSST...", "Something useful is hidden in the kitchen."],
      shop: ["THE SHOP IS OPEN!", "Good orders and bags now pay Munchies."],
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

    // How the shift went, as small pictures with numbers: potatoes brought, hearts left, pests burst.
    if (!d.failed) {
      const sy = news ? 254 : hint ? 246 : 224;
      let sx = RIGHT;
      const stat = (key: string, scale: number, s: string) => {
        g.fillStyle(0x3a2f63, 1); g.fillRect(sx - 3, sy - 2, 26, 22); // a lighter tile, so dark pictures (the roach) still show
        this.add.image(sx + 10, sy + 9, key).setScale(scale);
        const t = arcade(this, sx + 30, sy + 1, s, 12, CREAM);
        sx += 30 + t.width + 18;
      };
      stat("spud", 1.5, `${d.spuds}/${d.spudsTotal}`);
      stat("heart", 1, `${d.hearts}/${d.heartsMax}`);
      stat("roachA", 0.5, String(d.pests));
    }

    // Under Potato Chef: your bag is waiting at the pick-up window, or why there is none.
    if (bag) {
      arcade(this, LEFT, 170, "YOUR BAG\nIS READY", 12, YELLOW, "center");
      const m = this.add.image(LEFT, BAG_Y + 22, "bagMystery").setOrigin(0.5, 1).setScale(4 / 3);
      this.tweens.add({ targets: m, angle: { from: 0, to: 6 }, duration: 90, yoyo: true, repeat: 3, loop: -1, loopDelay: 900 }); // it rustles now and then
    } else if (!d.failed) {
      arcade(this, LEFT, 176, "NO BAG", 12, DIM, "center");
      this.add.image(LEFT, BAG_Y + 22, "bagMystery").setOrigin(0.5, 1).setScale(4 / 3).setAlpha(0.3);
    } else {
      arcade(this, LEFT, 170, "OUT OF\nHEARTS", 12, DIM, "center");
      for (let i = 0; i < 5; i++) this.add.image(LEFT + (i - 2) * 22, BAG_Y, "heartOff").setScale(1.5);
    }

    // What you hear: the points, then Potato Chef giving his opinion, then the bag (or no bag). Leaving the screen cuts him off.
    let t = 0.1;
    const then = (name: "xp" | "levelUp" | "coins" | "hotSauce" | "rustle" | "noBag", wait: number) => { play(name, { delay: t, tag: "voice" }); t += wait; };
    then("xp", 0.32);
    if (munchies) then("coins", 0.4);
    if (after > before) then("levelUp", 0.6);
    if (news === "sauce") then("hotSauce", 0.35);
    t = speak(line, t) + 0.1;
    if (bag) { then("rustle", 0.9); then("rustle", 0.9); } else if (!d.failed) then("noBag", 0);
    this.events.once("shutdown", () => hush("voice"));

    // Big buttons. They wake up after a moment (see READY_AFTER), so a stray tap can't skip this screen.
    // With a bag earned, the way on is the pick-up window, where it is handed over.
    this.buttons = bag ? [
      button(this, 340, 316, 376, 60, "To the pick-up window", () => this.go("pickup"), undefined, 16),
      button(this, 74, 316, 128, 60, "Menu", () => this.go("menu"), 0xc9c3b5, 16),
    ] : [
      button(this, 354, 316, 348, 60, "Go again", () => this.go("level"), undefined, 20),
      button(this, 86, 316, 150, 60, "Menu", () => this.go("menu"), 0xc9c3b5, 16),
    ];
    this.buttons.forEach(b => b.setAlpha(0.4));
  }

  private go(scene: string) {
    if (!this.ready) return;
    if (scene === "pickup" && this.handover) this.scene.start("pickup", this.handover);
    else this.scene.start(scene, {}); // ({} on purpose: without it Phaser would hand that screen whatever it was given the time before)
  }

  update(_t: number, delta: number) {
    this.age += delta;
    if (!this.ready && this.age >= READY_AFTER) { this.ready = true; this.buttons.forEach(b => b.setAlpha(1)); }
    // Keys and buttons only work after a moment, so a press meant for the last basket doesn't skip what the Chef said.
    const jump = wasTapped("jump"), shoot = wasTapped("shoot");
    if ((jump || shoot) && this.ready) this.go(this.handover ? "pickup" : "level");
  }
}
