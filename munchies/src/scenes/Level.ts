// The shift: a side-scrolling run-and-gun through the kitchen of a fast-food restaurant, at life size.
// You are Fries Guy, the cook who runs the fryer: spatula in one hand, a squeezy bottle of ketchup in the other.
// Grab the potatoes, squirt the roaches, flies and rats, dodge the hot grease dripping from the pipes, and get the
// lot to the deep fryer at the far end. After that comes the frying (Cook.ts) and the pick-up window (Verdict.ts).
//
// How the picture is put together (this matters for speed on phones):
//   - Everything that never moves (floor, pits, fridges, the fryer, pipes) is painted ONCE into a few pictures.
//   - The wall, the lamps and the conveyor belt behind are moved by hand each frame, slower than the floor,
//     which makes them look further away.
//   - The camera is one number, camLeft: how far along the kitchen the view starts.
//   - Hearts and the potato count are drawn by a separate scene ("hud") that sits still on top.
//   - What Fries Guy has with him (hot sauce, tongs, oven mitts, energy drink, blowtorch) is read from the save
//     when the shift starts. What each thing is, and what it costs, is in gear.ts.
// The view is always 360 high but its width changes with the screen (540 upright, about 880 to 1055 sideways),
// so nothing here may assume a fixed width: ask viewW(this).

import Phaser from "phaser";
import { H, viewW, zoomOf, setLeft, onResize } from "../view";
import { markScene, vibrate } from "../shell";
import { arcade } from "../ui";
import { paperBox, inkBox, stoneFloor, pixelTexture, tone, FRIES, CHAR_SMALL, type Painter } from "../art";
import { load, store, levelOf, type BagKey } from "../save";
import { kitOf, TONGS_LEVEL, HEARTS, type Kit } from "../gear";
import { isDown, wasTapped, clearAll } from "../input";
import { play, feed, type SoundName } from "../sound/engine";
import { HUD_KEY, type HudState } from "./Hud";

export const GROUND = 292;      // height of the kitchen floor on screen
const WORLD = 3600;             // length of the kitchen
const GRAVITY = 1000;
// Movement with momentum: you speed up, slow down, and skid when you turn round (you can't spin on the spot).
const RUN = 160, ACCEL = 900, AIR_ACCEL = 520, FRICTION = 1100, AIR_FRICTION = 300, SKID = 1700;
// Charged jump: hold Jump to crouch and build power, let go to jump. A tap is a small hop; a full charge (half a second) jumps about 125 px.
const JUMP_MIN = 300, JUMP_MAX = 500, CHARGE_TIME = 500, COYOTE = 110; // COYOTE: you can still jump this many ms after running off an edge
// Peek: duck and keep holding Down, and the view slides ahead in the direction you face.
const PEEK_AFTER = 350, PEEK_DIST = 180, LOOK_AHEAD = 70;
// On wide screens those distances grow with the view, so Fries Guy stays about 40% in from the edge behind him
// (clear of your thumb) and a peek still shows a good stretch ahead. Shares of the view's width:
const LOOK_SHARE = 0.12, PEEK_SHARE = 0.2, RIDE_SHARE = 0.165;
// How quickly the view catches up (per second), and how far Fries Guy may drift before it moves at all.
const CAM_RATE = 7.7, PEEK_RATE = 4, CAM_SLACK = 40;
// The oil drum you can ride: rolls faster than you run, keeps rolling, and is slow to turn round.
const DRUM_TOP = 290, DRUM_ACCEL = 260, DRUM_DRAG = 110, DRUM_SKID = 380, DRUMS = [150, 2040];
const SHOT_SPEED = 430, SHOT_GAP = 220, SHOT_LIFE = 900; // ketchup: speed, milliseconds between squirts, how long one flies
const SAFE_TIME = 1400;              // after a hit you blink and can't be hit again for this long
// Fries Guy's picture is separate from the box the physics moves (see "His picture" below).
const FEET = 33;                     // the box is 78 tall, drawn round its middle; his soles are 33 below that
const HAND_X = 6;                    // squirts leave from a point this far ahead of his middle (and 34 further along the aim)
const GRIP_X = 9, GRIP_UP = 6;       // the bottle is drawn in his front hand: a little further out and higher than that point
const RAT_SPEED = 130, RAT_HOP = 430; // rats run at you, and hop over things instead of getting stuck behind them
const PUFF_SKID_MS = 35, PUFF_ROLL_MS = 55; // dust: one puff every so many milliseconds (by the clock, so 60 Hz and 120 Hz screens look alike)

// Gear (what each thing is and what it costs is in gear.ts; these are only the numbers for how it behaves here).
const SAUCE_DAMAGE = 2, SAUCE_PIERCE = 3;         // hot sauce: hits twice as hard as ketchup and goes through up to 3 pests
const TONGS_REACH = 84, TONGS_PULL = 320;         // tongs: potatoes this close jump to you, this fast
const TONGS_AT = { x: -9, y: GROUND - 150 };      // where the tongs hide: hung on the fridge BEHIND your starting spot (needs a fair jump)
const DRINK_LIFT = 400;                           // energy drink: how hard the second jump kicks (about 80 px higher)
const TORCH_GAP = 80, TORCH_LIFE = 260, TORCH_SPEED = 190, TORCH_BURN_MS = 200; // blowtorch: a short stream of flame (about 90 px) while you shoot

// Scenery behind the floor.
const BELT_Y = 238, BELT_SPEED = 20, BELT_GAP = 150, BELT_FROM = -330, BELT_LOOP = 3600; // the conveyor belt and what rides on it
const BELT_TILE = 460;          // the belt's picture repeats every so many pixels (studs every 10, rollers every 20)
const LAMP_GAP = 300;
const FAR = 0.35, NEAR = 0.7;   // how fast the wall + lamps, and the belt, move compared with the floor (1 = same speed)
const CHUNK = 1000;             // the painted kitchen is cut into pictures this wide (cuts fall where nothing see-through crosses)
// The view may run a little past both ends of the kitchen, so Fries Guy is not squeezed against the screen edge
// (and under your thumb) at the start, and the fryer is not under the Jump and Shoot buttons at the finish.
// The kitchen simply carries on there: more wall, floor and belt, with a tall walk-in fridge blocking the way.
const RUNOFF_L = 400, RUNOFF_R = 460, FRIDGE_W = 120;
const VIEW_MIN = (w: number) => -(0.42 * w - 60);   // furthest left the view may start
const VIEW_MAX = (w: number) => WORLD - 0.58 * w;   // furthest right the view may start

// Stretches of floor with pits between them. Fall in a pit and you lose a heart.
const FLOORS: [number, number][] = [[0, 900], [980, 1900], [1990, 2900], [2980, WORLD]];
const CHECKPOINTS = [80, 1030, 2040, 3030];
const GOAL_X = 3420;            // the deep fryer

type Thing = { x: number; w: number; h: number; y?: number; shelf?: boolean; kind?: string };
// Things standing in the kitchen that you can climb on. "shelf" ones hang on the wall and can be jumped up through from below.
const THINGS: Thing[] = [
  { x: 330, w: 56, h: 78, kind: "boxes" },                        // stacked cardboard boxes of potatoes
  { x: 600, w: 40, h: 44, kind: "bin" },                          // the rubbish bin
  { x: 1150, w: 96, h: 34, kind: "prep" },                        // a low steel prep fridge
  { x: 1168, w: 62, h: 28, y: GROUND - 34 - 28, kind: "crate" },  // a bread crate left on top of it
  { x: 1420, w: 48, h: 70, kind: "fridge" },                      // an upright fridge
  { x: 1600, w: 120, h: 10, y: 216, shelf: true },                // steel wall shelf
  { x: 2150, w: 96, h: 60, kind: "range" },                       // the cooker
  { x: 2350, w: 110, h: 10, y: 212, shelf: true },                // steel wall shelf
  { x: 2600, w: 140, h: 12, kind: "pallet" },                     // a wooden pallet
  { x: 2760, w: 60, h: 64, kind: "sacks" },                       // sacks of flour
  { x: 3160, w: 70, h: 40, kind: "freezer" },                     // a chest freezer
];

// Potatoes to grab: [x, y above the floor]
const SPUDS: [number, number][] = [
  [200, 20], [358, 98], [480, 20], [620, 64], [940, 90],
  [1100, 20], [1198, 82], [1444, 90], [1660, 106], [1945, 90],
  [2198, 80], [2405, 110], [2670, 34], [2790, 84], [3195, 60],
];
const ROACHES = [720, 1320, 1780, 2280, 2480, 3260]; // each scuttles 90 px either side of its spot, never over a pit
const FLIES = [1250, 2050, 2700, 3120];
const RAT_TRIGGERS = [1660, 2480];
const DRIPS = [940, 1520, 2470, 3060]; // greasy pipes above

/** How a shift went: what the fryer and the pick-up window are told. */
export interface Result { spuds: number; spudsTotal: number; hearts: number; heartsMax: number; pests: number; failed: boolean; }

type Body = Phaser.Physics.Arcade.Body;
type Img = Phaser.Physics.Arcade.Image;
type Spr = Phaser.Physics.Arcade.Sprite;

// ---------- Pixel art made just for this scene ----------
const LAMP_SHADE = [
  "......RRRR......",
  ".....LRRRRR.....",
  "....LLRRRRRR....",
  "...LLRRRRRRRR...",
  "..LLRRRRRRRRRR..",
  ".LLRRRRRRRRRRRR.",
  "rrrrrrrrrrrrrrrr",
  ".....YYYYYY.....",
];
// A roller of the conveyor belt, as on the team's page.
const ROLLER = [
  "...KKK...",
  ".KKLLLKK.",
  "KLLLLMMMK",
  "KLLLHMMDK",
  "KLLMHMDDK",
  "KLMMMDDDK",
  ".KMMMDDK.",
  "..KMDDKK.",
];
const ROLLER_PAL: Record<string, number> = { K: 0x0a081d, L: 0xb4bbce, M: 0x7b849c, D: 0x4e566e, H: 0x091124 };
// What rides the belt, in the order the team's page shows it: a potato, a bag, a basket of fries. Then round again.
const BELT_BAGS: BagKey[] = ["common", "common", "rare", "common", "epic", "common", "rare", "legendary"];

/**
 * A stand-in for Phaser's drawing tool that paints onto a plain picture instead of the live screen.
 * The scenery that never moves is painted once with this, so a phone does not have to redraw
 * hundreds of rectangles sixty (or 120) times a second.
 */
