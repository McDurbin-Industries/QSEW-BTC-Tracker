// The mission: a side-scrolling run-and-gun along the counter of a fast-food kitchen.
// You are Fries Guy, spatula in one hand and a broken plastic fork in the other. The fork flicks peas.
// Grab crumbs, dodge water drops and rolling apples, pop the ants and flies, and reach the bottle-cap pan at the end.
//
// How the picture is put together (this matters for speed on phones):
//   - Everything that never moves (counter, boxes, signs, the stove, pipes) is painted ONCE into a few pictures.
//   - The wall, the lamps and the conveyor belt behind are moved by hand each frame, slower than the counter,
//     which makes them look further away.
//   - The camera is one number, camLeft: how far along the counter the view starts.
//   - Hearts and the crumb count are drawn by a separate scene ("hud") that sits still on top.
//   - What Fries Guy has with him (toothpick spear, fridge magnet, armour, hook, flamethrower, apron) is read from
//     the save when the mission starts. What each thing is, and what it costs, is in gear.ts.
// The view is always 360 high but its width changes with the screen (540 upright, about 880 to 1055 sideways),
// so nothing here may assume a fixed width: ask viewW(this).

import Phaser from "phaser";
import { H, viewW, zoomOf, setLeft, onResize } from "../view";
import { markScene, vibrate } from "../shell";
import { arcade } from "../ui";
import { paperBox, pixelTexture, wornChef, FRIES, CHAR_SMALL } from "../art";
import { load, store, levelOf } from "../save";
import { kitOf, MAGNET_LEVEL, HEARTS_PER_LIFE, LIVES, type Kit } from "../gear";
import { isDown, wasTapped, clearAll } from "../input";
import { HUD_KEY, type HudState } from "./Hud";

export const GROUND = 292;      // height of the counter top on screen
const WORLD = 3600;             // length of the counter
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
// The thread spool you can ride: rolls faster than you run, keeps rolling, and is slow to turn round.
const SPOOL_TOP = 290, SPOOL_ACCEL = 260, SPOOL_DRAG = 110, SPOOL_SKID = 380, SPOOLS = [150, 2040];
const SHOT_SPEED = 430, SHOT_GAP = 220, SHOT_LIFE = 900; // peas: speed, milliseconds between shots, how long one flies
const HEARTS = HEARTS_PER_LIFE;      // the owner's rule: 3 hearts is one life, and there are 5 lives per game (the numbers are in gear.ts)
const SAFE_TIME = 1400;              // after a hit you blink and can't be hit again for this long
const LIFE_SAFE_TIME = 2400;         // a longer breather when a new life starts
// Fries Guy's picture is separate from the box the physics moves (see "His picture" below).
const FEET = 33;                     // the box is 78 tall, drawn round its middle; his soles are 33 below that
const HAND_X = 6;                    // peas leave from a point this far ahead of his middle (and 34 further along the aim)
const GRIP_X = 9, GRIP_UP = 6;       // the fork or spear is drawn in his front hand: a little further out and higher than that point
const APPLE_SPEED = 130, APPLE_HOP = 430; // apples roll at you, and hop over boxes instead of getting stuck behind them
const PUFF_SKID_MS = 35, PUFF_ROLL_MS = 55; // dust: one puff every so many milliseconds (by the clock, so 60 Hz and 120 Hz screens look alike)

// Gear (what each thing is and what it costs is in gear.ts; these are only the numbers for how it behaves here).
const SPEAR_DAMAGE = 2, SPEAR_PIERCE = 3;         // toothpick spear: hits twice as hard as a pea and goes through up to 3 pests
const MAGNET_REACH = 84, MAGNET_PULL = 320;       // fridge magnet: crumbs this close fly to you, this fast
const MAGNET_AT = { x: -9, y: GROUND - 150 };     // where the magnet hides: stuck on the fridge BEHIND your starting spot (needs a fair jump)
const HOOK_LIFT = 400;                            // rubber-band hook: how hard it yanks you up (about 80 px higher)
const FLAME_GAP = 80, FLAME_LIFE = 260, FLAME_SPEED = 190, FLAME_BURN_MS = 200; // matchstick flamethrower: a short stream of flame (about 90 px) while you shoot

// Scenery behind the counter.
const BELT_Y = 238, BELT_SPEED = 20, BAG_GAP = 210, BAG_FROM = -330, BAG_LOOP = 3570; // the conveyor belt and the paper bags riding on it
const LAMP_GAP = 300;
const FAR = 0.35, NEAR = 0.7;   // how fast the wall + lamps, and the belt, move compared with the counter (1 = same speed)
const CHUNK = 1000;             // the painted counter is cut into pictures this wide (cuts fall where nothing see-through crosses)
// The view may run a little past both ends of the counter, so Fries Guy is not squeezed against the screen edge
// (and under your thumb) at the start, and the pan is not under the Jump and Shoot buttons at the finish.
// The kitchen simply carries on there: more wall, counter and belt, with a tall steel fridge side blocking the way.
const RUNOFF_L = 400, RUNOFF_R = 460, FRIDGE_W = 120;
const VIEW_MIN = (w: number) => -(0.42 * w - 60);   // furthest left the view may start
const VIEW_MAX = (w: number) => WORLD - 0.58 * w;   // furthest right the view may start

// Counter pieces with gaps between them. Fall in a gap and you lose a heart.
const COUNTERS: [number, number][] = [[0, 900], [980, 1900], [1990, 2900], [2980, WORLD]];
const CHECKPOINTS = [80, 1030, 2040, 3030];
const GOAL_X = 3420;

type Box = { x: number; w: number; h: number; color: number; y?: number; shelf?: boolean; kind?: string };
// Things on the counter to jump on. "shelf" ones float and can be jumped up through from below.
const BOXES: Box[] = [
  { x: 330, w: 56, h: 78, color: 0xd2322a, kind: "fries" },      // red fry carton
  { x: 600, w: 40, h: 44, color: 0xf3efe4, kind: "cup" },        // paper cup
  { x: 1150, w: 96, h: 34, color: 0x9aa3ad, kind: "napkins" },   // steel napkin box
  { x: 1168, w: 62, h: 28, color: 0xffd23f, y: GROUND - 34 - 28, kind: "burger" }, // stack of burger boxes
  { x: 1420, w: 48, h: 70, color: 0xc0392b, kind: "ketchup" },   // ketchup bottle
  { x: 1600, w: 120, h: 10, color: 0x6c7680, y: 216, shelf: true }, // steel shelf
  { x: 2150, w: 96, h: 60, color: 0x5a5f6a, kind: "fryer" },     // fryer
  { x: 2350, w: 110, h: 10, color: 0x6c7680, y: 212, shelf: true }, // steel shelf
  { x: 2600, w: 140, h: 12, color: 0xe08a2a },                   // tray
  { x: 2760, w: 60, h: 64, color: 0xffd23f, kind: "mustard" },   // mustard bottle
  { x: 3160, w: 70, h: 40, color: 0x8a4f1f, kind: "hash" },      // hash brown box
];

