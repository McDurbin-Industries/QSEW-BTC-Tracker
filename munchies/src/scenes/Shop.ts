// The shop: spend Munchies on gear, and see what you already have.
// Tap a tile to read about it. The button on the card buys it.
// Every rule (prices, levels, what a thing does) is in gear.ts; this file only draws and listens.
//
// Made for a phone, inside the 540 x 360 safe area like the other menu screens (see view.ts):
//   the row of tiles: hot sauce, the hidden item, and the three things sold for Munchies
//   the card:         what the tapped thing is, and the button for it
//   bottom:           BACK and START

import Phaser from "phaser";
import { uiCamera, H, SAFE_W } from "../view";
import { markScene, vibrate } from "../shell";
import { text, arcade, button, YELLOW, CREAM, DIM } from "../ui";
import { paperBox, brickTile } from "../art";
import { load, store, levelOf, type Save } from "../save";
import { GEAR, SAUCE_LEVEL, TONGS_LEVEL, MUNCHIES_LEVEL, canBuyGear, buyGear, type ShopKey, type Buy } from "../gear";
import { wasTapped } from "../input";
import { play } from "../sound/engine";

const TILE = 92, STEP = 104;                // a tile, and the distance from one tile to the next
const GEAR_X = 16, GEAR_Y = 58;
const CARD_Y = 176, CARD_H = 104;
const ACT_X = 440, ACT_Y = 240;             // middle of the button (or the plate) on the card
const QUIET = 0xc9c3b5, FAINT = "#8f88ad", WARN = "#ff8a6a";
const ICON: Record<string, string> = { sauce: "icoSauce", tongs: "icoTongs", mitts: "icoMitts", drink: "icoDrink", torch: "icoTorch" };

// What a tile shows under its picture.
interface Look { tag: string; tagColor: string; tick: boolean; locked: boolean; faded: boolean }
// What the card says about the tapped tile.
interface Info { title: string; body: string; note?: string; press?: { label: string; quiet: boolean; run: () => void }; plate?: string }

export class Shop extends Phaser.Scene {
  constructor() { super("shop"); }

  private save!: Save;
  private lvl = 1;
  private spots = new Map<string, { x: number; y: number }>();
  private frame!: Phaser.GameObjects.Graphics;
  private detail: Phaser.GameObjects.GameObject[] = [];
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

    // ----- The row of tiles -----
    arcade(this, 16, 40, "GEAR", 12);
    ["sauce", "tongs", ...GEAR.map(x => x.key)].forEach((id, i) => this.tile(g, id, GEAR_X + i * STEP, GEAR_Y));

    // ----- The card, the frame round the tapped tile, and the bottom buttons -----
    paperBox(g, 9, CARD_Y, 522, CARD_H, 0x221a40, false);
    this.frame = this.add.graphics().setDepth(5);
    button(this, 84, 326, 150, 54, "Back", () => this.scene.start("menu"), QUIET, 16);
    button(this, 352, 326, 348, 54, "Start", () => this.scene.start("level"), 0xd2322a, 20);