class Pen implements Painter {
  constructor(private ctx: CanvasRenderingContext2D, private ox = 0) {}
  fillStyle(color: number, alpha = 1) {
    this.ctx.fillStyle = `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;
    return this;
  }
  fillRect(x: number, y: number, w: number, h: number) { this.ctx.fillRect(x - this.ox, y, w, h); return this; }
  /** A filled shape through the given corners: x0, y0, x1, y1, ... */
  fillShape(...p: number[]) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(p[0] - this.ox, p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] - this.ox, p[i + 1]);
    c.closePath();
    c.fill();
    return this;
  }
}

const INK = 0x06030a;           // the black line round things
const STEEL = 0xaeb7c4, STEEL_LIGHT = 0xe6ebf2, STEEL_DARK = 0x8690a0, STEEL_DEEP = 0x5a6478;

export class Level extends Phaser.Scene {
  constructor() { super("level"); }

  private player!: Img;                       // an unseen box: the physics moves it, and his picture follows it
  private look!: Phaser.GameObjects.Image;    // his picture
  private aim = 0;                            // where the bottle points (an angle), and whether that is to the left
  private aimLeft = false;
  private handY = 14;                         // how far below the box's middle the bottle is held
  private tool!: Phaser.GameObjects.Image;    // the bottle in his hand
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private shelves!: Phaser.Physics.Arcade.StaticGroup;
  private shots!: Phaser.Physics.Arcade.Group;
  private pests!: Phaser.Physics.Arcade.Group;
  private drops!: Phaser.Physics.Arcade.Group;
  private spuds!: Phaser.Physics.Arcade.StaticGroup;
  private drums!: Phaser.Physics.Arcade.Group;

  // Scenery that is moved by hand.
  private wall!: Phaser.GameObjects.TileSprite;
  private belt!: Phaser.GameObjects.TileSprite;
  private lamps!: Phaser.GameObjects.Container;
  private riders!: Phaser.GameObjects.Container;
  private beltRiders: Phaser.GameObjects.Image[] = [];
  private chargeBack!: Phaser.GameObjects.Rectangle;
  private chargeFill!: Phaser.GameObjects.Rectangle;

  private facing = 1;
  private hearts = HEARTS;      // the owner's rule: 15 hearts in total for the whole shift (see gear.ts)
  private safeUntil = 0;
  private nextShot = 0;
  private nextPuff = 0;
  private got = 0;
  private popped = 0;
  private ratsDone = new Set<number>();
  private ending = false;
  private ducking = false;
  private hop = 0;
  private charge = -1;          // -1: not charging; otherwise ms of charge built up
  private lastGround = 0;       // when you last stood on something (for the late-jump grace time)
  private duckSince = 0;
  private peek = 0;             // how far ahead of Fries Guy the view is aiming right now
  private camLeft = 0;          // the camera: how far along the kitchen the view starts
  private riding: Spr | null = null;
  private mountAfter = 0;       // can't jump straight back on a drum you just left
  private drumRest = 0;         // ms the drum you ride has been sitting still (it can rest on a corner, which the physics does not call "ground")

  // What Fries Guy has with him this shift (see gear.ts).
  private kit: Kit = { sauce: false, tongs: false, mitts: false, drink: false, torch: false };
  private flames!: Phaser.Physics.Arcade.Group;
  private nextFlame = 0;
  private drinkReady = true;    // the energy drink's extra jump works once per jump
  // For the sounds: what was going on a moment ago, so each one plays when something starts and not all the time.
  private was = { air: false, fallV: 0, skid: false, peek: false, step: 0, drumAir: false, drumV: 0, pit: false };
  private toast: HudState["toast"]; // a short message for the on-screen display (for example when you find something)

  create() {
    markScene("level");
    this.facing = 1; this.hearts = HEARTS; this.safeUntil = 0; this.nextShot = 0; this.nextPuff = 0;
    this.got = 0; this.popped = 0; this.ratsDone = new Set(); this.ending = false; this.ducking = false; this.hop = 0;
    this.charge = -1; this.lastGround = 0; this.duckSince = 0; this.peek = 0; this.camLeft = 0; this.riding = null; this.mountAfter = 0; this.drumRest = 0;
    this.nextFlame = 0; this.drinkReady = true; this.toast = undefined;
    this.was = { air: false, fallV: 0, skid: false, peek: false, step: 0, drumAir: false, drumV: 0, pit: false };
    clearAll();
    play("start");

    // What you own, read from the save.
    const save = load();
    this.kit = kitOf(save);

    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.setBounds(0, -200, WORLD, H + 400);
    this.physics.world.checkCollision.down = false; // falling into a pit must be possible
    this.cameras.main.setBackgroundColor("#121026");

    this.makePictures();
    this.buildBackdrop();
    this.buildKitchen();
    this.buildPickups();

    // His picture. The physics moves an unseen box ("chefBox", 54 x 78, so every jump and gap measures the same as it
    // always has). His real picture is finer-grained and a different shape (it includes the tall spatula), so it is
    // a separate image that is put on the box's feet after every physics step (see placeLook).
    this.player = this.physics.add.image(CHECKPOINTS[0], GROUND - 40, "chefBox");
    this.player.setCollideWorldBounds(true);
    this.look = this.add.image(0, 0, "chef").setOrigin(FRIES.ox, FRIES.oy).setDepth(10);
    this.standBody();
    // In his front hand: the ketchup bottle, or from level 3 the hot sauce.
    this.tool = this.add.image(0, 0, this.kit.sauce ? "handSauce" : "handKetchup").setOrigin(0.15, 0.5).setScale(CHAR_SMALL).setDepth(11);
    this.aim = 0; this.aimLeft = false; this.handY = 14;
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.placeLook, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.placeLook, this));
    this.placeLook();
    // The little power bar over your head while you charge a jump.
    this.chargeBack = this.add.rectangle(0, 0, 44, 9, 0x14121a).setOrigin(0, 0).setDepth(12).setVisible(false);
    this.chargeFill = this.add.rectangle(0, 0, 40, 5, 0x6fcf4a).setOrigin(0, 0).setDepth(12).setVisible(false);

    this.shots = this.physics.add.group({ allowGravity: false });
    this.pests = this.physics.add.group();
    this.drops = this.physics.add.group();
    this.spawnPests();

    // While riding a drum, the drum does the bumping into things, not you.
    this.physics.add.collider(this.player, this.solids, undefined, () => !this.riding);
    this.physics.add.collider(this.player, this.shelves, undefined, () => !this.riding); // shelves only block from above
    this.physics.add.collider(this.pests, this.solids);

    // Oil drums to ride.
    this.drums = this.physics.add.group();
    DRUMS.forEach(x => {
      const d = this.drums.create(x, GROUND - 40, "drum") as Spr;
      d.setData({ home: x }).setDepth(8);
      // A box-shaped body, not a round one: this physics engine lets round bodies sink into the corners of boxes
      // and get wedged there. The picture still rolls; only the invisible shape is square.
      (d.body as Body).setSize(54, 61).setOffset(6, 3).setMaxVelocityX(DRUM_TOP).setBounce(0, 0.1);
    });
    this.physics.add.collider(this.drums, this.solids);
    this.physics.add.overlap(this.player, this.drums, (_p, d) => this.mount(d as Spr));
    this.physics.add.overlap(this.drums, this.pests, (d, e) => this.drumHits(d as Spr, e as Spr));
    this.physics.add.collider(this.shots, this.solids, s => this.splat(s as Img));
    this.physics.add.overlap(this.shots, this.pests, (s, e) => this.hitPest(s as Img, e as Spr));
    // A squirt of ketchup is stopped by a drop of grease; hot sauce bursts it and flies on.
    this.physics.add.overlap(this.shots, this.drops, (s, d) => { if (!(s as Img).getData("seen")) (s as Img).destroy(); this.popDrop(d as Img, "dripPop"); });
    // Blowtorch: its flames burn pests and burn off drops of grease.
    this.flames = this.physics.add.group({ allowGravity: false });
    this.physics.add.overlap(this.flames, this.pests, (_f, e) => this.burn(e as Spr));
    this.physics.add.overlap(this.flames, this.drops, (_f, d) => this.popDrop(d as Img, "dripPop"));
    this.physics.add.overlap(this.player, this.pests, () => this.hurt());
    // Hot grease burns, unless you have the oven mitts.
    this.physics.add.overlap(this.player, this.drops, (_p, d) => {
      this.popDrop(d as Img);
      if (this.kit.mitts) { play("mitts"); this.puff(this.player.x, this.player.y - 30); } else this.hurt(true);
    });
    this.physics.add.collider(this.drops, this.solids, d => this.popDrop(d as Img, "dripLand"));
    this.physics.add.overlap(this.player, this.spuds, (_p, c) => this.collect(c as Phaser.Physics.Arcade.Image));

    DRIPS.forEach((x, i) => this.time.addEvent({ delay: 1500 + i * 170, startAt: i * 400, loop: true, callback: () => this.drip(x) }));
    this.time.addEvent({ delay: 380, loop: true, callback: () => this.steam() });

    // From level 4 a pair of tongs waits to be found, until you have found it.
    if (levelOf(save.xp) >= TONGS_LEVEL && !save.gear.tongs) this.hideTongs();

    // Hearts and potatoes are shown by the "hud" scene on top; it reads what we write here.
    this.tellHud();
    this.scene.launch("hud");
    // The order for this shift, shown for a few seconds once the kitchen is on screen. (Not at once: a message
    // put up while a screen is still being built can vanish straight away, because its timer starts out stale.)
    this.time.delayedCall(450, () => {
      if (this.ending || this.toast) return;
      this.toast = { id: Date.now(), title: "ORDER UP!", text: "Grab the potatoes. Get them to the fryer." };
      play("orderUp");
      this.tellHud();
    });

    this.snapCamera();
    onResize(this, () => this.snapCamera()); // phone turned, or full screen: fit the scenery and re-aim at once
    this.events.once("shutdown", () => { clearAll(); this.scene.stop("hud"); });
  }

  // ---------- Pictures painted once ----------

  /** Paints into a new picture (texture) of the given size, unless it was already made during an earlier shift. */
  private paint(key: string, w: number, h: number, draw: (pen: Pen) => void, startX = 0) {
    if (this.textures.exists(key)) return;
    const tex = this.textures.createCanvas(key, w, h);
    if (!tex) return;
    draw(new Pen(tex.getContext(), startX));
    tex.refresh();
  }

  private makePictures() {
    // A hanging lamp: the red shade is pixel art; its cord and soft cone of light are one see-through picture.
    pixelTexture(this, "lv_shade", LAMP_SHADE, { R: "#cf0000", L: "#e8564a", r: "#7a0000", Y: "#ffe066" }, false, 2);
    this.paint("lv_cone", 144, GROUND, pen => {
      pen.fillStyle(0xffe9a8, 0.06).fillShape(60, 48, 84, 48, 142, GROUND, 2, GROUND);
      pen.fillStyle(0xffe9a8, 0.05).fillShape(64, 48, 80, 48, 112, GROUND, 32, GROUND); // brighter in the middle
      pen.fillStyle(0x06030a, 1).fillRect(71, 0, 2, 32);                                  // cord
    });

    // The conveyor belt, as on the team's page: a studded edge, a row of rollers, a rail, and the stone it stands on.
    // One strip that repeats. It is the furthest thing forward of the wall, so it is kept dull.
    this.paint("lv_belt", BELT_TILE, GROUND - BELT_Y, pen => {
      pen.fillStyle(0x0a0818).fillRect(0, 0, BELT_TILE, GROUND - BELT_Y);
      pen.fillStyle(0x3c3c51).fillRect(0, 0, BELT_TILE, 3);    // the belt's edge
      pen.fillStyle(0x201a30).fillRect(0, 3, BELT_TILE, 1);
      for (let x = 6; x < BELT_TILE; x += 10) {                // its yellow studs
        pen.fillStyle(0xefb200).fillRect(x, 0, 1, 4);
        pen.fillStyle(0xc07b0b).fillRect(x + 1, 0, 1, 4);
      }
      pen.fillStyle(0x191630).fillRect(0, 6, BELT_TILE, 9);    // the dark band the rollers turn in
      for (let x = 5; x < BELT_TILE; x += 20) {
        ROLLER.forEach((row, j) => [...row].forEach((c, i) => { if (c !== ".") pen.fillStyle(ROLLER_PAL[c]).fillRect(x + i, 7 + j, 1, 1); }));
      }
      pen.fillStyle(0x535163).fillRect(0, 15, BELT_TILE, 1);   // the rail under them
      // What it stands on: courses of small dark slabs, kept dim so the floor you walk on in front stands out.
      let top = 18, f = 0.62;
      for (let i = 0; i < 6 && top + 4 <= GROUND - BELT_Y; i++, top += 6, f *= 0.85) {
        for (let x = (i % 2) * 6; x < BELT_TILE; x += 13) {
          const w = Math.min(11, BELT_TILE - x);
          pen.fillStyle(tone(0x3c3254, f)).fillRect(x, top, w, 4);
          pen.fillStyle(tone(0x59526e, f)).fillRect(x, top, w, 1);
          pen.fillStyle(tone(0x28203e, f)).fillRect(x, top + 3, w, 1);
        }
      }
    });

    // The kitchen with everything that stands still in it, cut into pictures no wider than a phone's graphics chip likes.
    this.staticPieces().forEach(([start, width], i) => this.paint("lv_static" + i, width, H, pen => this.paintStatic(pen), start));
  }

  /** Where each painted picture of the kitchen starts, and how wide it is. Neighbours overlap by 2 px so no seam can show. */
  private staticPieces(): [number, number][] {
    const end = WORLD + RUNOFF_R, out: [number, number][] = [];
    for (let start = -RUNOFF_L; start < end; start = start < 0 ? 0 : start + CHUNK) {
      const next = start < 0 ? 0 : start + CHUNK;
      out.push([start, Math.min(next + 2, end) - start]);
    }
    return out;
  }

  /** Everything that never moves, in back-to-front order. Positions are along the whole kitchen (0 to 3600). */
  private paintStatic(pen: Pen) {
    const gx = GOAL_X;

    // The extractor duct along the ceiling. The greasy pipes hang from it.
    pen.fillStyle(INK).fillRect(-RUNOFF_L - 20, 0, WORLD + RUNOFF_L + RUNOFF_R + 40, 9);
    pen.fillStyle(STEEL_DEEP).fillRect(-RUNOFF_L - 20, 0, WORLD + RUNOFF_L + RUNOFF_R + 40, 8);
    pen.fillStyle(STEEL_DARK).fillRect(-RUNOFF_L - 20, 1, WORLD + RUNOFF_L + RUNOFF_R + 40, 2);
    for (let x = -RUNOFF_L; x < WORLD + RUNOFF_R; x += 80) pen.fillStyle(0x3d4558).fillRect(x, 0, 2, 8); // its seams

    // The stone base the pick-up window stands on, by the finish. (The window itself is the team's drawing, added as a picture.)
    for (let row = 0; row < 3; row++) {
      const y = GROUND - 30 + row * 10, off = row % 2 ? 0 : 7;
      pen.fillStyle(INK).fillRect(gx + 37, y, 136, 10);
      for (let x = gx + 38 - off; x < gx + 172; x += 14) {
        const a = Math.max(x, gx + 38), b = Math.min(x + 13, gx + 172);
        if (b <= a) continue;
        pen.fillStyle(0x8e7586).fillRect(a, y + 1, b - a, 9);
        pen.fillStyle(0xb99fa9).fillRect(a, y + 1, b - a, 1);
        pen.fillStyle(0x795f74).fillRect(a, y + 8, b - a, 1);
      }
    }

    // The pits between the stretches of floor: the grease trap with its cover off, then two open cellar hatches.
    FLOORS.forEach(([a], i) => { if (i) this.paintPit(pen, FLOORS[i - 1][1], a, i === 1); });

    // The floor: stone slabs, as on the team's page. The first and last stretch carry on past the ends of the
    // kitchen you can walk in (you can see there, but not go there).
    FLOORS.forEach(([a0, b0], i) => {
      const last = i === FLOORS.length - 1;
      const a = i === 0 ? -RUNOFF_L - 20 : a0, b = last ? WORLD + RUNOFF_R + 20 : b0;
      stoneFloor(pen, a, b, GROUND, H - GROUND);
      // Yellow and black warning paint on the lip of every pit.
      const lip = (x: number, dir: number) => {
        for (let k = 0; k < 5; k++) pen.fillStyle(k % 2 ? INK : 0xf4b200).fillRect(dir > 0 ? x + k * 4 : x - (k + 1) * 4, GROUND, 4, 3);
        pen.fillStyle(0x1c1730).fillRect(dir > 0 ? x : x - 2, GROUND + 3, 2, H - GROUND - 3);
      };
      if (i > 0) lip(a, 1);
      if (!last) lip(b, -1);
    });

    // The things to climb on.
    THINGS.forEach(t => this.paintThing(pen, t));

    // The finish: the deep fryer, with its splash-back and the hood over it. (The two baskets are the team's drawing, added as pictures.)
    const fx = gx - 66, fw = 100, top = GROUND - 58;
    inkBox(pen, fx + 8, GROUND - 112, fw - 16, 56, STEEL_DARK, STEEL, STEEL_DEEP);          // splash-back
    pen.fillStyle(INK).fillRect(fx + 14, GROUND - 104, 30, 14);                              // its control box
    pen.fillStyle(0x1f1838).fillRect(fx + 15, GROUND - 103, 28, 12);
    pen.fillStyle(0xe8322a).fillRect(fx + 18, GROUND - 100, 4, 4);                           // "hot" light
    pen.fillStyle(0x6fcf4a).fillRect(fx + 26, GROUND - 100, 4, 4);
    pen.fillStyle(0xf4b200).fillRect(fx + 34, GROUND - 100, 6, 2).fillRect(fx + 34, GROUND - 96, 4, 2);
    pen.fillStyle(INK).fillRect(fx + 56, GROUND - 102, 9, 9).fillRect(fx + 70, GROUND - 102, 9, 9); // two dials
    pen.fillStyle(STEEL_LIGHT).fillRect(fx + 57, GROUND - 101, 7, 7).fillRect(fx + 71, GROUND - 101, 7, 7);
    pen.fillStyle(INK).fillRect(fx + 60, GROUND - 101, 1, 4).fillRect(fx + 75, GROUND - 98, 3, 1);
    inkBox(pen, fx, top, fw, 58, STEEL, STEEL_LIGHT, STEEL_DARK);                            // the cabinet
    pen.fillStyle(STEEL_LIGHT).fillRect(fx + 1, top + 1, fw - 2, 4);                         // its top deck
    pen.fillStyle(INK).fillRect(fx + 1, top + 5, fw - 2, 1);
    pen.fillStyle(0x2a2118).fillRect(fx + 8, top + 1, 36, 3).fillRect(fx + 56, top + 1, 36, 3); // the two wells of oil
    pen.fillStyle(0xc98a1e).fillRect(fx + 9, top + 2, 34, 1).fillRect(fx + 57, top + 2, 34, 1);
    pen.fillStyle(INK).fillRect(fx + 49, top + 6, 1, 45);                                    // two doors
    pen.fillStyle(STEEL_DEEP).fillRect(fx + 41, top + 12, 3, 16).fillRect(fx + 55, top + 12, 3, 16);
    pen.fillStyle(0xffffff, 0.22).fillRect(fx + 1, top + 6, 2, 45);
    pen.fillStyle(0x3d4558).fillRect(fx + 1, GROUND - 7, fw - 2, 6);                          // kick plate
    pen.fillStyle(INK).fillRect(fx + 6, GROUND - 4, 12, 1).fillRect(fx + 82, GROUND - 4, 12, 1);
    // The hood, and the pipe taking its fumes up to the duct.
    pen.fillStyle(INK).fillRect(fx + 42, 8, 16, GROUND - 158);
    pen.fillStyle(STEEL_DEEP).fillRect(fx + 43, 8, 14, GROUND - 158);
    pen.fillStyle(STEEL_DARK).fillRect(fx + 44, 8, 3, GROUND - 158);
    pen.fillStyle(INK).fillShape(fx + 22, GROUND - 151, fx + 78, GROUND - 151, fx + 112, GROUND - 124, fx - 12, GROUND - 124);
    pen.fillStyle(STEEL_DARK).fillShape(fx + 23, GROUND - 150, fx + 77, GROUND - 150, fx + 110, GROUND - 125, fx - 10, GROUND - 125);
    pen.fillStyle(STEEL).fillShape(fx + 23, GROUND - 150, fx + 40, GROUND - 150, fx + 22, GROUND - 125, fx - 10, GROUND - 125);
    inkBox(pen, fx - 12, GROUND - 125, 124, 9, STEEL, STEEL_LIGHT, STEEL_DARK);
    inkBox(pen, fx + 26, GROUND - 146, 48, 18, 0xcf0000, 0xe8564a, 0x7a0000);                // the sign on it (the word is added as text)

    // Both ends of the kitchen you can walk in: a tall walk-in fridge, from the floor to past the top of the screen.
    // Big, plain and obviously solid, so nobody wonders whether they can get past it.
    [-FRIDGE_W, WORLD].forEach(x => {
      const w = FRIDGE_W;
      paperBox(pen, x, -20, w, H + 40, 0x9aa3ad, false);
      pen.fillStyle(0xffffff, 0.22).fillRect(x, -20, 6, H + 40);                      // light catching one edge
      pen.fillStyle(0x000000, 0.18).fillRect(x + w - 8, -20, 8, H + 40);              // shade on the other
      paperBox(pen, x + 16, 24, w - 32, 150, 0x8690a0, false);                        // upper panel with air vents
      pen.fillStyle(0x4a4f5a);
      for (let y = 38; y < 164; y += 14) pen.fillRect(x + 26, y, w - 52, 5);
      pen.fillStyle(0x14121a).fillRect(x + 22, 190, w - 44, 30);                      // a warning plate: yellow and black blocks
      pen.fillStyle(0xf4b200);
      for (let k = 0; k < 3; k++) pen.fillRect(x + 24 + k * 26, 192, 13, 26);
      paperBox(pen, x + 16, 236, w - 32, 104, 0x8690a0, false);                       // lower door
      pen.fillStyle(0x4a4f5a).fillRect(x + w / 2 - 3, 250, 6, 60);                    // its handle
      pen.fillStyle(0x4a4f5a).fillRect(x, H - 10, w, 12);                             // kick plate at the floor
      pen.fillStyle(0x6c7680);                                                         // rivets down both edges
      for (let y = 10; y < H - 14; y += 40) pen.fillRect(x + 6, y, 4, 4).fillRect(x + w - 10, y, 4, 4);
    });

    // Greasy pipes down from the duct: this is where the hot grease drips from.
    DRIPS.forEach(x => {
      inkBox(pen, x - 6, 7, 12, 52, STEEL_DARK, STEEL, STEEL_DEEP);
      inkBox(pen, x - 10, 56, 20, 12, STEEL_DEEP, STEEL_DARK, 0x3d4558);
      pen.fillStyle(0xc97a0a).fillRect(x - 4, 62, 3, 5).fillRect(x + 2, 59, 2, 8);      // grease stains
      pen.fillStyle(0xf2a516).fillRect(x - 2, 68, 4, 3);
    });
  }

  /** A pit in the floor: the grease trap (a tank of old fryer grease), or an open hatch with a ladder down to the cellar. */
  private paintPit(pen: Pen, from: number, to: number, grease: boolean) {
    pen.fillStyle(0x07050f).fillRect(from, GROUND, to - from, H - GROUND);
    if (grease) {
      const top = GROUND + 30;
      pen.fillStyle(0x7a4c0a).fillRect(from + 2, top, to - from - 4, H - top);
      pen.fillStyle(0xc98a1e).fillRect(from + 2, top, to - from - 4, 2);
      pen.fillStyle(0x5a3806).fillRect(from + 22, top + 12, 10, 2).fillRect(from + 46, top + 22, 12, 2).fillRect(from + 8, top + 26, 8, 2);
      pen.fillStyle(0xf4b200).fillRect(from + 14, top + 6, 3, 3).fillRect(from + 40, top + 13, 2, 2).fillRect(from + 60, top + 5, 4, 3).fillRect(from + 30, top + 4, 2, 2); // bubbles
    } else {
      const lx = from + Math.round((to - from) / 2) - 13;
      pen.fillStyle(0x6b4a26).fillRect(lx, GROUND + 3, 3, H - GROUND).fillRect(lx + 23, GROUND + 3, 3, H - GROUND);
      for (let y = GROUND + 9; y < H; y += 10) pen.fillStyle(0x8f6a3c).fillRect(lx + 3, y, 20, 2);
      pen.fillStyle(0x07050f, 0.4).fillRect(from, GROUND + 22, to - from, 20);       // the ladder fades into the dark
      pen.fillStyle(0x07050f, 0.75).fillRect(from, GROUND + 42, to - from, H - GROUND - 42);
    }
  }

  /** One of the things you can climb on, drawn so it reads as what it is. Everything stays inside its own outline. */
  private paintThing(pen: Pen, t: Thing) {
    const x = t.x, y = t.y ?? GROUND - t.h, w = t.w, h = t.h;
    if (t.shelf) {                                                       // a steel shelf on two brackets
      pen.fillStyle(STEEL_DEEP).fillShape(x + 12, y + h, x + 22, y + h, x + 12, y + h + 12).fillShape(x + w - 12, y + h, x + w - 22, y + h, x + w - 12, y + h + 12);
      pen.fillStyle(INK).fillRect(x + 11, y + h, 1, 13).fillRect(x + w - 12, y + h, 1, 13);
      inkBox(pen, x, y, w, h, STEEL, STEEL_LIGHT, STEEL_DARK);
      pen.fillStyle(STEEL_DARK).fillRect(x + 1, y + 5, w - 2, 1);
      return;
    }
    switch (t.kind) {
      case "boxes":      // three cardboard boxes of potatoes
        for (let i = 0; i < 3; i++) {
          const by = y + i * 26;
          inkBox(pen, x, by, w, 26, 0xb98a52, 0xd3a66c, 0x8f6a3c);
          pen.fillStyle(0xe4cf9a).fillRect(x + 20 + (i % 2) * 8, by + 1, 7, 24);                    // packing tape
          pen.fillStyle(0x8f6a3c).fillRect(x + 4, by + 16, 11, 1).fillRect(x + 4, by + 19, 8, 1);   // printing
          pen.fillStyle(0x6b4a26).fillRect(x + 41, by + 8, 9, 7).fillRect(x + 42, by + 7, 7, 9);    // a potato stamped on the side
          pen.fillStyle(0xb98a52).fillRect(x + 44, by + 10, 1, 1).fillRect(x + 47, by + 12, 1, 1);
        }
        break;
      case "bin":        // the rubbish bin, lid on
        inkBox(pen, x + 2, y + 7, w - 4, h - 7, 0x6c7686, 0x8f9bb0, 0x4a5262);
        for (let i = 0; i < 4; i++) pen.fillStyle(0x596273).fillRect(x + 8 + i * 8, y + 11, 2, h - 15);
        inkBox(pen, x, y, w, 8, 0x4a5262, 0x6c7686, 0x3d4558);
        pen.fillStyle(INK).fillRect(x + 14, y + 2, 12, 3);
        pen.fillStyle(0x8f9bb0).fillRect(x + 15, y + 3, 10, 1);
        pen.fillStyle(0x6fcf4a).fillRect(x + 5, y + 8, 4, 3).fillRect(x + 6, y + 11, 2, 5).fillRect(x + 30, y + 8, 3, 2); // something green got out
        break;
      case "prep":       // a low steel fridge with a worktop
        inkBox(pen, x, y, w, h, STEEL, STEEL_LIGHT, STEEL_DARK);
        pen.fillStyle(STEEL_LIGHT).fillRect(x + 1, y + 1, w - 2, 4);
        pen.fillStyle(INK).fillRect(x + 1, y + 5, w - 2, 1).fillRect(x + 47, y + 6, 1, h - 12);
        pen.fillStyle(STEEL_DEEP).fillRect(x + 40, y + 10, 3, 11).fillRect(x + 52, y + 10, 3, 11);  // door handles
        pen.fillStyle(0x3d4558).fillRect(x + 1, y + h - 6, w - 2, 5);
        for (let i = 0; i < 5; i++) pen.fillStyle(INK).fillRect(x + 66 + i * 5, y + h - 5, 3, 3);   // vent
        break;
      case "crate":      // a plastic bread crate
        inkBox(pen, x, y, w, h, 0xf4b200, 0xffd23f, 0xb97a00);
        pen.fillStyle(0xb97a00).fillRect(x + 1, y + 6, w - 2, 1);
        for (let i = 0; i < 9; i++) pen.fillStyle(0x7a5200).fillRect(x + 5 + i * 6, y + 10, 3, 11); // slots
        pen.fillStyle(0x7a5200).fillRect(x + 24, y + 2, 14, 3);                                      // hand hole
        break;
      case "fridge":     // an upright fridge: freezer door above, fridge door below
        inkBox(pen, x, y, w, h, STEEL, STEEL_LIGHT, STEEL_DARK);
        pen.fillStyle(0xffffff, 0.25).fillRect(x + 1, y + 2, 2, h - 9);
        pen.fillStyle(INK).fillRect(x + 1, y + 22, w - 2, 1);
        pen.fillStyle(STEEL_DEEP).fillRect(x + 6, y + 7, 3, 10).fillRect(x + 6, y + 28, 3, 22);
        pen.fillStyle(INK).fillRect(x + 29, y + 5, 13, 7);
        pen.fillStyle(0x6fcf4a).fillRect(x + 31, y + 7, 5, 3);
        pen.fillStyle(0xfdd204).fillRect(x + 28, y + 31, 9, 9);                                      // a note stuck on the door
        pen.fillStyle(0xcf0000).fillRect(x + 31, y + 30, 3, 2);
        pen.fillStyle(0x3d4558).fillRect(x + 1, y + h - 7, w - 2, 6);
        break;
      case "range":      // the cooker: black grates on top, a row of knobs, the oven door
        inkBox(pen, x, y + 4, w, h - 4, STEEL_DARK, STEEL, STEEL_DEEP);
        pen.fillStyle(INK).fillRect(x, y, w, 5);
        for (let i = 0; i < 4; i++) pen.fillStyle(0x2a2730).fillRect(x + 4 + i * 23, y + 1, 19, 3);
        for (let i = 0; i < 5; i++) { pen.fillStyle(INK).fillRect(x + 9 + i * 18, y + 8, 6, 6); pen.fillStyle(0xe8322a).fillRect(x + 11 + i * 18, y + 9, 2, 2); }
        inkBox(pen, x + 8, y + 18, w - 16, 32, STEEL_DEEP, STEEL_DARK, 0x3d4558);
        pen.fillStyle(STEEL_LIGHT).fillRect(x + 14, y + 21, w - 28, 2);                              // handle
        pen.fillStyle(INK).fillRect(x + 16, y + 27, w - 32, 17);
        pen.fillStyle(0x4a1c0a).fillRect(x + 17, y + 28, w - 34, 15);
        pen.fillStyle(0xff9b21).fillRect(x + 20, y + 38, w - 40, 4);                                 // the oven is on
        pen.fillStyle(0xffe066).fillRect(x + 28, y + 39, 10, 2).fillRect(x + 54, y + 39, 8, 2);
        pen.fillStyle(INK).fillRect(x + 4, y + h - 3, 8, 3).fillRect(x + w - 12, y + h - 3, 8, 3);   // feet
        break;
      case "pallet":     // a wooden pallet
        pen.fillStyle(0x07050f).fillRect(x, y + 3, w, 6);
        [0, 62, 124].forEach(k => inkBox(pen, x + k, y + 3, 16, 6, 0x8f6a3c, 0xa67a46, 0x6b4a26));
        inkBox(pen, x, y, w, 4, 0xb98a52, 0xd3a66c, 0x8f6a3c);
        for (let i = 1; i < 5; i++) pen.fillStyle(INK).fillRect(x + i * 28, y + 1, 1, 2);
        inkBox(pen, x, y + 8, w, 4, 0xa67a46, 0xb98a52, 0x6b4a26);
        break;
      case "sacks":      // three fat sacks of flour, one on another
        for (let i = 0; i < 3; i++) {
          const by = y + i * 21, hh = i === 2 ? 22 : 21;
          pen.fillStyle(INK).fillRect(x + 2, by, w - 4, hh).fillRect(x, by + 3, w, hh - 6).fillRect(x + 1, by + 1, w - 2, hh - 2);
          pen.fillStyle(0xcdb98b).fillRect(x + 3, by + 1, w - 6, hh - 2).fillRect(x + 1, by + 4, w - 2, hh - 8).fillRect(x + 2, by + 2, w - 4, hh - 4);
          pen.fillStyle(0xe6d7ae).fillRect(x + 4, by + 2, w - 8, 2);                                  // the light on its top
          pen.fillStyle(0xa89466).fillRect(x + 3, by + hh - 4, w - 6, 2);                             // its shadowed belly
          for (let j = 5; j < hh - 5; j += 3) pen.fillStyle(0x7d6c44).fillRect(x + 6, by + j, 1, 2).fillRect(x + w - 7, by + j, 1, 2); // stitched ends
          pen.fillStyle(0x3f6fc0).fillRect(x + 19, by + 7, 22, 3);                                    // the mill's blue band
          pen.fillStyle(0x7d6c44).fillRect(x + 23, by + 12, 14, 1).fillRect(x + 26, by + 14, 8, 1);   // small print
        }
        break;
      case "freezer":    // a chest freezer: lid, handle, grille
        inkBox(pen, x, y + 8, w, h - 8, 0xdfe3ea, 0xffffff, 0xaeb7c4);
        inkBox(pen, x, y, w, 10, 0xc9d3de, 0xf2f5f9, 0x8f9bb0);                                       // the lid
        pen.fillStyle(INK).fillRect(x + 25, y + 11, 20, 4);
        pen.fillStyle(STEEL_DEEP).fillRect(x + 26, y + 12, 18, 2);                                    // handle
        pen.fillStyle(0xffffff, 0.5).fillRect(x + 2, y + 10, 2, h - 16);
        pen.fillStyle(INK).fillRect(x + 44, y + 22, 20, 12);
        for (let i = 0; i < 5; i++) pen.fillStyle(0x8690a0).fillRect(x + 45, y + 23 + i * 2, 18, 1);  // grille
        pen.fillStyle(0x2bb3e4).fillRect(x + 8, y + 19, 12, 6);                                       // the maker's plate
        pen.fillStyle(0xffffff).fillRect(x + 10, y + 21, 8, 1);
        pen.fillStyle(0xe8322a).fillRect(x + 8, y + 29, 3, 3);                                        // "on" light
        pen.fillStyle(0x3d4558).fillRect(x + 1, y + h - 4, w - 2, 3);
        break;
    }
  }

  // ---------- Building the kitchen ----------

  private buildBackdrop() {
    const w = viewW(this);
    // The brick wall. It is glued to the view and only its pattern slides, slower than the floor.
    this.wall = this.add.tileSprite(0, 0, w, GROUND, "bricks").setOrigin(0, 0).setDepth(-4);
    // Hanging red lamps, each with a soft cone of light.
    this.lamps = this.add.container(0, 0).setDepth(-3);
    for (let i = -1; i <= 7; i++) { // enough lamps for the whole trip, including the run-off at both ends
      const x = 120 + i * LAMP_GAP;
      this.lamps.add(this.add.image(x, 0, "lv_cone").setOrigin(0.5, 0));
      this.lamps.add(this.add.image(x, 28, "lv_shade").setOrigin(0.5, 0));
    }
    // The conveyor belt behind the floor, carrying what the team's page shows on it: potatoes, bags, baskets of fries.
    // Everything on it is the team's own drawing, dimmed a little so it stays in the background.
    this.belt = this.add.tileSprite(0, BELT_Y, w, GROUND - BELT_Y, "lv_belt").setOrigin(0, 0).setDepth(-2).setTint(0xc9c4dc);
    this.riders = this.add.container(0, 0).setDepth(-2);
    this.beltRiders = [];
    let n = 0;
    for (let x = BELT_FROM + 60; x < BELT_FROM + BELT_LOOP; x += BELT_GAP, n++) {
      const key = n % 3 === 0 ? "spud" : n % 3 === 1 ? "bag_" + BELT_BAGS[Math.floor(n / 3) % BELT_BAGS.length] : "basket";
      const r = this.add.image(x, BELT_Y + (n % 3 === 1 ? 3 : 1), key).setOrigin(0.5, 1).setTint(0xb9b4cf);
      this.riders.add(r);
      this.beltRiders.push(r);
    }
  }

  private buildKitchen() {
    // The team's pick-up window on the far wall by the finish, on the stone base painted for it...
    this.add.image(GOAL_X + 105, GROUND - 30, "window").setOrigin(0.5, 1).setDepth(0.5);
    // ...the two baskets standing in the fryer's oil (the painted fryer hides their lower halves)...
    // ...the painted pictures...
    this.staticPieces().forEach(([start], i) => this.add.image(start, 0, "lv_static" + i).setOrigin(0, 0).setDepth(1));
    // ...and two of the team's fry baskets standing in the fryer's oil (only the part above the oil is shown).
    [GOAL_X - 40, GOAL_X + 8].forEach(x => this.add.image(x, GROUND - 39, "basket").setOrigin(0.5, 1).setCrop(0, 0, 33, 20).setDepth(1.2));
    arcade(this, GOAL_X - 16, GROUND - 143, "FRY", 12, "#ffd23f", "center").setDepth(1.5);

    // The invisible solid shapes that match them.
    this.solids = this.physics.add.staticGroup();
    this.shelves = this.physics.add.staticGroup();
    FLOORS.forEach(([a, b]) => this.addSolid(a, GROUND, b - a, H - GROUND));
    // The walk-in fridges at both ends are solid from far above the screen down to the floor: nothing gets past, not even on a drum.
    this.addSolid(-FRIDGE_W, -600, FRIDGE_W, GROUND + 600);
    this.addSolid(WORLD, -600, FRIDGE_W, GROUND + 600);
    THINGS.forEach(t => {
      const y = t.y ?? GROUND - t.h;
      if (t.shelf) {
        const s = this.add.zone(t.x + t.w / 2, y + t.h / 2, t.w, t.h);
        this.shelves.add(s);
        const body = s.body as Phaser.Physics.Arcade.StaticBody;
        body.checkCollision.down = false; body.checkCollision.left = false; body.checkCollision.right = false;
      } else this.addSolid(t.x, y, t.w, t.h);
    });
  }

  private addSolid(x: number, y: number, w: number, h: number) {
    const z = this.add.zone(x + w / 2, y + h / 2, w, h);
    this.solids.add(z);
  }

  private buildPickups() {
    this.spuds = this.physics.add.staticGroup();
    SPUDS.forEach(([x, up]) => {
      // The team's potato, drawn twice its size so it can be seen (and caught) on a phone.
      const c = this.spuds.create(x, GROUND - up, "spud") as Phaser.Physics.Arcade.Image;
      c.setScale(2).setDepth(5).refreshBody();
      this.tweens.add({ targets: c, y: c.y - 4, duration: 700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    });
  }

  private spawnPests() {
    ROACHES.forEach(x => {
      const a = this.pests.create(x, GROUND - 18, "roachA") as Spr;
      a.play("roachRun");
      a.setData({ kind: "roach", hp: 2, home: x, dir: -1 }).setDepth(6);
      (a.body as Body).setSize(36, 20).setOffset(4, 4);
    });
    FLIES.forEach(x => {
      const f = this.pests.create(x, 170, "flyA") as Spr;
      f.play("flyBuzz");
      f.setData({ kind: "fly", hp: 1, home: x, awake: false, t: Math.random() * 6 }).setDepth(7);
      (f.body as Body).setAllowGravity(false).setSize(24, 18).setOffset(3, 3);
    });
  }

  /** Writes the numbers the "hud" scene shows (hearts, potatoes, and the end message once there is one). */
  private tellHud(banner?: HudState["banner"]) {
    const s: HudState = { hearts: Math.max(0, this.hearts), heartsMax: HEARTS, spuds: this.got, spudsTotal: SPUDS.length, banner, toast: this.toast };
    this.registry.set(HUD_KEY, s);
  }

  // ---------- Each frame ----------

  update(time: number, delta: number) {
    const dt = Math.min(delta, 100) / 1000; // a long hiccup must not fling things about
    // The belt keeps carrying its load along, round and round.
    this.beltRiders.forEach(b => { b.x += BELT_SPEED * dt; if (b.x > BELT_FROM + BELT_LOOP) b.x -= BELT_LOOP; });
    if (this.ending) return;

    const p = this.player, body = p.body as Body;
    const onGround = body.blocked.down || body.touching.down;
    const L = isDown("left"), R = isDown("right"), U = isDown("up"), D = isDown("down");

    if (onGround) this.lastGround = time;
    const dir = L && !R ? -1 : R && !L ? 1 : 0;

    if (this.riding) { this.ride(time, dt, dir); }
    else {
      // Duck: hold down while (nearly) still on the ground.
      const duck = onGround && D && !dir && Math.abs(body.velocity.x) < 40;
      if (duck !== this.ducking) { this.ducking = duck; this.duckSince = time; if (duck) this.duckBody(); else this.standBody(); play("duck", { rate: duck ? 1 : 1.25, vol: duck ? 1 : 0.7 }); }

      // Momentum: speed builds up and runs down instead of starting and stopping at once.
      let vx = body.velocity.x;
      const top = this.charge >= 0 ? RUN * 0.7 : RUN; // you move a bit slower while charging a jump
      let skidding = false;
      if (dir && !this.ducking) {
        if (vx && Math.sign(vx) !== dir) { vx += dir * SKID * dt; skidding = onGround; }
        else vx += dir * (onGround ? ACCEL : AIR_ACCEL) * dt;
        vx = Phaser.Math.Clamp(vx, -top, top);
        this.facing = dir;
      } else {
        const f = (onGround ? FRICTION : AIR_FRICTION) * dt;
        vx = Math.abs(vx) <= f ? 0 : vx - Math.sign(vx) * f;
      }
      body.setVelocityX(vx);
      if (skidding && time >= this.nextPuff) { this.nextPuff = time + PUFF_SKID_MS; this.puff(p.x - dir * 10, p.y + 32); }

      if (skidding && !this.was.skid && Math.abs(vx) > 60) play("skid");
      this.was.skid = skidding;
      // Landing: louder the faster he comes down.
      if (onGround && this.was.air && this.was.fallV > 110) play("land", { vol: Phaser.Math.Clamp(this.was.fallV / 420, 0.4, 1) });
      this.was.air = !onGround;
      this.was.fallV = onGround ? 0 : body.velocity.y;

      this.jumpControl(time, dt, onGround, body);

      // Fries Guy bobs from side to side as he runs, and leans back when he skids.
      if (Math.abs(vx) > 20 && onGround) {
        this.hop += delta * 0.022; p.setAngle(skidding ? -dir * 10 : Math.sin(this.hop) * 6);
        const step = Math.floor(this.hop / Math.PI + 0.5);     // one foot each time he tips over to the other side
        if (step !== this.was.step && !skidding) play("step", { vol: 0.5 + 0.5 * Math.abs(vx) / RUN });
        this.was.step = step;
      } else { this.hop = 0; this.was.step = 0; p.setAngle(0); }
    }
    this.updateCamera(time, dt);

    // Aim in 8 directions, like the classic run-and-gun games.
    const moving = Math.abs(body.velocity.x) > 20;
    let ax = L ? -1 : R ? 1 : 0, ay = U ? -1 : D && !onGround ? 1 : D && moving && !this.riding ? 1 : 0;
    if (!ax && !ay) ax = this.facing;
    if (U && !L && !R) ax = 0;
    const ang = Math.atan2(ay, ax);
    const shoulderY = this.ducking ? p.y + 20 : p.y + 14; // the bottle is held low enough that a straight squirt hits a roach
    this.aim = ang; this.aimLeft = ax < 0; this.handY = shoulderY - p.y; // placeLook puts the bottle there once the physics has moved him

    if (isDown("shoot") && time >= this.nextShot) { this.nextShot = time + SHOT_GAP; this.shoot(ang, shoulderY); }
    if (this.kit.torch && isDown("shoot") && time >= this.nextFlame) { this.nextFlame = time + TORCH_GAP; this.flame(ang, shoulderY); }
    if (this.kit.torch && isDown("shoot")) feed("torch");
    wasTapped("shoot");
    if (this.kit.tongs) this.pullSpuds(dt);

    this.movePests(delta);
    this.releaseRats();
    this.hearKitchen();

    // Going over the edge of a pit: a falling whistle. Then the bottom.
    const pit = p.y > GROUND - 8 && !onGround;
    if (pit && !this.was.pit) play("fall");
    this.was.pit = pit;
    // Fell into a pit.
    if (p.y > H + 30) this.fall();
    // Reached the fryer.
    if (p.x >= GOAL_X - 50 && (onGround || this.riding)) this.finish(false);
    this.respawnDrums();

    // Blink while safe after a hit.
    p.setAlpha(time < this.safeUntil ? (Math.floor(time / 90) % 2 ? 0.35 : 1) : 1);
  }

  /**
   * Puts Fries Guy's picture (and the bottle he holds) on the unseen box. Runs after every physics step, so the
   * picture never trails behind. The picture stands on its feet, turns to face the way he faces, and copies the
   * box's squash (charging a jump), lean (running, skidding) and blink (just been hit).
   */
  private placeLook() {
    const p = this.player;
    this.look.setPosition(p.x, p.y + FEET).setScale(this.facing * CHAR_SMALL * p.scaleX, CHAR_SMALL * p.scaleY).setAngle(p.angle).setAlpha(p.alpha);
    this.tool.setPosition(p.x + this.facing * GRIP_X, p.y + this.handY - GRIP_UP).setRotation(this.aim).setFlipY(this.aimLeft).setAlpha(p.alpha);
  }

  // ---------- Jumping (hold to charge, let go to jump) ----------

  /** Builds up the jump while Jump is held. The phone gives one short buzz when it is full: your thumbs cover the screen, so you feel it instead. */
  private chargeUp(dt: number) {
    const before = this.charge;
    this.charge = Math.min(CHARGE_TIME, this.charge + dt * 1000);
    if (before < CHARGE_TIME && this.charge >= CHARGE_TIME) { vibrate(10); play("chargeFull"); }
    const k = this.charge / CHARGE_TIME;
    if (k < 1 && k > 0.12) feed("charge", 0.4 + 0.6 * k, 0.8 + 0.8 * k); // winding up (not for a quick tap)
  }

  /** The small power bar: k is 0 (empty) to 1 (full). */
  private showCharge(x: number, y: number, k: number) {
    const on = this.charge >= 0;
    this.chargeBack.setVisible(on);
    this.chargeFill.setVisible(on);
    if (!on) return;
    this.chargeBack.setPosition(x - 22, y - 2);
    this.chargeFill.setPosition(x - 20, y).setSize(Math.max(1, 40 * k), 5).setFillStyle(k >= 1 ? 0xffb21e : 0x6fcf4a);
  }

  private jumpControl(time: number, dt: number, onGround: boolean, body: Body) {
    const canJump = onGround || time - this.lastGround < COYOTE;
    const held = isDown("jump");
    const pressed = wasTapped("jump");
    if (onGround) this.drinkReady = true;
    // Energy drink: a fresh press of Jump in mid-air kicks you up again, once per jump.
    if (this.kit.drink && pressed && !onGround && this.drinkReady && this.charge < 0) this.kick(body);
    if (held && onGround && this.charge < 0) this.charge = 0;           // start charging (also if you land while holding)
    if (held && this.charge >= 0) this.chargeUp(dt);
    if (!held && this.charge >= 0) {                                      // let go: jump
      if (canJump && body.velocity.y >= -1) {
        body.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        this.lastGround = 0;
        play("jump", { rate: 1.12 - 0.22 * (this.charge / CHARGE_TIME), vol: 0.75 + 0.25 * (this.charge / CHARGE_TIME) });
        this.puff(this.player.x - 8, this.player.y + 32); this.puff(this.player.x + 8, this.player.y + 32);
      }
      this.charge = -1;
    }
    if (this.charge >= 0 && !canJump) this.charge = -1;                   // walked off an edge while charging
    // Squash down while charging, and show the power bar over your head.
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.player.setScale(1 + 0.08 * k, 1 - 0.14 * k);
    this.showCharge(this.player.x, this.player.y - 52, k);
  }

  // ---------- Camera: one number, camLeft ----------
  // The view aims a little ahead of Fries Guy, further ahead when you duck and hold, and further still on a fast drum.
  // It moves by the clock (not by the frame), so it feels the same on 60 Hz and 120 Hz screens.

  /** How far ahead of Fries Guy the view wants to aim right now. */
  private wantedLook(time: number, w: number): number {
    let want = Math.max(LOOK_AHEAD, LOOK_SHARE * w);
    if (this.ducking && isDown("down") && time - this.duckSince > PEEK_AFTER) want = Math.max(PEEK_DIST, PEEK_SHARE * w);
    if (this.riding) {
      const speed = Math.min(1, Math.abs((this.riding.body as Body).velocity.x) / DRUM_TOP);
      want = Math.max(want, speed * Math.max(DRUM_TOP * 0.5, RIDE_SHARE * w));
    }
    return want;
  }

  private updateCamera(time: number, dt: number) {
    const w = viewW(this);
    this.peek += (this.wantedLook(time, w) - this.peek) * (1 - Math.exp(-PEEK_RATE * dt));
    // The point the view wants in its middle. Nothing moves while that point stays within a little slack of the middle.
    const aim = this.player.x + this.facing * this.peek, mid = this.camLeft + w / 2;
    let off = 0;
    if (aim < mid - CAM_SLACK) off = aim - (mid - CAM_SLACK);
    else if (aim > mid + CAM_SLACK) off = aim - (mid + CAM_SLACK);
    this.camLeft += off * (1 - Math.exp(-CAM_RATE * dt));
    this.placeView();
  }

  /** Jumps the view straight to where it should be (start of the shift, after a fall, when the screen changes shape). */
  private snapCamera() {
    const w = viewW(this);
    this.wall.setSize(w, GROUND);
    this.belt.setSize(w, GROUND - BELT_Y);
    this.peek = this.wantedLook(this.time.now, w);
    this.camLeft = this.player.x + this.facing * this.peek - w / 2;
    this.placeView();
  }

  /** Puts the camera at camLeft and slides the far scenery to match. */
  private placeView() {
    const w = viewW(this), z = zoomOf(this);
    this.camLeft = Phaser.Math.Clamp(this.camLeft, VIEW_MIN(w), VIEW_MAX(w));
    const px = (v: number) => Math.round(v * z) / z; // land on whole screen pixels, so the art never shimmers
    const left = px(this.camLeft);
    setLeft(this, this.cameras.main, left);
    this.wall.x = left;  this.wall.tilePositionX = px(left * FAR);
    this.belt.x = left;  this.belt.tilePositionX = px(left * NEAR);
    this.lamps.x = px(left * (1 - FAR));
    this.riders.x = px(left * (1 - NEAR));
  }

  // ---------- Riding an oil drum ----------

  private mount(d: Spr) {
    if (this.riding || this.ending || this.time.now < this.mountAfter) return;
    if (this.ducking) return;
    // You get on by landing on it (jump onto it). Walking past leaves it alone, so nobody ends up riding by accident.
    const pb = this.player.body as Body;
    if (pb.velocity.y < 60 || pb.bottom > d.y) return;
    this.riding = d;
    this.charge = -1;
    this.drumRest = 0;
    wasTapped("down"); // forget an old press of Down, or you would hop straight off again
    this.player.setScale(1).setAngle(0);
    const b = this.player.body as Body;
    b.setVelocity(0, 0).setAllowGravity(false);
    b.moves = false; // the drum carries you now
    play("drumOn");
    this.was.air = false; this.was.drumAir = false; this.was.drumV = 0;
  }

  private dismount(jump: boolean) {
    const d = this.riding;
    if (!d) return;
    this.riding = null;
    this.mountAfter = this.time.now + 600;
    play("drumOff");
    const b = this.player.body as Body;
    b.moves = true; b.setAllowGravity(true);
    b.setVelocity((d.body as Body).velocity.x * 0.6, jump ? -360 : -150);
    this.player.setAngle(0);
  }

  private ride(time: number, dt: number, dir: number) {
    const d = this.riding!, db = d.body as Body;
    // Resting counts as "on the ground" too: a drum can sit wedged on the corner of a box, where the physics
    // reports nothing underneath it, and you must still be able to flip it free.
    this.drumRest = Math.abs(db.velocity.y) < 30 ? this.drumRest + dt * 1000 : 0;
    const onGround = db.blocked.down || db.touching.down || this.drumRest > 140;
    let vx = db.velocity.x;
    if (onGround && this.was.drumAir) this.at("drumLand", d.x);
    this.was.drumAir = !onGround;
    if ((db.blocked.left || db.blocked.right) && Math.abs(this.was.drumV) > 70) this.at("drumBump", d.x, Math.min(1, Math.abs(this.was.drumV) / 200));
    this.was.drumV = vx;
    if (dir) {
      // Slow to turn round: pushing against the roll only brakes it at first.
      vx += dir * (vx && Math.sign(vx) !== dir ? DRUM_SKID : DRUM_ACCEL) * dt;
      this.facing = dir;
    } else {
      const f = DRUM_DRAG * dt;
      vx = Math.abs(vx) <= f ? 0 : vx - Math.sign(vx) * f;
    }
    db.setVelocityX(vx);
    d.setAngle(d.angle + (vx * dt) / 29 * (180 / Math.PI)); // roll the right amount for the distance moved
    if (onGround && Math.abs(vx) > 140 && time >= this.nextPuff) { this.nextPuff = time + PUFF_ROLL_MS; this.puff(d.x - Math.sign(vx) * 24, d.y + 32); }

    // Jump flips the drum: you and the drum hop together and it does a full spin. Hold Jump longer for a bigger flip.
    const held = isDown("jump");
    wasTapped("jump");
    if (held && onGround && this.charge < 0) this.charge = 0;
    if (held && this.charge >= 0) this.chargeUp(dt);
    if (!held && this.charge >= 0) {
      if (onGround) {
        this.drumRest = 0;
        play("drumFlip");
        db.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        // From a standstill (say, pressed against a box) the flip still carries you forward, so you can get over it.
        if (Math.abs(vx) < 150) { vx = this.facing * 150; db.setVelocityX(vx); }
        this.tweens.add({ targets: d, angle: d.angle + 360 * (vx < 0 ? -1 : 1), duration: 520 });
      }
      this.charge = -1;
    }
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.showCharge(d.x, d.y - 120, k);

    // You stand on top of the drum and lean with its speed.
    this.player.setPosition(d.x, d.y - 29 - 31 + 3 * k); // feet (33 px below his middle) on top of the drum
    this.player.setAngle(Phaser.Math.Clamp(vx / DRUM_TOP, -1, 1) * 8);

    if (wasTapped("down")) this.dismount(true); // Down: hop off
    if (d.y > H + 30) { this.riding = null; const b = this.player.body as Body; b.moves = true; b.setAllowGravity(true); }
  }

  private drumHits(d: Spr, e: Spr) {
    if (!e.active || d !== this.riding) return;
    const fast = Math.abs((d.body as Body).velocity.x) > 90 || (d.body as Body).velocity.y > 50;
    if (e.getData("kind") === "roach" && fast) {           // a fast drum flattens roaches
      this.popped++;
      this.at("roachSquash", e.x); this.burst(e.x, e.y, 0x8fbf3a); e.destroy();
    } else if (e.getData("kind") !== "fly") {              // rats (and slow bumps) knock you off
      this.dismount(false);
      this.hurt();
    }
  }

  private respawnDrums() {
    this.drums.getChildren().forEach(o => {
      const d = o as Spr;
      if (d.y < H + 60 || d === this.riding) return;
      const home = d.getData("home") as number;
      d.setPosition(home, GROUND - 60).setAngle(0);
      (d.body as Body).setVelocity(0, 0);
    });
  }

  private puff(x: number, y: number) {
    const d = this.add.image(x, y, "dust").setDepth(9).setAlpha(0.9);
    this.tweens.add({ targets: d, y: y - 8, x: x + Phaser.Math.Between(-6, 6), alpha: 0, scale: 1.8, duration: 320, onComplete: () => d.destroy() });
  }

  /** A splash of drops in the given colour: ketchup on a wall, a burst pest, a drop of grease landing. */
  private burst(x: number, y: number, color: number, scale = 1.2) {
    const s = this.add.image(x, y, "splat").setDepth(8).setTint(color).setScale(scale * 0.6);
    this.tweens.add({ targets: s, alpha: 0, scale: scale * 1.6, y: y - 5, duration: 280, onComplete: () => s.destroy() });
  }

  /** Steam off the fryer at the finish, when it is on screen. */
  private steam() {
    if (this.ending || GOAL_X < this.camLeft - 80 || GOAL_X - 80 > this.camLeft + viewW(this)) return;
    const x = GOAL_X - 40 + (Math.random() < 0.5 ? 0 : 48) + Phaser.Math.Between(-8, 8);
    const s = this.add.image(x, GROUND - 78, "dust").setDepth(1.4).setAlpha(0.5);
    this.tweens.add({ targets: s, y: GROUND - 118, x: x + Phaser.Math.Between(-6, 6), alpha: 0, scale: 2.4, duration: 900, onComplete: () => s.destroy() });
  }

  private standBody() { this.look.setTexture("chef"); (this.player.body as Body).setSize(30, 60).setOffset(12, 12); } // the box is 54 x 78, his feet at 72
  private duckBody() { this.look.setTexture("chefDuck"); (this.player.body as Body).setSize(34, 48).setOffset(10, 24); }

  private shoot(ang: number, y: number) {
    if (this.shots.countActive() >= 6) return;
    const x = this.player.x + this.facing * HAND_X + Math.cos(ang) * 34, yy = y + Math.sin(ang) * 34; // from the nozzle
    const sauce = this.kit.sauce;
    const s = this.shots.create(x, yy, sauce ? "jet" : "blob") as Img;
    s.setDepth(9);
    if (sauce) {
      s.setRotation(ang).setData("seen", new Set<Spr>());             // a jet of hot sauce remembers which pests it has already gone through
      (s.body as Body).setAllowGravity(false).setCircle(4, 7, -1);
    } else (s.body as Body).setAllowGravity(false).setCircle(4, 1, 1);
    s.setVelocity(Math.cos(ang) * SHOT_SPEED, Math.sin(ang) * SHOT_SPEED);
    play(sauce ? "jet" : "squirt");
    this.time.delayedCall(SHOT_LIFE, () => s.destroy());
    this.tweens.add({ targets: this.tool, scaleX: CHAR_SMALL * 0.8, duration: 50, yoyo: true });
  }

  /** A squirt hits something solid: it leaves a splash. */
  private splat(s: Img) {
    if (!s.active) return;
    this.at("splat", s.x);
    this.burst(s.x, s.y, s.getData("seen") ? 0xff7a1a : 0xcf0000, 0.9);
    s.destroy();
  }

  private movePests(delta: number) {
    const px = this.player.x, py = this.player.y;
    const viewRight = this.camLeft + viewW(this);
    this.pests.getChildren().forEach(o => {
      const e = o as Spr, b = e.body as Body;
      const kind = e.getData("kind");
      if (kind === "roach") {
        const home = e.getData("home") as number;
        let dir = e.getData("dir") as number;
        if (e.x < home - 90) dir = 1; else if (e.x > home + 90) dir = -1;
        if (b.blocked.left) dir = 1; else if (b.blocked.right) dir = -1;
        e.setData("dir", dir);
        b.setVelocityX(dir * 45);
        e.setFlipX(dir < 0);
      } else if (kind === "fly") {
        // A fly wakes up as it is about to come into view, whatever the width of the screen.
        if (!e.getData("awake") && e.x < viewRight + 30 && e.x > this.camLeft - 30) { e.setData("awake", true); this.at("flyWake", e.x); }
        if (!e.getData("awake")) return;
        const t = (e.getData("t") as number) + delta / 1000;
        e.setData("t", t);
        const tx = px - e.x, ty = (py - 30) - e.y;
        const d = Math.hypot(tx, ty) || 1;
        b.setVelocity((tx / d) * 70, (ty / d) * 50 + Math.sin(t * 5) * 70);
        e.setFlipX(tx < 0);
      } else if (kind === "rat") {
        const landed = b.blocked.down || b.touching.down;
        if (e.getData("dropping")) {                       // still falling in from above (out of the duct): straight down, so you can see where it will land
          if (!landed) { b.setVelocityX(0); return; }
          e.setData("dropping", false);
        }
        b.setVelocityX(-RAT_SPEED);
        if (landed && b.blocked.left) { b.setVelocityY(-RAT_HOP); this.at("ratHop", e.x); } // something in the way: hop over it instead of sitting stuck behind it
        if (e.y > H + 40) e.destroy();
      }
    });
  }

  private releaseRats() {
    RAT_TRIGGERS.forEach(x => {
      if (this.ratsDone.has(x) || this.player.x < x) return;
      this.ratsDone.add(x);
      // A rat comes running at you from just beyond the right edge of the view, whatever the width of the screen.
      // It has to start on your stretch of floor (or it would only run into a pit). If that spot is in view,
      // it drops in from above instead, so you always see it coming.
      const viewRight = this.camLeft + viewW(this);
      const piece = FLOORS.find(([a, b]) => this.player.x >= a && this.player.x <= b) ?? FLOORS[FLOORS.length - 1];
      const ax = Math.min(Math.max(viewRight + 40, this.player.x + 240), piece[1] - 40);
      const inView = ax < viewRight;
      const a = this.pests.create(ax, inView ? -30 : GROUND - 60, "ratA") as Spr;
      a.play("ratRun");
      this.at("ratIn", ax);
      a.setData({ kind: "rat", hp: 3, dropping: inView }).setDepth(6);
      (a.body as Body).setSize(36, 18).setOffset(6, 6); // box-shaped for the same reason as the drums
    });
  }

  // ---------- What you hear ----------

  /** Plays a sound that comes from somewhere in the kitchen: from the left or right, and quieter when it is far off or out of view. */
  private at(name: SoundName, x: number, vol = 1) {
    const { near, pan } = this.ear(x);
    play(name, { vol: vol * near, pan });
  }
  private ear(x: number) {
    const w = viewW(this), k = (x - this.camLeft) / w;                  // 0 is the left edge of the view, 1 the right
    const out = Math.max(0, -k, k - 1) * w;                             // how far out of view, in pixels
    return { near: Math.max(0, (1 - out / 160) * (1 - 0.45 * Math.min(1, Math.abs(x - this.player.x) / 520))), pan: Phaser.Math.Clamp((k - 0.5) * 1.4, -0.8, 0.8) };
  }

  /** The endless sounds: roaches scuttling, flies buzzing, rats running, drums rolling, the fryer. The nearest of each kind is heard. */
  private hearKitchen() {
    const best: Partial<Record<"roachRun" | "flyBuzz" | "ratRun" | "roll", { near: number; pan: number; rate: number; vol: number }>> = {};
    const hear = (name: "roachRun" | "flyBuzz" | "ratRun" | "roll", x: number, rate: number, vol = 1) => {
      const e = this.ear(x);
      if (e.near * vol > (best[name] ? best[name].near * best[name].vol : 0.02)) best[name] = { ...e, rate, vol };
    };
    const now = this.time.now;
    this.pests.getChildren().forEach(o => {
      const e = o as Spr, b = e.body as Body, d = Math.abs(e.x - this.player.x), kind = e.getData("kind");
      if (kind === "roach") {
        hear("roachRun", e.x, 1);
        if (d < 150 && now > ((e.getData("hissAt") as number | undefined) ?? 0)) { e.setData("hissAt", now + 2200 + Math.random() * 2600); this.at("roachHiss", e.x); }
      } else if (kind === "fly" && e.getData("awake")) hear("flyBuzz", e.x, 0.95 + b.velocity.y / 700 + 0.15 * Math.max(0, 1 - d / 200), 0.35 + 0.65 * Math.max(0, 1 - d / 360));
      else if (kind === "rat") {
        if (b.blocked.down) hear("ratRun", e.x, 1);
        if (now > ((e.getData("squeakAt") as number | undefined) ?? 0)) { if (e.getData("squeakAt")) this.at("ratSqueak", e.x); e.setData("squeakAt", now + 700 + Math.random() * 900); }
      }
    });
    this.drums.getChildren().forEach(o => {
      const d = o as Spr, b = d.body as Body, v = Math.abs(b.velocity.x) / DRUM_TOP;
      if (v > 0.06 && (b.blocked.down || (d === this.riding && this.drumRest > 140))) hear("roll", d.x, 0.6 + 0.9 * v, 0.3 + 0.7 * v);
    });
    (Object.keys(best) as (keyof typeof best)[]).forEach(n => { const s = best[n]!; feed(n, s.near * s.vol, s.rate, s.pan); });
    const f = this.ear(GOAL_X);
    feed("fryer", f.near, 1, f.pan);
    // Ducked and looking ahead.
    const peek = this.ducking && isDown("down") && now - this.duckSince > PEEK_AFTER;
    if (peek && !this.was.peek) play("peek");
    this.was.peek = peek;
  }

  private drip(x: number) {
    if (this.ending || x < this.camLeft - 40 || x > this.camLeft + viewW(this) + 40) return; // only drip where you can see it
    this.at("drip", x);
    const d = this.drops.create(x, 76, "drop") as Img;
    d.setDepth(8);
    (d.body as Body).setSize(9, 13).setOffset(2, 4).setMaxVelocityY(360);
    d.setScale(0.4);
    this.tweens.add({ targets: d, scale: 1, duration: 260 });
  }

  private popDrop(d: Img, sound?: SoundName) {
    if (!d.active) return;
    if (sound) this.at(sound, d.x);
    this.burst(d.x, d.y + 4, 0xf2a516, 0.8);
    d.destroy();
  }

  private hitPest(s: Img, e: Spr) {
    if (!s.active || !e.active) return;
    const seen = s.getData("seen") as Set<Spr> | undefined;
    if (seen) {                                   // hot sauce: goes on through, but hits each pest only once
      if (seen.has(e)) return;
      seen.add(e);
      if (seen.size >= SAUCE_PIERCE) s.destroy();
    } else s.destroy();                           // ketchup: stops at the first pest
    this.damage(e, seen ? SAUCE_DAMAGE : 1);
  }

  /** Takes points off a pest; at zero it bursts. */
  private damage(e: Spr, points: number, burning = false) {
    const hp = (e.getData("hp") as number) - points;
    e.setData("hp", hp);
    this.tweens.add({ targets: e, alpha: 0.3, duration: 60, yoyo: true });
    const kind = e.getData("kind") as "roach" | "fly" | "rat";
    if (burning) this.at("sizzle", e.x);
    if (hp > 0) { if (!burning && kind !== "fly") this.at(kind === "rat" ? "ratHit" : "roachHit", e.x); return; }
    this.at(({ roach: "roachDie", fly: "flyDie", rat: "ratDie" } as const)[kind], e.x);
    this.popped++;
    this.burst(e.x, e.y, e.getData("kind") === "rat" ? 0xc9c9d6 : 0x8fbf3a, 1.6); // bugs go in a green splat, a rat in a puff of fur
    e.destroy();
  }

  // ---------- Gear ----------

  /** Blowtorch: one puff of flame from the nozzle, in the direction you aim. */
  private flame(ang: number, y: number) {
    const x = this.player.x + this.facing * 6 + Math.cos(ang) * 42, yy = y + Math.sin(ang) * 42;
    const f = this.flames.create(x, yy, "flameA") as Spr;
    f.play("flame");
    f.setDepth(9).setRotation(ang + Math.PI / 2).setScale(1.2);       // the picture's tip points up, so turn it to point where you aim
    (f.body as Body).setAllowGravity(false).setCircle(8, -1, 0);
    const pv = (this.riding ? this.riding.body : this.player.body) as Body; // the flame keeps up with you when you run
    f.setVelocity(Math.cos(ang) * TORCH_SPEED + pv.velocity.x, Math.sin(ang) * TORCH_SPEED);
    this.tweens.add({ targets: f, scale: 2.5, alpha: 0.2, duration: TORCH_LIFE, onComplete: () => f.destroy() }); // it swells and thins out as it goes
  }

  /** A flame touching a pest: it burns a little at a time, not all at once. */
  private burn(e: Spr) {
    if (!e.active) return;
    const now = this.time.now;
    if (now < ((e.getData("burnAt") as number | undefined) ?? 0)) return;
    e.setData("burnAt", now + TORCH_BURN_MS);
    this.damage(e, 1, true);
  }

  /** Energy drink: a second jump in mid-air, with a yellow flash under your feet. */
  private kick(body: Body) {
    this.drinkReady = false;
    body.setVelocityY(-DRINK_LIFT);
    vibrate(8);
    play("airJump");
    const p = this.player;
    this.burst(p.x, p.y + 30, 0xfdd204, 1.4);
    this.puff(p.x - 8, p.y + 32); this.puff(p.x + 8, p.y + 32);
  }

  /** Tongs (once you have them): potatoes close by jump into your hands. */
  private pullSpuds(dt: number) {
    const p = this.player, list = this.spuds.getChildren();
    for (let i = list.length - 1; i >= 0; i--) {  // backwards, because grabbing one takes it out of the list
      const c = list[i] as Phaser.Physics.Arcade.Image;
      if (!c.active) continue;
      const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
      if (!c.getData("pulled")) {
        if (d > TONGS_REACH) continue;
        c.setData("pulled", true);
        play("tongs");
        this.tweens.killTweensOf(c);              // it stops bobbing: it is on its way to you now
      }
      if (d < 18) { this.collect(c); continue; }
      const step = Math.min(d, TONGS_PULL * dt);
      c.setPosition(c.x + (dx / d) * step, c.y + (dy / d) * step);
    }
  }

  /** Puts the tongs where they hide: hung on the walk-in fridge behind the start. They glint now and then, for those who look. */
  private hideTongs() {
    const m = this.physics.add.staticImage(TONGS_AT.x, TONGS_AT.y, "icoTongs").setDepth(1.6);
    (m.body as Phaser.Physics.Arcade.StaticBody).setSize(60, 40);     // a little generous: you only have to brush them
    const glint = this.add.image(TONGS_AT.x + 9, TONGS_AT.y - 11, "glint").setDepth(1.7).setAlpha(0);
    this.tweens.add({ targets: glint, alpha: { from: 0, to: 1 }, scale: { from: 0.4, to: 1.4 }, angle: 90, duration: 380, yoyo: true, repeat: -1, repeatDelay: 2200, delay: 900 });
    this.physics.add.overlap(this.player, m, () => {
      if (!m.active) return;
      m.destroy(); glint.destroy();
      const save = load();                        // saved at once: they stay yours even if this shift goes badly
      save.gear.tongs = true;
      store(save);
      this.kit.tongs = true;
      vibrate([15, 30, 15]);
      play("foundTongs");
      this.toast = { id: Date.now(), title: "TONGS!", text: "Potatoes near you now jump into your hands." };
      this.tellHud();
    });
  }

  private collect(c: Phaser.Physics.Arcade.Image) {
    if (!c.active) return;
    this.got++;
    play("grab", { rate: 0.92 + 0.02 * this.got });        // a little higher with every potato
    this.tellHud();
    const t = arcade(this, c.x, c.y - 22, "+1", 12, "#ffd23f", "center").setDepth(20);
    this.tweens.add({ targets: t, y: t.y - 16, alpha: 0, duration: 500, onComplete: () => t.destroy() });
    c.destroy();
  }

  private hurt(grease = false) {
    const now = this.time.now;
    if (this.ending || now < this.safeUntil) return;
    if (this.riding) this.dismount(false);
    this.hearts--;
    this.safeUntil = now + SAFE_TIME;
    vibrate(40); // the phone buzzes when you are hit
    play(grease ? "burnt" : "hurt");
    // A short shake of about 4 px, whatever the zoom (Phaser's shake grows with the picture's real size and its zoom).
    this.cameras.main.shake(120, 4 / (this.scale.width * zoomOf(this)));
    (this.player.body as Body).setVelocity(-this.facing * 160, -240);
    if (this.hearts <= 0) { this.finish(true); return; }               // the last of the 15 hearts: the shift is over
    this.tellHud();
  }

  private fall() {
    if (this.riding) this.dismount(false);
    this.charge = -1;
    this.hearts--;
    vibrate(40);
    play(this.player.x < FLOORS[1][0] + 30 ? "plunge" : "cellar");  // the first pit is the grease trap, the others lead to the cellar
    if (this.hearts <= 0) { this.finish(true); return; }
    play("back", { delay: 0.35 });
    const back = CHECKPOINTS.filter(c => c < this.player.x).pop() ?? CHECKPOINTS[0];
    this.player.setPosition(back, GROUND - 60);
    (this.player.body as Body).setVelocity(0, 0);
    this.safeUntil = this.time.now + SAFE_TIME;
    this.tellHud();
    this.snapCamera();
  }

  private finish(failed: boolean) {
    if (this.ending) return;
    this.ending = true;
    this.charge = -1;
    this.showCharge(0, 0, 0);
    (this.player.body as Body).setVelocity(0, 0);
    this.physics.pause();
    play(failed ? "failed" : "madeIt", { delay: failed ? 0.25 : 0 });
    const r: Result = { spuds: this.got, spudsTotal: SPUDS.length, hearts: Math.max(0, this.hearts), heartsMax: HEARTS, pests: this.popped, failed };
    this.tellHud({ text: failed ? "Out of hearts!" : "Made it to the fryer!", bad: failed });
    this.time.delayedCall(1100, () => this.scene.start(failed ? "verdict" : "cook", r));
  }
}
