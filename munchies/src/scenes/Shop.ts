// The shop: spend Munchies on gear and aprons, and see what you already have.
// Tap a tile to read about it. The button on the right buys it or puts it on.
// Every rule (prices, levels, what a thing does) is in gear.ts; this file only draws and listens.
//
// Made for a phone, inside the 540 x 360 safe area like the other menu screens (see view.ts):
//   top row    GEAR:   toothpick spear, the hidden item, and the three things sold for Munchies
//   next row   APRONS: all eight, with Fries Guy trying on the one you tap
//   the card:  what the tapped thing is, and the button for it
//   bottom:    BACK and START

import Phaser from "phaser";
import { uiCamera, H, SAFE_W } from "../view";
import { markScene, vibrate } from "../shell";
import { text, arcade, button, YELLOW, CREAM, DIM } from "../ui";
import { paperBox, brickTile, wornChef, FRIES, CHAR_FULL } from "../art";
import { load, store, levelOf, APRONS, type Save } from "../save";
import {
  GEAR, APRON_PRICE, SPEAR_LEVEL, MAGNET_LEVEL, MUNCHIES_LEVEL,
  canBuyGear, buyGear, canBuyApron, buyApron, wearApron, type ShopKey, type Buy,
} from "../gear";
import { wasTapped } from "../input";

const TILE = 60, STEP = 66;                 // a tile, and the distance from one tile to the next
const GEAR_X = 14, GEAR_Y = 60;
const APRON_X = 9, APRON_Y = 144;
const CARD_Y = 212, CARD_H = 78;
const ACT_X = 444, ACT_Y = 263;             // middle of the button (or the plate) on the card
const QUIET = 0xc9c3b5, FAINT = "#8f88ad", WARN = "#ff8a6a";

// What a tile shows under its picture.
interface Look { tag: string; tagColor: string; tick: boolean; locked: boolean; faded: boolean }
// What the card says about the tapped tile.
interface Info { title: string; body: string; note?: string; press?: { label: string; quiet: boolean; run: () => void }; plate?: string }

const apronOf = (id: string) => (id.startsWith("apron") ? Number(id.slice(5)) : -1);

export class Shop extends Phaser.Scene {
  constructor() { super("shop"); }

  private save!: Save;
  private lvl = 1;
  private spots = new Map<string, { x: number; y: number }>();
  private frame!: Phaser.GameObjects.Graphics;
  private detail: Phaser.GameObjects.GameObject[] = [];
  private you!: Phaser.GameObjects.Image;
  private tryOn!: Phaser.GameObjects.Text;
  private purse: Phaser.GameObjects.Text | null = null;
  private opening: { pick?: string; bought?: boolean } = {};

  // Whoever opens the shop must pass an object ({} is fine): Phaser re-uses the last one otherwise.
  init(data: { pick?: string; bought?: boolean }) { this.opening = data ?? {}; }

  create() {
    markScene("shop");
    uiCamera(this);
    wasTapped("jump"); wasTapped("shoot"); // ignore a press left over from the last screen
    this.detail = []; this.spots = new Map(); this.purse = null;
    this.save = load();
    this.lvl = levelOf(this.save.xp);

    // The kitchen wall (from -270 to 810: covers the widest screen), with a dark panel over the safe area.
    brickTile(this);
    this.add.tileSprite(-270, 0, 1080, H, "bricks").setOrigin(0, 0);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRect(-270, 0, 1080, H);
    g.fillStyle(0x14121a, 1).fillRect(-3, 0, SAFE_W + 6, H);
    g.fillStyle(0x1a1533, 1).fillRect(0, 0, SAFE_W, H);

    // ----- Top: the name of the screen, and your Munchies -----
    arcade(this, 14, 8, "SHOP", 24);
    if (this.lvl >= MUNCHIES_LEVEL) {
      this.add.image(150, 22, "coin");
      this.purse = arcade(this, 168, 14, String(this.save.munchies), 16);
      text(this, 168 + this.purse.width + 10, 12, "Munchies", 16, DIM);
    } else {
      text(this, 138, 12, `Munchies start at level ${MUNCHIES_LEVEL}.`, 16, DIM);
    }

    // ----- The two rows of tiles -----
    arcade(this, 14, 41, "GEAR", 12);
    ["spear", "magnet", ...GEAR.map(x => x.key)].forEach((id, i) => this.tile(g, id, GEAR_X + i * STEP, GEAR_Y));
    arcade(this, 14, 125, "APRONS", 12);
    APRONS.forEach((_, i) => this.tile(g, "apron" + i, APRON_X + i * STEP, APRON_Y));

    // Fries Guy, standing on a little shelf, wearing the apron you are looking at.
    paperBox(g, 420, 134, 112, 6, 0x9aa3ad, false);
    this.you = this.add.image(476, 135, wornChef(this, this.save.apron).stand).setOrigin(0.5, FRIES.oy).setScale(CHAR_FULL);
    this.tryOn = arcade(this, 426, 84, "TRY\nON", 12, FAINT, "right").setVisible(false);

    // ----- The card, the frame round the tapped tile, and the bottom buttons -----
    paperBox(g, 9, CARD_Y, 522, CARD_H, 0x221a40, false);
    this.frame = this.add.graphics().setDepth(5);
    button(this, 84, 326, 150, 54, "Back", () => this.scene.start("menu"), QUIET, 16);
    button(this, 352, 326, 348, 54, "Start", () => this.scene.start("level"), 0xd2322a, 20);

    // Start on the tile you just dealt with; otherwise on the first thing still for sale; otherwise on the spear.
    const want = this.opening.pick && this.spots.has(this.opening.pick) ? this.opening.pick
      : this.lvl >= MUNCHIES_LEVEL ? (GEAR.find(x => !this.save.gear[x.key])?.key ?? "spear")
      : "spear";
    this.pick(want);

    if (this.opening.bought) { // a little celebration on the tile you just bought
      const at = this.spots.get(want)!;
      const flash = this.add.rectangle(at.x + TILE / 2, at.y + TILE / 2, TILE, TILE, 0xffffff, 0.85).setDepth(6);
      this.tweens.add({ targets: flash, alpha: 0, duration: 420, onComplete: () => flash.destroy() });
      vibrate([15, 30, 15]);
    }
  }