// Crumbs to collect: [x, y above the counter, kind]
const CRUMBS: [number, number, string][] = [
  [200, 20, "crumb"], [358, 98, "cheese"], [480, 20, "cereal"], [620, 64, "crumb"], [940, 90, "cheese"],
  [1100, 20, "crumb"], [1198, 82, "cereal"], [1444, 90, "crumb"], [1660, 106, "cheese"], [1945, 90, "crumb"],
  [2198, 80, "cereal"], [2405, 110, "cheese"], [2670, 34, "crumb"], [2790, 84, "cereal"], [3195, 60, "cheese"],
];
const ANTS = [720, 1320, 1780, 2280, 2480, 3260]; // each walks 90 px either side of its spot, never over a gap
const FLIES = [1250, 2050, 2700, 3120];
const APPLE_TRIGGERS = [1660, 2480];
const DRIPS = [940, 1520, 2470, 3060]; // leaky pipes above

export interface Result { crumbs: number; crumbsTotal: number; hearts: number; heartsMax: number; lives: number; pests: number; failed: boolean; }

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
// A take-away paper bag for the conveyor belt: zig-zag top, a fold, and the "M".
const BELT_BAG = [
  "C.C.C.C.C.C",
  "CCCCCCCCCCC",
  "ccccccccccc",
  "CCCCCCCCCCC",
  "CCMCCCCCMCC",
  "CCMMCCCMMCC",
  "CCMCMCMCMCC",
  "CCMCCMCCMCC",
  "CCMCCCCCMCC",
  "CCCCCCCCCCC",
  "ccccccccccc",
];

/**
 * A stand-in for Phaser's drawing tool that paints onto a plain picture instead of the live screen.
 * The scenery that never moves is painted once with this, so a phone does not have to redraw
 * hundreds of rectangles sixty (or 120) times a second.
 */
class Pen {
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
  /** paperBox (in art.ts) only uses fillStyle and fillRect, which this has, so it can paint with a Pen too. */
  get g() { return this as unknown as Phaser.GameObjects.Graphics; }
}

export class Level extends Phaser.Scene {
  constructor() { super("level"); }

  private player!: Img;                       // an unseen box: the physics moves it, and his picture follows it
  private look!: Phaser.GameObjects.Image;    // his picture
  private aim = 0;                            // where the fork points (an angle), and whether that is to the left
  private aimLeft = false;
  private handY = 14;                         // how far below the box's middle the fork is held
  private fork!: Phaser.GameObjects.Image;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private shelves!: Phaser.Physics.Arcade.StaticGroup;
  private peas!: Phaser.Physics.Arcade.Group;
  private pests!: Phaser.Physics.Arcade.Group;
  private drops!: Phaser.Physics.Arcade.Group;
  private crumbs!: Phaser.Physics.Arcade.StaticGroup;
  private spools!: Phaser.Physics.Arcade.Group;

  // Scenery that is moved by hand.
  private wall!: Phaser.GameObjects.TileSprite;
  private belt!: Phaser.GameObjects.TileSprite;
  private lamps!: Phaser.GameObjects.Container;
  private bags!: Phaser.GameObjects.Container;
  private beltBags: Phaser.GameObjects.Image[] = [];
  private chargeBack!: Phaser.GameObjects.Rectangle;
  private chargeFill!: Phaser.GameObjects.Rectangle;

  private facing = 1;
  private hearts = HEARTS;
  private lives = LIVES;
  private safeUntil = 0;
  private nextShot = 0;
  private nextPuff = 0;
  private got = 0;
  private popped = 0;
  private applesDone = new Set<number>();
  private ending = false;
  private ducking = false;
  private hop = 0;
  private charge = -1;          // -1: not charging; otherwise ms of charge built up
  private lastGround = 0;       // when you last stood on something (for the late-jump grace time)
  private duckSince = 0;
  private peek = 0;             // how far ahead of Fries Guy the view is aiming right now
  private camLeft = 0;          // the camera: how far along the counter the view starts
  private riding: Spr | null = null;
  private mountAfter = 0;       // can't jump straight back on a spool you just left
  private spoolRest = 0;        // ms the spool you ride has been sitting still (it can rest on a box corner, which the physics does not call "ground")

  // What Fries Guy has with him this mission (see gear.ts).
  private kit: Kit = { spear: false, magnet: false, foil: false, hook: false, flame: false, apron: 0 };
  private heartsMax = HEARTS;   // hearts in one life: one more with tin-foil armour
  private stand = "chef";       // his pictures, in the apron he is wearing
  private duck = "chefDuck";
  private flames!: Phaser.Physics.Arcade.Group;
  private nextFlame = 0;
  private hookReady = true;     // the rubber-band hook works once per jump
  private toast: HudState["toast"]; // a short message for the on-screen display (for example when you find something)