    // Start on the tile you just dealt with; otherwise on the first thing still for sale; otherwise on the hot sauce.
    const want = this.opening.pick && this.spots.has(this.opening.pick) ? this.opening.pick
      : this.lvl >= MUNCHIES_LEVEL ? (GEAR.find(x => !this.save.gear[x.key])?.key ?? "sauce")
      : "sauce";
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
    paperBox(g, x, y, TILE, TILE, look.tick ? 0x3a2f63 : 0x2a2247, false);
    const pic = this.picture(id, x + TILE / 2, y + 36);
    if (look.faded) pic.setAlpha(0.4);
    if (look.locked) this.add.image(x + TILE - 12, y + 13, "menuLock");
    if (look.tick) this.add.image(x + TILE / 2, y + 78, "tick");
    else arcade(this, x + TILE / 2, y + 71, look.tag, 12, look.tagColor, "center");
    // The touchable area is a little bigger than the drawn tile: fingers are less exact than a mouse.
    this.add.zone(x + TILE / 2, y + TILE / 2, STEP, TILE + 10).setInteractive({ useHandCursor: true }).on("pointerup", () => { play(look.locked ? "locked" : "pick"); this.pick(id); });
  }

  private picture(id: string, cx: number, cy: number): Phaser.GameObjects.Image | Phaser.GameObjects.Text {
    // The hidden thing is a question mark until you have found it.
    if (id === "tongs" && !this.save.gear.tongs) return arcade(this, cx, cy - 16, "?", 32, CREAM, "center");
    return this.add.image(cx, cy, ICON[id]).setScale(2);
  }

  private priceLook(price: number, can: Buy): Look {
    if (can === "level") return { tag: String(price), tagColor: FAINT, tick: false, locked: true, faded: true };
    return { tag: String(price), tagColor: can === "ok" ? YELLOW : CREAM, tick: false, locked: false, faded: false };
  }

  private look(id: string): Look {
    const s = this.save, yours: Look = { tag: "", tagColor: CREAM, tick: true, locked: false, faded: false };
    if (id === "sauce") return this.lvl >= SAUCE_LEVEL ? yours : { tag: "L" + SAUCE_LEVEL, tagColor: FAINT, tick: false, locked: true, faded: true };
    if (id === "tongs") {
      if (s.gear.tongs) return yours;
      return { tag: this.lvl >= TONGS_LEVEL ? "FIND" : "L" + TONGS_LEVEL, tagColor: this.lvl >= TONGS_LEVEL ? CREAM : FAINT, tick: false, locked: false, faded: false };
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

    if (id === "sauce") {
      return this.lvl >= SAUCE_LEVEL
        ? { title: "HOT SAUCE", body: "Your squirts hit twice as hard and go through up to 3 pests.", plate: "YOURS" }
        : { title: "HOT SAUCE", body: `Free. Potato Chef hands it over at level ${SAUCE_LEVEL}.`, plate: "LEVEL " + SAUCE_LEVEL };
    }
    if (id === "tongs") {
      if (s.gear.tongs) return { title: "TONGS", body: "Potatoes near you jump into your hands.", plate: "YOURS" };
      return this.lvl >= TONGS_LEVEL
        ? { title: "???", body: "Hidden somewhere in the kitchen. Not for sale. Keep your eyes open.", plate: "FIND IT" }
        : { title: "???", body: `Something will be hidden in the kitchen from level ${TONGS_LEVEL}.`, plate: "LEVEL " + TONGS_LEVEL };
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

    this.detail.forEach(o => o.destroy());
    this.detail = [];
    const info = this.info(id);
    this.detail.push(arcade(this, 22, CARD_Y + 10, info.title, 16));
    if (info.note) this.detail.push(arcade(this, 522, CARD_Y + 12, info.note, 12, WARN, "right"));
    this.detail.push(text(this, 22, CARD_Y + 36, info.body, 17, CREAM).setWordWrapWidth(318));
    if (info.press) {
      const p = info.press;
      this.detail.push(button(this, ACT_X, ACT_Y, 164, 52, p.label, p.run, p.quiet ? QUIET : 0xd2322a, 16));
    } else if (info.plate) {
      const plate = this.add.graphics();
      paperBox(plate, ACT_X - 82, ACT_Y - 24, 164, 48, 0x2a2247, false);
      this.detail.push(plate, arcade(this, ACT_X, ACT_Y - 6, info.plate, 12, info.plate === "YOURS" ? "#6fcf4a" : FAINT, "center"));
    }
  }

  // ---------- Buying ----------

  private buy(id: string) {
    if (buyGear(this.save, id as ShopKey) !== "ok") { this.no(); return; }
    store(this.save);
    play("buy");
    this.scene.restart({ pick: id, bought: true }); // draw the whole shop again with the new state
  }

  /** Not enough Munchies: a buzz, and the number at the top flashes. */
  private no() {
    play("denied");
    vibrate(30);
    const p = this.purse;
    if (!p) return;
    p.setColor(WARN);
    this.tweens.add({ targets: p, x: p.x + 4, duration: 50, yoyo: true, repeat: 3, onComplete: () => p.setColor(YELLOW) });
  }
}