  update() { wasTapped("jump"); wasTapped("shoot"); } // keys do nothing here; forget them so they can't fire on the next screen

  // ---------- Tiles ----------

  private tile(g: Phaser.GameObjects.Graphics, id: string, x: number, y: number) {
    this.spots.set(id, { x, y });
    const look = this.look(id);
    paperBox(g, x, y, TILE, TILE, look.tick || look.tag === "ON" ? 0x3a2f63 : 0x2a2247, false);
    const pic = this.picture(id, x + TILE / 2, y + 22);
    if (look.faded) pic.setAlpha(0.4);
    if (look.locked) this.add.image(x + TILE - 10, y + 11, "menuLock");
    if (look.tick) this.add.image(x + TILE / 2, y + 49, "tick");
    else arcade(this, x + TILE / 2, y + 43, look.tag, 12, look.tagColor, "center");
    // The touchable area is a little bigger than the drawn tile: fingers are less exact than a mouse.
    this.add.zone(x + TILE / 2, y + TILE / 2, STEP, TILE + 8).setInteractive({ useHandCursor: true }).on("pointerup", () => this.pick(id));
  }

  private picture(id: string, cx: number, cy: number): Phaser.GameObjects.Image | Phaser.GameObjects.Text {
    const a = apronOf(id);
    if (a >= 0) return this.add.image(cx, cy, "menuApron" + a).setScale(1.15);
    switch (id) {
      case "spear": return this.add.image(cx, cy, "spear").setAngle(-40).setScale(0.8);
      case "magnet": return this.save.gear.magnet ? this.add.image(cx, cy, "magnet") : arcade(this, cx, cy - 13, "?", 24, CREAM, "center");
      case "foil": return this.add.image(cx, cy, "heartFoil").setScale(2);
      case "hook": return this.add.image(cx, cy, "hookIcon").setScale(0.8);
      default: return this.add.image(cx, cy, "matchIcon").setScale(0.74);
    }
  }

  private priceLook(price: number, can: Buy): Look {
    if (can === "level") return { tag: String(price), tagColor: FAINT, tick: false, locked: true, faded: true };
    return { tag: String(price), tagColor: can === "ok" ? YELLOW : CREAM, tick: false, locked: false, faded: false };
  }

  private look(id: string): Look {
    const s = this.save, yours: Look = { tag: "", tagColor: CREAM, tick: true, locked: false, faded: false };
    const a = apronOf(id);
    if (a >= 0) {
      if (s.apron === a) return { tag: "ON", tagColor: YELLOW, tick: false, locked: false, faded: false };
      if (s.aprons[a]) return yours;
      if (this.lvl < APRONS[a].level) return { tag: "L" + APRONS[a].level, tagColor: FAINT, tick: false, locked: true, faded: true };
      return this.priceLook(APRON_PRICE[a], canBuyApron(s, a));
    }
    if (id === "spear") return this.lvl >= SPEAR_LEVEL ? yours : { tag: "L" + SPEAR_LEVEL, tagColor: FAINT, tick: false, locked: true, faded: true };
    if (id === "magnet") {
      if (s.gear.magnet) return yours;
      return { tag: this.lvl >= MAGNET_LEVEL ? "FIND" : "L" + MAGNET_LEVEL, tagColor: this.lvl >= MAGNET_LEVEL ? CREAM : FAINT, tick: false, locked: false, faded: false };
    }
    const item = GEAR.find(x => x.key === id)!;
    return s.gear[item.key] ? yours : this.priceLook(item.price, canBuyGear(s, item.key));
  }

  // ---------- The card ----------