  create() {
    markScene("level");
    this.facing = 1; this.hearts = HEARTS; this.lives = LIVES; this.safeUntil = 0; this.nextShot = 0; this.nextPuff = 0;
    this.got = 0; this.popped = 0; this.applesDone = new Set(); this.ending = false; this.ducking = false; this.hop = 0;
    this.charge = -1; this.lastGround = 0; this.duckSince = 0; this.peek = 0; this.camLeft = 0; this.riding = null; this.mountAfter = 0; this.spoolRest = 0;
    this.nextFlame = 0; this.hookReady = true; this.toast = undefined;
    clearAll();

    // What you own, read from the save.
    const save = load();
    this.kit = kitOf(save);
    this.heartsMax = HEARTS + (this.kit.foil ? 1 : 0);
    this.hearts = this.heartsMax;
    const pics = wornChef(this, this.kit.apron);
    this.stand = pics.stand; this.duck = pics.duck;

    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.setBounds(0, -200, WORLD, H + 400);
    this.physics.world.checkCollision.down = false; // falling into a gap must be possible
    this.cameras.main.setBackgroundColor("#1a1530");

    this.makePictures();
    this.buildBackdrop();
    this.buildCounter();
    this.buildPickups();

    // His picture. The physics moves an unseen box ("chefBox", 54 x 78, the size his old picture had, so every jump
    // and gap still measures the same). His real picture is finer-grained and a different shape (it includes the tall
    // spatula), so it is a separate image that is put on the box's feet after every physics step (see placeLook).
    this.player = this.physics.add.image(CHECKPOINTS[0], GROUND - 40, "chefBox");
    this.player.setCollideWorldBounds(true);
    this.look = this.add.image(0, 0, this.stand).setOrigin(FRIES.ox, FRIES.oy).setDepth(10);
    this.standBody();
    this.fork = this.add.image(0, 0, this.kit.spear ? "handSpear" : "handFork").setOrigin(0.15, 0.5).setScale(CHAR_SMALL).setDepth(11); // from level 3 he holds the toothpick spear
    this.aim = 0; this.aimLeft = false; this.handY = 14;
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.placeLook, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.placeLook, this));
    this.placeLook();
    // The little power bar over your head while you charge a jump.
    this.chargeBack = this.add.rectangle(0, 0, 44, 9, 0x14121a).setOrigin(0, 0).setDepth(12).setVisible(false);
    this.chargeFill = this.add.rectangle(0, 0, 40, 5, 0x6fcf4a).setOrigin(0, 0).setDepth(12).setVisible(false);

    this.peas = this.physics.add.group({ allowGravity: false });
    this.pests = this.physics.add.group();
    this.drops = this.physics.add.group();
    this.spawnPests();

    // While riding a spool, the spool does the bumping into things, not you.
    this.physics.add.collider(this.player, this.solids, undefined, () => !this.riding);
    this.physics.add.collider(this.player, this.shelves, undefined, () => !this.riding); // shelves only block from above
    this.physics.add.collider(this.pests, this.solids);

    // Thread spools to ride.
    this.spools = this.physics.add.group();
    SPOOLS.forEach(x => {
      const sp = this.spools.create(x, GROUND - 40, "spool") as Spr;
      sp.setData({ home: x }).setDepth(8);
      // A box-shaped body, not a round one: this physics engine lets round bodies sink into the corners of boxes
      // and get wedged there. The picture still rolls; only the invisible shape is square.
      (sp.body as Body).setSize(54, 62).setOffset(9, 7).setMaxVelocityX(SPOOL_TOP).setBounce(0, 0.1);
    });
    this.physics.add.collider(this.spools, this.solids);
    this.physics.add.overlap(this.player, this.spools, (_p, sp) => this.mount(sp as Spr));
    this.physics.add.overlap(this.spools, this.pests, (sp, e) => this.spoolHits(sp as Spr, e as Spr));
    this.physics.add.collider(this.peas, this.solids, p => (p as Img).destroy());
    this.physics.add.overlap(this.peas, this.pests, (p, e) => this.hitPest(p as Img, e as Spr));
    // A pea is stopped by a water drop; a toothpick pops it and flies on.
    this.physics.add.overlap(this.peas, this.drops, (p, d) => { if (!(p as Img).getData("seen")) (p as Img).destroy(); this.popDrop(d as Img); });
    // Matchstick flamethrower: its flames burn pests and boil away water drops.
    this.flames = this.physics.add.group({ allowGravity: false });
    this.physics.add.overlap(this.flames, this.pests, (_f, e) => this.burn(e as Spr));
    this.physics.add.overlap(this.flames, this.drops, (_f, d) => this.popDrop(d as Img));
    this.physics.add.overlap(this.player, this.pests, () => this.hurt());
    this.physics.add.overlap(this.player, this.drops, (_p, d) => { this.popDrop(d as Img); this.hurt(); });
    this.physics.add.collider(this.drops, this.solids, d => this.popDrop(d as Img));
    this.physics.add.overlap(this.player, this.crumbs, (_p, c) => this.collect(c as Phaser.Physics.Arcade.Image));

    DRIPS.forEach((x, i) => this.time.addEvent({ delay: 1500 + i * 170, startAt: i * 400, loop: true, callback: () => this.drip(x) }));

    // From level 4 a fridge magnet waits to be found, until you have found it.
    if (levelOf(save.xp) >= MAGNET_LEVEL && !save.gear.magnet) this.hideMagnet();

    // Hearts and crumbs are shown by the "hud" scene on top; it reads what we write here.
    this.tellHud();
    this.scene.launch("hud");

    this.snapCamera();
    onResize(this, () => this.snapCamera()); // phone turned, or full screen: fit the scenery and re-aim at once
    this.events.once("shutdown", () => { clearAll(); this.scene.stop("hud"); });
  }

  // ---------- Pictures painted once ----------

  /** Paints into a new picture (texture) of the given size, unless it was already made during an earlier mission. */
  private paint(key: string, w: number, h: number, draw: (pen: Pen) => void, startX = 0) {
    if (this.textures.exists(key)) return;
    const tex = this.textures.createCanvas(key, w, h);
    if (!tex) return;
    draw(new Pen(tex.getContext(), startX));
    tex.refresh();
  }

  private makePictures() {
    // A hanging lamp: the red shade is pixel art; its cord and soft cone of light are one see-through picture.
    pixelTexture(this, "lv_shade", LAMP_SHADE, { R: "#d2322a", L: "#e8564a", r: "#9e2119", Y: "#ffe066" });
    this.paint("lv_cone", 144, GROUND, pen => {
      pen.fillStyle(0xffe9a8, 0.07).fillShape(63, 60, 81, 60, 142, GROUND, 2, GROUND);
      pen.fillStyle(0xffe9a8, 0.05).fillShape(66, 60, 78, 60, 112, GROUND, 32, GROUND); // brighter in the middle
      pen.fillStyle(0x14121a, 1).fillRect(71, 0, 2, 40);                                  // cord
    });

    // The conveyor belt: one short strip that repeats. Dark and dull, so it reads as "behind", not as a platform.
    this.paint("lv_belt", 32, 64, pen => {
      pen.fillStyle(0x2d2648).fillRect(0, 0, 32, 64);
      pen.fillStyle(0x433d5e).fillRect(0, 0, 32, 10);          // top edge of the belt
      pen.fillStyle(0x241e3c).fillRect(0, 10, 32, 2);
      pen.fillStyle(0x7b7c91);                                  // a roller, drawn as a blocky circle
      pen.fillRect(6, 1, 4, 1).fillRect(5, 2, 6, 1).fillRect(4, 3, 8, 4).fillRect(5, 7, 6, 1).fillRect(6, 8, 4, 1);
      pen.fillStyle(0x433d5e).fillRect(7, 4, 2, 2);            // its hub
      pen.fillStyle(0xc29f47).fillRect(20, 16, 6, 3);          // yellow tick mark
    });
    pixelTexture(this, "lv_bag", BELT_BAG, { C: "#c98a4a", c: "#a86a32", M: "#d9531e" });

    // The counter with everything that stands still on it, cut into pictures no wider than a phone's graphics chip likes.
    this.staticPieces().forEach(([start, width], i) => this.paint("lv_static" + i, width, H, pen => this.paintStatic(pen), start));
  }

  /** Where each painted picture of the counter starts, and how wide it is. Neighbours overlap by 2 px so no seam can show. */
  private staticPieces(): [number, number][] {
    const end = WORLD + RUNOFF_R, out: [number, number][] = [];
    for (let start = -RUNOFF_L; start < end; start = start < 0 ? 0 : start + CHUNK) {
      const next = start < 0 ? 0 : start + CHUNK;
      out.push([start, Math.min(next + 2, end) - start]);
    }
    return out;
  }

  /** Everything that never moves, in back-to-front order. Positions are along the whole counter (0 to 3600). */
  private paintStatic(pen: Pen) {
    const g = pen.g, gx = GOAL_X;

    // The pick-up window on the back wall by the finish, with its sign. It sits fully inside the kitchen.
    paperBox(g, gx + 44, GROUND - 170, 130, 110, 0x14121a, false);
    pen.fillStyle(0xf3dfa0).fillRect(gx + 50, GROUND - 164, 118, 98);               // lit up inside
    pen.fillStyle(0xffffff, 0.35).fillRect(gx + 50, GROUND - 164, 118, 6);
    pen.fillStyle(0x000000, 0.12).fillRect(gx + 50, GROUND - 90, 118, 24);          // the far counter, in shade
    paperBox(g, gx + 124, GROUND - 100, 26, 34, 0xc98a4a, false);                   // a paper bag waiting on the ledge
    pen.fillStyle(0xa86a32).fillRect(gx + 124, GROUND - 94, 26, 3);
    pen.fillStyle(0xd9531e).fillRect(gx + 130, GROUND - 86, 3, 12).fillRect(gx + 141, GROUND - 86, 3, 12).fillRect(gx + 133, GROUND - 84, 8, 3);
    pen.fillStyle(0x14121a).fillRect(gx + 107, GROUND - 170, 4, 104);               // window bar
    paperBox(g, gx + 40, GROUND - 66, 138, 6, 0x9aa0a8, false);                     // ledge
    paperBox(g, gx + 54, GROUND - 204, 110, 26, 0xd2322a, false);                   // sign board (the words are added as text)

    // The gaps between counters: a sink full of water, then two dark drops to the floor.
    COUNTERS.forEach(([a], i) => {
      if (i === 0) return;
      const from = COUNTERS[i - 1][1];
      pen.fillStyle(i === 1 ? 0x6e7f8c : 0x120e1e).fillRect(from, GROUND, a - from, H - GROUND);
      if (i === 1) pen.fillStyle(0x4aa8ff, 0.8).fillRect(from, GROUND + 34, a - from, H - GROUND - 34);
    });

    // The counters: stainless steel top, dark purple-grey front with riveted panels.
    // The first and last carry on past the ends of the playable counter (you can see there, but not go there).
    COUNTERS.forEach(([a0, b0], i) => {
      const a = i === 0 ? -RUNOFF_L - 20 : a0, b = i === COUNTERS.length - 1 ? WORLD + RUNOFF_R + 20 : b0;
      paperBox(g, a, GROUND, b - a, 14, 0xb9c0c8, false);
      pen.fillStyle(0xffffff, 0.35).fillRect(a, GROUND + 2, b - a, 2);
      paperBox(g, a, GROUND + 14, b - a, H - GROUND - 14, 0x3a3550, false);
      for (let x = (i === 0 ? 12 - 3 * 150 : a + 12); x < b - 100; x += 150) {
        pen.fillStyle(0x2e2a42).fillRect(x, GROUND + 22, 126, 38);
        pen.fillStyle(0x6c7680);
        [[x + 4, GROUND + 26], [x + 118, GROUND + 26], [x + 4, GROUND + 52], [x + 118, GROUND + 52]].forEach(([rx, ry]) => pen.fillRect(rx, ry, 4, 4));
      }
    });

    // The things to jump on, each with a few details so it reads as what it is. Details stay inside the box's outline.
    BOXES.forEach(b => {
      const x = b.x, y = b.y ?? GROUND - b.h;
      paperBox(g, x, y, b.w, b.h, b.color);
      switch (b.kind) {
        case "fries":   // red carton with a yellow badge and a white stripe
          pen.fillStyle(0xf3efe4).fillRect(x, y + 10, b.w, 5);
          pen.fillStyle(0xffd23f).fillRect(x + 16, y + 30, 24, 24);
          pen.fillStyle(0xd2322a).fillRect(x + 21, y + 36, 4, 12).fillRect(x + 31, y + 36, 4, 12).fillRect(x + 25, y + 38, 6, 4);
          break;
        case "cup":     // paper cup: lid and a red band
          pen.fillStyle(0xd8d2c4).fillRect(x, y, b.w, 6);
          pen.fillStyle(0xd2322a).fillRect(x, y + 16, b.w, 10);
          break;
        case "napkins": // steel box with a napkin poking out of the slot
          pen.fillStyle(0x4a4f5a).fillRect(x + 18, y + 10, 60, 6);
          pen.fillStyle(0xf3efe4).fillRect(x + 24, y + 6, 48, 6);
          break;
        case "burger":  // two stacked boxes with a red stripe
          pen.fillStyle(0xd2322a).fillRect(x, y + 9, b.w, 5);
          pen.fillStyle(0xc9a01c).fillRect(x, y + 20, b.w, 2);
          break;
        case "ketchup": // bottle: dark cap, white label
          pen.fillStyle(0x7a1f2a).fillRect(x, y, b.w, 9);
          pen.fillStyle(0xf3efe4).fillRect(x + 8, y + 24, 32, 24);
          pen.fillStyle(0xc0392b).fillRect(x + 14, y + 32, 20, 8);
          break;
        case "fryer":   // two dark baskets and a red light
          pen.fillStyle(0x2a2730).fillRect(x + 8, y + 10, 36, 26).fillRect(x + 52, y + 10, 36, 26);
          pen.fillStyle(0xffd23f).fillRect(x + 12, y + 14, 28, 4).fillRect(x + 56, y + 14, 28, 4);
          pen.fillStyle(0xd2322a).fillRect(x + 44, y + 44, 8, 6);
          break;
        case "mustard": // bottle: darker cap, white label
          pen.fillStyle(0xc9a01c).fillRect(x, y, b.w, 9);
          pen.fillStyle(0xf3efe4).fillRect(x + 10, y + 22, 40, 22);
          pen.fillStyle(0xe0a91c).fillRect(x + 18, y + 29, 24, 8);
          break;
        case "hash":    // cardboard box with a lighter band
          pen.fillStyle(0xb9783a).fillRect(x, y + 12, b.w, 8);
          break;
      }
    });

    // Signpost by the stove.
    paperBox(g, gx + 50, GROUND - 52, 10, 52, 0x9aa0a8, false);
    paperBox(g, gx + 60, GROUND - 52, 60, 26, 0xffd23f, false);

    // The finish: a bottle cap pan held up on two toothpicks, over a birthday candle.
    paperBox(g, gx - 24, GROUND - 74, 16, 74, 0xf6a6c8);                           // candle
    pen.fillStyle(0xffffff, 0.8);
    for (let y = GROUND - 66; y < GROUND - 4; y += 16) pen.fillRect(gx - 24, y, 16, 5);
    paperBox(g, gx - 58, GROUND - 104, 6, 104, 0xe8d3a0, false);                   // toothpick legs, thick enough to read as a stand
    paperBox(g, gx + 20, GROUND - 104, 6, 104, 0xe8d3a0, false);
    pen.fillStyle(0xb99a5a).fillRect(gx - 58, GROUND - 60, 6, 3).fillRect(gx + 20, GROUND - 60, 6, 3); // a ring mark on each
    paperBox(g, gx - 62, GROUND - 6, 14, 6, 0xe8d3a0, false);                      // little feet, so it clearly stands on the counter
    paperBox(g, gx + 16, GROUND - 6, 14, 6, 0xe8d3a0, false);
    paperBox(g, gx - 68, GROUND - 122, 104, 18, 0xc7c9cf);                         // the bottle cap, resting on the legs
    pen.fillStyle(0x9aa0a8);
    for (let x = gx - 64; x < gx + 32; x += 8) pen.fillRect(x, GROUND - 110, 4, 6); // its crimped edge

    // Both ends of the playable counter: a tall steel fridge, from the floor to past the top of the screen.
    // Big, plain and obviously solid, so nobody wonders whether they can get past it.
    [-FRIDGE_W, WORLD].forEach(x => {
      const w = FRIDGE_W;
      paperBox(g, x, -20, w, H + 40, 0x9aa3ad, false);
      pen.fillStyle(0xffffff, 0.22).fillRect(x, -20, 6, H + 40);                      // light catching one edge
      pen.fillStyle(0x000000, 0.18).fillRect(x + w - 8, -20, 8, H + 40);              // shade on the other
      paperBox(g, x + 16, 24, w - 32, 150, 0x8690a0, false);                          // upper panel with air vents
      pen.fillStyle(0x4a4f5a);
      for (let y = 38; y < 164; y += 14) pen.fillRect(x + 26, y, w - 52, 5);
      pen.fillStyle(0x14121a).fillRect(x + 22, 190, w - 44, 30);                      // a warning plate: yellow and black blocks
      pen.fillStyle(0xffd23f);
      for (let k = 0; k < 3; k++) pen.fillRect(x + 24 + k * 26, 192, 13, 26);
      paperBox(g, x + 16, 236, w - 32, 104, 0x8690a0, false);                         // lower door
      pen.fillStyle(0x4a4f5a).fillRect(x + w / 2 - 3, 250, 6, 60);                    // its handle
      pen.fillStyle(0x4a4f5a).fillRect(x, H - 10, w, 12);                             // kick plate at the floor
      pen.fillStyle(0x6c7680);                                                         // rivets down both edges
      for (let y = 10; y < H - 14; y += 40) pen.fillRect(x + 6, y, 4, 4).fillRect(x + w - 10, y, 4, 4);
    });

    // Leaky pipes along the top: this is where the water drops come from.
    DRIPS.forEach(x => {
      paperBox(g, x - 7, -10, 14, 70, 0x8c96a0);
      paperBox(g, x - 12, 56, 24, 12, 0x6c7680);
      pen.fillStyle(0x4aa8ff).fillRect(x - 2, 68, 4, 3);
    });
  }

  // ---------- Building the kitchen ----------

  private buildBackdrop() {
    const w = viewW(this);
    // The purple brick wall. It is glued to the view and only its pattern slides, slower than the counter.
    this.wall = this.add.tileSprite(0, 0, w, GROUND, "bricks").setOrigin(0, 0).setDepth(-4);
    // Hanging red lamps, each with a soft cone of light.
    this.lamps = this.add.container(0, 0).setDepth(-3);
    for (let i = -1; i <= 7; i++) { // enough lamps for the whole trip, including the run-off at both ends
      const x = 120 + i * LAMP_GAP;
      this.lamps.add(this.add.image(x, 0, "lv_cone").setOrigin(0.5, 0));
      this.lamps.add(this.add.image(x, 30, "lv_shade").setOrigin(0.5, 0));
    }
    // A conveyor belt behind the counter, carrying paper bags. Slightly greyed, so it stays in the background.
    this.belt = this.add.tileSprite(0, BELT_Y, w, GROUND - BELT_Y, "lv_belt").setOrigin(0, 0).setDepth(-2);
    this.bags = this.add.container(0, 0).setDepth(-2);
    this.beltBags = [];
    for (let x = BAG_FROM + 60; x < BAG_FROM + BAG_LOOP; x += BAG_GAP) {
      const b = this.add.image(x, BELT_Y + 7, "lv_bag").setOrigin(0.5, 1).setScale(0.8).setTint(0xcfc8e2);
      this.bags.add(b);
      this.beltBags.push(b);
    }
  }

  private buildCounter() {
    // The painted pictures...
    this.staticPieces().forEach(([start], i) => this.add.image(start, 0, "lv_static" + i).setOrigin(0, 0).setDepth(1));
    arcade(this, GOAL_X + 109, GROUND - 197, "PICK UP", 12, "#ffd23f", "center").setDepth(1.5);
    arcade(this, GOAL_X + 90, GROUND - 45, "COOK", 12, "#d2322a", "center").setDepth(2);
    this.add.sprite(GOAL_X - 16, GROUND - 92, "flameA").play("flame").setDepth(3);

    // ...and the invisible solid shapes that match them.
    this.solids = this.physics.add.staticGroup();
    this.shelves = this.physics.add.staticGroup();
    COUNTERS.forEach(([a, b]) => this.addSolid(a, GROUND, b - a, H - GROUND));
    // The fridge sides at both ends are solid from far above the screen down to the counter: nothing gets past, not even on a spool.
    this.addSolid(-FRIDGE_W, -600, FRIDGE_W, GROUND + 600);
    this.addSolid(WORLD, -600, FRIDGE_W, GROUND + 600);
    BOXES.forEach(b => {
      const y = b.y ?? GROUND - b.h;
      if (b.shelf) {
        const s = this.add.zone(b.x + b.w / 2, y + b.h / 2, b.w, b.h);
        this.shelves.add(s);
        const body = s.body as Phaser.Physics.Arcade.StaticBody;
        body.checkCollision.down = false; body.checkCollision.left = false; body.checkCollision.right = false;
      } else this.addSolid(b.x, y, b.w, b.h);
    });
  }

  private addSolid(x: number, y: number, w: number, h: number) {
    const z = this.add.zone(x + w / 2, y + h / 2, w, h);
    this.solids.add(z);
  }

  private buildPickups() {
    this.crumbs = this.physics.add.staticGroup();
    CRUMBS.forEach(([x, up, kind]) => {
      const c = this.crumbs.create(x, GROUND - up, kind) as Phaser.Physics.Arcade.Image;
      c.setDepth(5);
      this.tweens.add({ targets: c, y: c.y - 4, duration: 700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    });
  }

  private spawnPests() {
    ANTS.forEach(x => {
      const a = this.pests.create(x, GROUND - 16, "antA") as Spr;
      a.play("antWalk");
      a.setData({ kind: "ant", hp: 2, home: x, dir: -1 }).setDepth(6);
      (a.body as Body).setSize(33, 18).setOffset(6, 6);
    });
    FLIES.forEach(x => {
      const f = this.pests.create(x, 170, "flyA") as Spr;
      f.play("flyBuzz");
      f.setData({ kind: "fly", hp: 1, home: x, awake: false, t: Math.random() * 6 }).setDepth(7);
      (f.body as Body).setAllowGravity(false).setSize(27, 21).setOffset(6, 6);
    });
  }

  /** Writes the numbers the "hud" scene shows (hearts, crumbs, and the end message once there is one). */
  private tellHud(banner?: HudState["banner"]) {
    const s: HudState = {
      hearts: Math.max(0, this.hearts), heartsMax: this.heartsMax, foil: this.kit.foil, lives: Math.max(0, this.lives),
      crumbs: this.got, crumbsTotal: CRUMBS.length, banner, toast: this.toast,
    };
    this.registry.set(HUD_KEY, s);
  }

  // ---------- Each frame ----------

  update(time: number, delta: number) {
    const dt = Math.min(delta, 100) / 1000; // a long hiccup must not fling things about
    // The belt keeps carrying its bags along, round and round.
    this.beltBags.forEach(b => { b.x += BELT_SPEED * dt; if (b.x > BAG_FROM + BAG_LOOP) b.x -= BAG_LOOP; });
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
      if (duck !== this.ducking) { this.ducking = duck; this.duckSince = time; if (duck) this.duckBody(); else this.standBody(); }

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

      this.jumpControl(time, dt, onGround, body);

      // Fries Guy bobs from side to side as he runs, and leans back when he skids.
      if (Math.abs(vx) > 20 && onGround) { this.hop += delta * 0.022; p.setAngle(skidding ? -dir * 10 : Math.sin(this.hop) * 6); }
      else { this.hop = 0; p.setAngle(0); }
    }
    this.updateCamera(time, dt);

    // Aim in 8 directions, like the classic run-and-gun games.
    const moving = Math.abs(body.velocity.x) > 20;
    let ax = L ? -1 : R ? 1 : 0, ay = U ? -1 : D && !onGround ? 1 : D && moving && !this.riding ? 1 : 0;
    if (!ax && !ay) ax = this.facing;
    if (U && !L && !R) ax = 0;
    const ang = Math.atan2(ay, ax);
    const shoulderY = this.ducking ? p.y + 20 : p.y + 14; // the fork is held low enough that a straight shot hits an ant
    this.aim = ang; this.aimLeft = ax < 0; this.handY = shoulderY - p.y; // placeLook puts the fork there once the physics has moved him

    if (isDown("shoot") && time >= this.nextShot) { this.nextShot = time + SHOT_GAP; this.shoot(ang, shoulderY); }
    if (this.kit.flame && isDown("shoot") && time >= this.nextFlame) { this.nextFlame = time + FLAME_GAP; this.flame(ang, shoulderY); }
    wasTapped("shoot");
    if (this.kit.magnet) this.pullCrumbs(dt);

    this.movePests(delta);
    this.triggerApples();

    // Fell into a gap.
    if (p.y > H + 30) this.fall();
    // Reached the bottle-cap pan.
    if (p.x >= GOAL_X - 50 && (onGround || this.riding)) this.finish(false);
    this.respawnSpools();

    // Blink while safe after a hit.
    p.setAlpha(time < this.safeUntil ? (Math.floor(time / 90) % 2 ? 0.35 : 1) : 1);
  }

  /**
   * Puts Fries Guy's picture (and what he holds) on the unseen box. Runs after every physics step, so the picture
   * never trails behind. The picture stands on its feet, turns to face the way he faces, and copies the box's
   * squash (charging a jump), lean (running, skidding) and blink (just been hit).
   */
  private placeLook() {
    const p = this.player;
    this.look.setPosition(p.x, p.y + FEET).setScale(this.facing * CHAR_SMALL * p.scaleX, CHAR_SMALL * p.scaleY).setAngle(p.angle).setAlpha(p.alpha);
    this.fork.setPosition(p.x + this.facing * GRIP_X, p.y + this.handY - GRIP_UP).setRotation(this.aim).setFlipY(this.aimLeft).setAlpha(p.alpha);
  }

  // ---------- Jumping (hold to charge, let go to jump) ----------

  /** Builds up the jump while Jump is held. The phone gives one short buzz when it is full: your thumbs cover the screen, so you feel it instead. */
  private chargeUp(dt: number) {
    const before = this.charge;
    this.charge = Math.min(CHARGE_TIME, this.charge + dt * 1000);
    if (before < CHARGE_TIME && this.charge >= CHARGE_TIME) vibrate(10);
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
    if (onGround) this.hookReady = true;
    // Rubber-band hook: a fresh press of Jump in mid-air flings you up again, once per jump.
    if (this.kit.hook && pressed && !onGround && this.hookReady && this.charge < 0) this.fling(body);
    if (held && onGround && this.charge < 0) this.charge = 0;           // start charging (also if you land while holding)
    if (held && this.charge >= 0) this.chargeUp(dt);
    if (!held && this.charge >= 0) {                                      // let go: jump
      if (canJump && body.velocity.y >= -1) {
        body.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        this.lastGround = 0;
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
  // The view aims a little ahead of Fries Guy, further ahead when you duck and hold, and further still on a fast spool.
  // It moves by the clock (not by the frame), so it feels the same on 60 Hz and 120 Hz screens.

  /** How far ahead of Fries Guy the view wants to aim right now. */
  private wantedLook(time: number, w: number): number {
    let want = Math.max(LOOK_AHEAD, LOOK_SHARE * w);
    if (this.ducking && isDown("down") && time - this.duckSince > PEEK_AFTER) want = Math.max(PEEK_DIST, PEEK_SHARE * w);
    if (this.riding) {
      const speed = Math.min(1, Math.abs((this.riding.body as Body).velocity.x) / SPOOL_TOP);
      want = Math.max(want, speed * Math.max(SPOOL_TOP * 0.5, RIDE_SHARE * w));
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

  /** Jumps the view straight to where it should be (start of the mission, after a fall, when the screen changes shape). */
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
    this.bags.x = px(left * (1 - NEAR));
  }

  // ---------- Riding a thread spool ----------

  private mount(sp: Spr) {
    if (this.riding || this.ending || this.time.now < this.mountAfter) return;
    if (this.ducking) return;
    // You get on by landing on it (jump onto it). Walking past leaves it alone, so nobody ends up riding by accident.
    const pb = this.player.body as Body;
    if (pb.velocity.y < 60 || pb.bottom > sp.y) return;
    this.riding = sp;
    this.charge = -1;
    this.spoolRest = 0;
    wasTapped("down"); // forget an old press of Down, or you would hop straight off again
    this.player.setScale(1).setAngle(0);
    const b = this.player.body as Body;
    b.setVelocity(0, 0).setAllowGravity(false);
    b.moves = false; // the spool carries you now
  }

  private dismount(jump: boolean) {
    const sp = this.riding;
    if (!sp) return;
    this.riding = null;
    this.mountAfter = this.time.now + 600;
    const b = this.player.body as Body;
    b.moves = true; b.setAllowGravity(true);
    b.setVelocity((sp.body as Body).velocity.x * 0.6, jump ? -360 : -150);
    this.player.setAngle(0);
  }

  private ride(time: number, dt: number, dir: number) {
    const sp = this.riding!, sb = sp.body as Body;
    // Resting counts as "on the ground" too: a spool can sit wedged on the corner of a box, where the physics
    // reports nothing underneath it, and you must still be able to flip it free.
    this.spoolRest = Math.abs(sb.velocity.y) < 30 ? this.spoolRest + dt * 1000 : 0;
    const onGround = sb.blocked.down || sb.touching.down || this.spoolRest > 140;
    let vx = sb.velocity.x;
    if (dir) {
      // Slow to turn round: pushing against the roll only brakes it at first.
      vx += dir * (vx && Math.sign(vx) !== dir ? SPOOL_SKID : SPOOL_ACCEL) * dt;
      this.facing = dir;
    } else {
      const f = SPOOL_DRAG * dt;
      vx = Math.abs(vx) <= f ? 0 : vx - Math.sign(vx) * f;
    }
    sb.setVelocityX(vx);
    sp.setAngle(sp.angle + (vx * dt) / 29 * (180 / Math.PI)); // roll the right amount for the distance moved
    if (onGround && Math.abs(vx) > 140 && time >= this.nextPuff) { this.nextPuff = time + PUFF_ROLL_MS; this.puff(sp.x - Math.sign(vx) * 24, sp.y + 32); }

    // Jump flips the spool: you and the spool hop together and it does a full spin. Hold Jump longer for a bigger flip.
    const held = isDown("jump");
    wasTapped("jump");
    if (held && onGround && this.charge < 0) this.charge = 0;
    if (held && this.charge >= 0) this.chargeUp(dt);
    if (!held && this.charge >= 0) {
      if (onGround) {
        this.spoolRest = 0;
        sb.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        // From a standstill (say, pressed against a box) the flip still carries you forward, so you can get over it.
        if (Math.abs(vx) < 150) { vx = this.facing * 150; sb.setVelocityX(vx); }
        this.tweens.add({ targets: sp, angle: sp.angle + 360 * (vx < 0 ? -1 : 1), duration: 520 });
      }
      this.charge = -1;
    }
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.showCharge(sp.x, sp.y - 120, k);

    // You stand on top of the spool and lean with its speed.
    this.player.setPosition(sp.x, sp.y - 29 - 31 + 3 * k); // feet (33 px below his middle) on top of the spool
    this.player.setAngle(Phaser.Math.Clamp(vx / SPOOL_TOP, -1, 1) * 8);

    if (wasTapped("down")) this.dismount(true); // Down: hop off
    if (sp.y > H + 30) { this.riding = null; const b = this.player.body as Body; b.moves = true; b.setAllowGravity(true); }
  }

  private spoolHits(sp: Spr, e: Spr) {
    if (!e.active || sp !== this.riding) return;
    const fast = Math.abs((sp.body as Body).velocity.x) > 90 || (sp.body as Body).velocity.y > 50;
    if (e.getData("kind") === "ant" && fast) {             // a fast spool flattens ants
      this.popped++;
      this.puff(e.x, e.y); e.destroy();
    } else if (e.getData("kind") !== "fly") {              // apples (and slow bumps) knock you off
      this.dismount(false);
      this.hurt();
    }
  }

  private respawnSpools() {
    this.spools.getChildren().forEach(o => {
      const sp = o as Spr;
      if (sp.y < H + 60 || sp === this.riding) return;
      const home = sp.getData("home") as number;
      sp.setPosition(home, GROUND - 60).setAngle(0);
      (sp.body as Body).setVelocity(0, 0);
    });
  }

  private puff(x: number, y: number) {
    const d = this.add.image(x, y, "dust").setDepth(9).setAlpha(0.9);
    this.tweens.add({ targets: d, y: y - 8, x: x + Phaser.Math.Between(-6, 6), alpha: 0, scale: 1.8, duration: 320, onComplete: () => d.destroy() });
  }

  private standBody() { this.look.setTexture(this.stand); (this.player.body as Body).setSize(30, 60).setOffset(12, 12); } // the box is 54 x 78, his feet at 72
  private duckBody() { this.look.setTexture(this.duck); (this.player.body as Body).setSize(34, 48).setOffset(10, 24); }

  private shoot(ang: number, y: number) {
    if (this.peas.countActive() >= 6) return;
    const x = this.player.x + this.facing * HAND_X + Math.cos(ang) * 34, yy = y + Math.sin(ang) * 34; // from the fork tip
    const spear = this.kit.spear;
    const pea = this.peas.create(x, yy, spear ? "pick" : "pea") as Img;
    pea.setDepth(9);
    if (spear) {
      pea.setRotation(ang).setData("seen", new Set<Spr>());           // a toothpick remembers which pests it has already gone through
      (pea.body as Body).setAllowGravity(false).setCircle(4, 7, -1);
    } else (pea.body as Body).setAllowGravity(false).setCircle(4, 1, 1);
    pea.setVelocity(Math.cos(ang) * SHOT_SPEED, Math.sin(ang) * SHOT_SPEED);
    this.time.delayedCall(SHOT_LIFE, () => pea.destroy());
    this.tweens.add({ targets: this.fork, scaleX: CHAR_SMALL * 0.8, duration: 50, yoyo: true });
  }

  private movePests(delta: number) {
    const px = this.player.x, py = this.player.y;
    const viewRight = this.camLeft + viewW(this);
    this.pests.getChildren().forEach(o => {
      const e = o as Spr, b = e.body as Body;
      const kind = e.getData("kind");
      if (kind === "ant") {
        const home = e.getData("home") as number;
        let dir = e.getData("dir") as number;
        if (e.x < home - 90) dir = 1; else if (e.x > home + 90) dir = -1;
        if (b.blocked.left) dir = 1; else if (b.blocked.right) dir = -1;
        e.setData("dir", dir);
        b.setVelocityX(dir * 45);
        e.setFlipX(dir < 0);
      } else if (kind === "fly") {
        // A fly wakes up as it is about to come into view, whatever the width of the screen.
        if (!e.getData("awake") && e.x < viewRight + 30 && e.x > this.camLeft - 30) e.setData("awake", true);
        if (!e.getData("awake")) return;
        const t = (e.getData("t") as number) + delta / 1000;
        e.setData("t", t);
        const tx = px - e.x, ty = (py - 30) - e.y;
        const d = Math.hypot(tx, ty) || 1;
        b.setVelocity((tx / d) * 70, (ty / d) * 50 + Math.sin(t * 5) * 70);
        e.setFlipX(tx < 0);
      } else if (kind === "apple") {
        const landed = b.blocked.down || b.touching.down;
        if (e.getData("dropping")) {                       // still falling in from above: straight down, so you can see where it will land
          if (!landed) { b.setVelocityX(0); return; }
          e.setData("dropping", false);
        }
        b.setVelocityX(-APPLE_SPEED);
        if (landed && b.blocked.left) b.setVelocityY(-APPLE_HOP); // a box in the way: hop over it instead of sitting stuck behind it
        e.setAngle(e.angle - delta * 0.35);
        if (e.y > H + 40) e.destroy();
      }
    });
  }

  private triggerApples() {
    APPLE_TRIGGERS.forEach(x => {
      if (this.applesDone.has(x) || this.player.x < x) return;
      this.applesDone.add(x);
      // An apple comes rolling at you from just beyond the right edge of the view, whatever the width of the screen.
      // It has to start on your stretch of counter (or it would only roll into a gap). If that spot is in view,
      // it drops in from above instead, so you always see it coming.
      const viewRight = this.camLeft + viewW(this);
      const piece = COUNTERS.find(([a, b]) => this.player.x >= a && this.player.x <= b) ?? COUNTERS[COUNTERS.length - 1];
      const ax = Math.min(Math.max(viewRight + 40, this.player.x + 240), piece[1] - 40);
      const inView = ax < viewRight;
      const a = this.pests.create(ax, inView ? -30 : GROUND - 60, "apple") as Spr;
      a.setData({ kind: "apple", hp: 3, dropping: inView }).setDepth(6);
      (a.body as Body).setSize(30, 32).setOffset(9, 10); // box-shaped for the same reason as the spools
    });
  }

  private drip(x: number) {
    if (this.ending || x < this.camLeft - 40 || x > this.camLeft + viewW(this) + 40) return; // only drip where you can see it
    const d = this.drops.create(x, 74, "drop") as Img;
    d.setDepth(8);
    (d.body as Body).setSize(12, 18).setOffset(7, 7).setMaxVelocityY(360);
    d.setScale(0.4);
    this.tweens.add({ targets: d, scale: 1, duration: 260 });
  }

  private popDrop(d: Img) {
    if (!d.active) return;
    const s = this.add.image(d.x, d.y + 4, "splash").setDepth(8);
    this.tweens.add({ targets: s, alpha: 0, y: s.y - 6, duration: 300, onComplete: () => s.destroy() });
    d.destroy();
  }

  private hitPest(p: Img, e: Spr) {
    if (!p.active || !e.active) return;
    const seen = p.getData("seen") as Set<Spr> | undefined;
    if (seen) {                                   // a toothpick: goes on through, but hits each pest only once
      if (seen.has(e)) return;
      seen.add(e);
      if (seen.size >= SPEAR_PIERCE) p.destroy();
    } else p.destroy();                           // a pea: stops at the first pest
    this.damage(e, seen ? SPEAR_DAMAGE : 1);
  }

  /** Takes points off a pest; at zero it pops. */
  private damage(e: Spr, points: number) {
    const hp = (e.getData("hp") as number) - points;
    e.setData("hp", hp);
    this.tweens.add({ targets: e, alpha: 0.3, duration: 60, yoyo: true });
    if (hp > 0) return;
    this.popped++;
    const pop = this.add.image(e.x, e.y, "splash").setDepth(8).setScale(1.5);
    this.tweens.add({ targets: pop, alpha: 0, scale: 2.5, duration: 260, onComplete: () => pop.destroy() });
    e.destroy();
  }

  // ---------- Gear ----------

  /** Matchstick flamethrower: one puff of flame from the tip of the fork, in the direction you aim. */
  private flame(ang: number, y: number) {
    const x = this.player.x + this.facing * 6 + Math.cos(ang) * 42, yy = y + Math.sin(ang) * 42;
    const f = this.flames.create(x, yy, "flameA") as Spr;
    f.play("flame");
    f.setDepth(9).setRotation(ang + Math.PI / 2).setScale(1.2);       // the picture's tip points up, so turn it to point where you aim
    (f.body as Body).setAllowGravity(false).setCircle(8, -1, 0);
    const pv = (this.riding ? this.riding.body : this.player.body) as Body; // the flame keeps up with you when you run
    f.setVelocity(Math.cos(ang) * FLAME_SPEED + pv.velocity.x, Math.sin(ang) * FLAME_SPEED);
    this.tweens.add({ targets: f, scale: 2.5, alpha: 0.2, duration: FLAME_LIFE, onComplete: () => f.destroy() }); // it swells and thins out as it goes
  }

  /** A flame touching a pest: it burns a little at a time, not all at once. */
  private burn(e: Spr) {
    if (!e.active) return;
    const now = this.time.now;
    if (now < ((e.getData("burnAt") as number | undefined) ?? 0)) return;
    e.setData("burnAt", now + FLAME_BURN_MS);
    this.damage(e, 1);
  }

  /** Rubber-band hook: flings you upward, and shows the band snapping. */
  private fling(body: Body) {
    this.hookReady = false;
    body.setVelocityY(-HOOK_LIFT);
    vibrate(8);
    const p = this.player, ax = p.x + this.facing * 34, ay = p.y - 124; // the band catches on a point up ahead
    const band = this.add.rectangle(p.x, p.y, Math.hypot(ax - p.x, ay - p.y), 3, 0xd9b377).setOrigin(0, 0.5).setRotation(Math.atan2(ay - p.y, ax - p.x)).setDepth(9);
    this.tweens.add({ targets: band, alpha: 0, scaleX: 0.15, duration: 200, onComplete: () => band.destroy() });
    this.puff(p.x - 8, p.y + 32); this.puff(p.x + 8, p.y + 32);
  }

  /** Fridge magnet (once you have it): crumbs close by fly into your hands. */
  private pullCrumbs(dt: number) {
    const p = this.player, list = this.crumbs.getChildren();
    for (let i = list.length - 1; i >= 0; i--) {  // backwards, because collecting one takes it out of the list
      const c = list[i] as Phaser.Physics.Arcade.Image;
      if (!c.active) continue;
      const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
      if (!c.getData("pulled")) {
        if (d > MAGNET_REACH) continue;
        c.setData("pulled", true);
        this.tweens.killTweensOf(c);              // it stops bobbing: it is on its way to you now
      }
      if (d < 18) { this.collect(c); continue; }
      const step = Math.min(d, MAGNET_PULL * dt);
      c.setPosition(c.x + (dx / d) * step, c.y + (dy / d) * step);
    }
  }

  /** Puts the fridge magnet where it hides: stuck on the fridge behind the start. It glints now and then, for those who look. */
  private hideMagnet() {
    const m = this.physics.add.staticImage(MAGNET_AT.x, MAGNET_AT.y, "magnet").setDepth(1.6).setAngle(-18);
    (m.body as Phaser.Physics.Arcade.StaticBody).setSize(60, 40);     // a little generous: you only have to brush it
    const glint = this.add.image(MAGNET_AT.x + 9, MAGNET_AT.y - 11, "glint").setDepth(1.7).setAlpha(0);
    this.tweens.add({ targets: glint, alpha: { from: 0, to: 1 }, scale: { from: 0.4, to: 1.4 }, angle: 90, duration: 380, yoyo: true, repeat: -1, repeatDelay: 2200, delay: 900 });
    this.physics.add.overlap(this.player, m, () => {
      if (!m.active) return;
      m.destroy(); glint.destroy();
      const save = load();                        // saved at once: it stays yours even if this mission goes badly
      save.gear.magnet = true;
      store(save);
      this.kit.magnet = true;
      vibrate([15, 30, 15]);
      this.toast = { id: Date.now(), title: "FRIDGE MAGNET!", text: "Crumbs near you now fly into your hands." };
      this.tellHud();
    });
  }

  private collect(c: Phaser.Physics.Arcade.Image) {
    if (!c.active) return;
    this.got++;
    this.tellHud();
    const t = arcade(this, c.x, c.y - 22, "+1", 12, "#ffd23f", "center").setDepth(20);
    this.tweens.add({ targets: t, y: t.y - 16, alpha: 0, duration: 500, onComplete: () => t.destroy() });
    c.destroy();
  }

  private hurt() {
    const now = this.time.now;
    if (this.ending || now < this.safeUntil) return;
    if (this.riding) this.dismount(false);
    this.hearts--;
    this.safeUntil = now + SAFE_TIME;
    vibrate(40); // the phone buzzes when you are hit
    // A short shake of about 4 px, whatever the zoom (Phaser's shake grows with the picture's real size and its zoom).
    this.cameras.main.shake(120, 4 / (this.scale.width * zoomOf(this)));
    (this.player.body as Body).setVelocity(-this.facing * 160, -240);
    if (this.hearts <= 0 && !this.nextLife()) return;
    this.tellHud();
  }

  /**
   * The last heart of a life is gone (the owner's rule: 3 hearts is one life, 5 lives per game).
   * With a life to spare you carry on where you are with fresh hearts and a moment in which nothing can hurt you.
   * Returns false when that was the last life: the game is over.
   */
  private nextLife(): boolean {
    this.lives--;
    if (this.lives <= 0) { this.finish(true); return false; }
    this.hearts = this.heartsMax;       // three, or four with tin-foil armour
    this.safeUntil = this.time.now + LIFE_SAFE_TIME;
    this.toast = { id: Date.now(), title: "LIFE LOST", text: this.lives === 1 ? "This is your last life." : this.lives + " lives left." };
    return true;
  }

  private fall() {
    if (this.riding) this.dismount(false);
    this.charge = -1;
    this.hearts--;
    vibrate(40);
    const newLife = this.hearts <= 0;
    if (newLife && !this.nextLife()) return;
    const back = CHECKPOINTS.filter(c => c < this.player.x).pop() ?? CHECKPOINTS[0];
    this.player.setPosition(back, GROUND - 60);
    (this.player.body as Body).setVelocity(0, 0);
    if (!newLife) this.safeUntil = this.time.now + SAFE_TIME;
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
    const r: Result = { crumbs: this.got, crumbsTotal: CRUMBS.length, hearts: Math.max(0, this.hearts), heartsMax: this.heartsMax, lives: Math.max(0, this.lives), pests: this.popped, failed };
    this.tellHud({ text: failed ? "Out of lives!" : "Made it to the pan!", bad: failed });
    this.time.delayedCall(1100, () => this.scene.start(failed ? "verdict" : "cook", r));
  }
}