  private info(id: string): Info {
    const s = this.save;
    const buying = (price: number, can: Buy, level: number, run: () => void): Partial<Info> =>
      can === "ok" ? { press: { label: "Buy " + price, quiet: false, run } }
      : can === "poor" ? { note: `NEED ${price - s.munchies} MORE`, press: { label: "Buy " + price, quiet: true, run: () => this.no() } }
      : { plate: "LEVEL " + level };

    const a = apronOf(id);
    if (a >= 0) {
      const apron = APRONS[a], title = apron.name.toUpperCase() + " APRON";
      if (s.apron === a) return { title, body: "You are wearing it. Aprons change your look only.", plate: "WEARING" };
      if (s.aprons[a]) return { title, body: "Yours. Aprons change your look only.", press: { label: "Wear", quiet: false, run: () => this.wear(a) } };
      const can = canBuyApron(s, a);
      const body = can === "level" ? `Looks only. Reach level ${apron.level} first, then it costs ${APRON_PRICE[a]} Munchies.` : "Looks only. Tap it to see it on Fries Guy.";
      return { title, body, ...buying(APRON_PRICE[a], can, apron.level, () => this.buy(id)) };
    }
    if (id === "spear") {
      return this.lvl >= SPEAR_LEVEL
        ? { title: "TOOTHPICK SPEAR", body: "Your shots hit twice as hard and go through up to 3 pests.", plate: "YOURS" }
        : { title: "TOOTHPICK SPEAR", body: `Free. Potato Chef hands it over at level ${SPEAR_LEVEL}.`, plate: "LEVEL " + SPEAR_LEVEL };
    }
    if (id === "magnet") {
      if (s.gear.magnet) return { title: "FRIDGE MAGNET", body: "Crumbs near you fly into your hands.", plate: "YOURS" };
      return this.lvl >= MAGNET_LEVEL
        ? { title: "???", body: "Hidden somewhere in the kitchen. Not for sale. Keep your eyes open.", plate: "FIND IT" }
        : { title: "???", body: `Something will be hidden in the kitchen from level ${MAGNET_LEVEL}.`, plate: "LEVEL " + MAGNET_LEVEL };
    }
    const item = GEAR.find(x => x.key === id)!;
    if (s.gear[item.key]) return { title: item.name.toUpperCase(), body: item.does, plate: "YOURS" };
    return { title: item.name.toUpperCase(), body: item.does, ...buying(item.price, canBuyGear(s, item.key), MUNCHIES_LEVEL, () => this.buy(id)) };
  }

  private pick(id: string) {
    const at = this.spots.get(id)!;
    this.frame.clear().fillStyle(0xffd23f, 1)
      .fillRect(at.x - 4, at.y - 4, TILE + 8, 3).fillRect(at.x - 4, at.y + TILE + 1, TILE + 8, 3)
      .fillRect(at.x - 4, at.y - 4, 3, TILE + 8).fillRect(at.x + TILE + 1, at.y - 4, 3, TILE + 8);

    // Fries Guy tries on the apron you tapped; for anything else he wears his own.
    const a = apronOf(id), shown = a >= 0 ? a : this.save.apron;
    this.you.setTexture(wornChef(this, shown).stand);
    this.tryOn.setVisible(shown !== this.save.apron);

    this.detail.forEach(o => o.destroy());
    this.detail = [];
    const info = this.info(id);
    this.detail.push(arcade(this, 20, CARD_Y + 8, info.title, 12));
    if (info.note) this.detail.push(arcade(this, 524, CARD_Y + 8, info.note, 12, WARN, "right"));
    this.detail.push(text(this, 20, CARD_Y + 25, info.body, 16, CREAM).setWordWrapWidth(330));
    if (info.press) {
      const p = info.press;
      this.detail.push(button(this, ACT_X, ACT_Y, 164, 46, p.label, p.run, p.quiet ? QUIET : 0xd2322a, 16));
    } else if (info.plate) {
      const plate = this.add.graphics();
      paperBox(plate, ACT_X - 82, ACT_Y - 22, 164, 44, 0x2a2247, false);
      this.detail.push(plate, arcade(this, ACT_X, ACT_Y - 6, info.plate, 12, info.plate === "YOURS" || info.plate === "WEARING" ? "#6fcf4a" : FAINT, "center"));
    }
  }

  // ---------- Buying and wearing ----------

  private buy(id: string) {
    const a = apronOf(id);
    const r = a >= 0 ? buyApron(this.save, a) : buyGear(this.save, id as ShopKey);
    if (r !== "ok") { this.no(); return; }
    store(this.save);
    this.scene.restart({ pick: id, bought: true }); // draw the whole shop again with the new state
  }

  private wear(a: number) {
    if (!wearApron(this.save, a)) return;
    store(this.save);
    this.scene.restart({ pick: "apron" + a });
  }

  /** Not enough Munchies: a buzz, and the number at the top flashes. */
  private no() {
    vibrate(30);
    const p = this.purse;
    if (!p) return;
    p.setColor(WARN);
    this.tweens.add({ targets: p, x: p.x + 4, duration: 50, yoyo: true, repeat: 3, onComplete: () => p.setColor(YELLOW) });
  }
}
