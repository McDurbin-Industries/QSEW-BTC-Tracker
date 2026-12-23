// The mission: a side-scrolling run-and-gun across a messy kitchen counter.
// You are a tiny plastic chef with a broken plastic fork that flicks peas.
// Grab crumbs, dodge water drops and rolling apples, pop the ants and flies, and reach the bottle-cap pan at the end.

import Phaser from "phaser";
import { worldCamera } from "../view";
import { markScene } from "../shell";
import { H, text } from "../ui";
const W = 640; // TODO(mobile): old fixed width, to be replaced by viewW(this)
import { paperBox, brickTile } from "../art";
import { isDown, wasTapped, clearAll } from "../input";

export const GROUND = 292;      // height of the counter top on screen
const WORLD = 3600;             // length of the counter
const GRAVITY = 1000;
// Movement with momentum: you speed up, slow down, and skid when you turn round (you can't spin on the spot).
const RUN = 160, ACCEL = 900, AIR_ACCEL = 520, FRICTION = 1100, AIR_FRICTION = 300, SKID = 1700;
// Charged jump: hold Jump to crouch and build power, let go to jump. A tap is a small hop; a full charge (half a second) jumps about 125 px.
const JUMP_MIN = 300, JUMP_MAX = 500, CHARGE_TIME = 500, COYOTE = 110; // COYOTE: you can still jump this many ms after running off an edge
// Peek: duck and keep holding Down, and the view slides ahead in the direction you face.
const PEEK_AFTER = 350, PEEK_DIST = 180, LOOK_AHEAD = 70;
// The thread spool you can ride: rolls faster than you run, keeps rolling, and is slow to turn round.
const SPOOL_TOP = 290, SPOOL_ACCEL = 260, SPOOL_DRAG = 110, SPOOL_SKID = 380, SPOOLS = [150, 2040];
const SHOT_SPEED = 430, SHOT_GAP = 220, SHOT_LIFE = 900; // peas: speed, milliseconds between shots, how long one flies
const HEARTS = 3, SAFE_TIME = 1400; // after a hit you blink and can't be hit again for this long

// Counter pieces with gaps between them. Fall in a gap and you lose a heart.
const COUNTERS: [number, number][] = [[0, 900], [980, 1900], [1990, 2900], [2980, WORLD]];
const CHECKPOINTS = [80, 1030, 2040, 3030];
const GOAL_X = 3420;

type Box = { x: number; w: number; h: number; color: number; y?: number; shelf?: boolean };
// Things on the counter to jump on. "shelf" ones float and can be jumped up through from below.
const BOXES: Box[] = [
  { x: 330, w: 56, h: 78, color: 0xd2322a },            // red fry carton
  { x: 600, w: 40, h: 44, color: 0xf3efe4 },            // paper cup
  { x: 1150, w: 96, h: 34, color: 0x9aa3ad },           // steel napkin box
  { x: 1168, w: 62, h: 28, color: 0xffd23f, y: GROUND - 34 - 28 }, // stack of burger boxes
  { x: 1420, w: 48, h: 70, color: 0xc0392b },           // ketchup bottle
  { x: 1600, w: 120, h: 10, color: 0x6c7680, y: 216, shelf: true }, // steel shelf
  { x: 2150, w: 96, h: 60, color: 0x5a5f6a },           // fryer
  { x: 2350, w: 110, h: 10, color: 0x6c7680, y: 212, shelf: true }, // steel shelf
  { x: 2600, w: 140, h: 12, color: 0xe08a2a },          // tray
  { x: 2760, w: 60, h: 64, color: 0xffd23f },           // mustard bottle
  { x: 3160, w: 70, h: 40, color: 0x8a4f1f },           // hash brown box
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
const DRIPS = [940, 1520, 2470, 3060]; // leaky spots in the cabinets above

export interface Result { crumbs: number; crumbsTotal: number; hearts: number; heartsMax: number; pests: number; failed: boolean; }

type Body = Phaser.Physics.Arcade.Body;
type Img = Phaser.Physics.Arcade.Image;
type Spr = Phaser.Physics.Arcade.Sprite;

export class Level extends Phaser.Scene {
  constructor() { super("level"); }

  private player!: Img;
  private fork!: Phaser.GameObjects.Image;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private shelves!: Phaser.Physics.Arcade.StaticGroup;
  private peas!: Phaser.Physics.Arcade.Group;
  private pests!: Phaser.Physics.Arcade.Group;
  private drops!: Phaser.Physics.Arcade.Group;
  private crumbs!: Phaser.Physics.Arcade.StaticGroup;
  private hud!: { hearts: Phaser.GameObjects.Image[]; crumbs: Phaser.GameObjects.Text };

  private facing = 1;
  private hearts = HEARTS;
  private safeUntil = 0;
  private nextShot = 0;
  private got = 0;
  private popped = 0;
  private applesDone = new Set<number>();
  private ending = false;
  private ducking = false;
  private hop = 0;
  private beltBags: Phaser.GameObjects.Image[] = [];
  private charge = -1;          // -1: not charging; otherwise ms of charge built up
  private lastGround = 0;       // when you last stood on something (for the late-jump grace time)
  private duckSince = 0;
  private peek = 0;             // how far the view is pushed ahead right now
  private chargeBar!: Phaser.GameObjects.Graphics;
  private spools!: Phaser.Physics.Arcade.Group;
  private riding: Spr | null = null;
  private mountAfter = 0;       // can't jump straight back on a spool you just left

  create() {
    markScene("level");
    worldCamera(this);
    this.facing = 1; this.hearts = HEARTS; this.safeUntil = 0; this.nextShot = 0;
    this.got = 0; this.popped = 0; this.applesDone = new Set(); this.ending = false; this.ducking = false; this.hop = 0;
    this.charge = -1; this.lastGround = 0; this.duckSince = 0; this.peek = 0; this.riding = null; this.mountAfter = 0;
    clearAll();

    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.setBounds(0, -200, WORLD, H + 400);
    this.physics.world.checkCollision.down = false; // falling into a gap must be possible
    this.cameras.main.setBounds(0, 0, WORLD, H);
    this.cameras.main.setBackgroundColor("#1a1530");

    this.drawBackground();
    this.buildCounter();
    this.buildPickups();

    this.player = this.physics.add.image(CHECKPOINTS[0], GROUND - 40, "chef");
    this.player.setDepth(10);
    this.player.setCollideWorldBounds(true);
    this.standBody();
    this.fork = this.add.image(0, 0, "fork").setOrigin(0.15, 0.5).setDepth(11);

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
      (sp.body as Body).setCircle(29, 3, 3).setMaxVelocityX(SPOOL_TOP).setBounce(0, 0.1);
    });
    this.physics.add.collider(this.spools, this.solids);
    this.physics.add.overlap(this.player, this.spools, (_p, sp) => this.mount(sp as Spr));
    this.physics.add.overlap(this.spools, this.pests, (sp, e) => this.spoolHits(sp as Spr, e as Spr));
    this.chargeBar = this.add.graphics().setDepth(12);
    this.physics.add.collider(this.peas, this.solids, p => (p as Img).destroy());
    this.physics.add.overlap(this.peas, this.pests, (p, e) => this.hitPest(p as Img, e as Spr));
    this.physics.add.overlap(this.peas, this.drops, (p, d) => { (p as Img).destroy(); this.popDrop(d as Img); });
    this.physics.add.overlap(this.player, this.pests, () => this.hurt());
    this.physics.add.overlap(this.player, this.drops, (_p, d) => { this.popDrop(d as Img); this.hurt(); });
    this.physics.add.collider(this.drops, this.solids, d => this.popDrop(d as Img));
    this.physics.add.overlap(this.player, this.crumbs, (_p, c) => this.collect(c as Phaser.Physics.Arcade.Image));

    DRIPS.forEach((x, i) => this.time.addEvent({ delay: 1500 + i * 170, startAt: i * 400, loop: true, callback: () => this.drip(x) }));

    this.cameras.main.startFollow(this.player, true, 0.12, 0.12, -LOOK_AHEAD, 40);
    this.cameras.main.setDeadzone(80, 400);

    this.buildHud();
    this.events.on("shutdown", () => clearAll());
  }

  // ---------- Building the kitchen ----------

  private drawBackground() {
    // Far layer: the purple brick wall of a fast-food kitchen, moving slower than you (feels deep).
    brickTile(this);
    this.add.tileSprite(0, 0, WORLD * 0.4 + W, GROUND, "bricks").setOrigin(0, 0).setScrollFactor(0.35).setDepth(-4);
    const far = this.add.graphics().setScrollFactor(0.35).setDepth(-3);
    // Hanging red lamps, each with a soft cone of light.
    for (let x = 120; x < WORLD * 0.4 + W; x += 300) {
      far.fillStyle(0xffe9a8, 0.07); far.fillTriangle(x - 8, 58, x + 8, 58, x + 70, GROUND); far.fillTriangle(x - 8, 58, x - 70, GROUND, x + 70, GROUND);
      far.fillStyle(0x14121a, 1); far.fillRect(x - 1, 0, 2, 40);                 // cord
      far.fillStyle(0x14121a, 1); far.fillTriangle(x, 36, x - 26, 60, x + 26, 60);
      far.fillStyle(0xd2322a, 1); far.fillTriangle(x, 39, x - 22, 58, x + 22, 58);  // red shade
      far.fillStyle(0xffe066, 1); far.fillRect(x - 6, 58, 12, 4);                // bulb glow
    }
    // Near layer: a conveyor belt behind the counter carrying paper bags. Kept dim so it reads as background, not something to stand on.
    const near = this.add.graphics().setScrollFactor(0.7).setDepth(-2).setAlpha(0.7);
    const beltY = 238;
    near.fillStyle(0x2a2440, 1); near.fillRect(0, beltY, WORLD * 0.75 + W, GROUND - beltY);
    near.fillStyle(0x4a4660, 1); near.fillRect(0, beltY, WORLD * 0.75 + W, 10);
    for (let x = 6; x < WORLD * 0.75 + W; x += 26) { near.fillStyle(0x9aa0a8, 1); near.fillCircle(x, beltY + 5, 4); near.fillStyle(0xffd23f, 1); near.fillRect(x + 10, beltY + 14, 6, 3); }
    this.beltBags = [];
    for (let x = 60; x < WORLD * 0.75 + W; x += 210) {
      const b = this.add.image(x, beltY - 15, "bagMystery").setScale(0.6).setScrollFactor(0.7).setDepth(-2).setAlpha(0.7);
      this.beltBags.push(b);
    }
  }

  private buildCounter() {
    this.solids = this.physics.add.staticGroup();
    this.shelves = this.physics.add.staticGroup();
    const g = this.add.graphics().setDepth(1);

    // The gaps: a sink full of water, then a drop to the floor.
    const back = this.add.graphics().setDepth(0);
    COUNTERS.forEach(([a, b], i) => {
      if (i === 0) return;
      const gapA = COUNTERS[i - 1][1], gapB = a;
      back.fillStyle(i === 1 ? 0x6e7f8c : 0x120e1e, 1); back.fillRect(gapA, GROUND, gapB - gapA, H - GROUND);
      if (i === 1) { back.fillStyle(0x4aa8ff, 0.8); back.fillRect(gapA, GROUND + 34, gapB - gapA, H - GROUND - 34); }
      void b;
    });

    COUNTERS.forEach(([a, b]) => {
      paperBox(g, a, GROUND, b - a, 14, 0xb9c0c8, false);           // stainless steel counter top
      g.fillStyle(0xffffff, 0.35); g.fillRect(a, GROUND + 2, b - a, 2);
      paperBox(g, a, GROUND + 14, b - a, H - GROUND - 14, 0x3a3550, false); // dark purple-grey front
      for (let x = a + 12; x < b - 100; x += 150) {                   // panels with rivets
        g.fillStyle(0x2e2a42, 1); g.fillRect(x, GROUND + 22, 126, 38);
        g.fillStyle(0x6c7680, 1); [[x + 4, GROUND + 26], [x + 118, GROUND + 26], [x + 4, GROUND + 52], [x + 118, GROUND + 52]].forEach(([rx, ry]) => g.fillRect(rx, ry, 4, 4));
      }
      this.addSolid(a, GROUND, b - a, H - GROUND);
    });

    BOXES.forEach(b => {
      const y = b.y ?? GROUND - b.h;
      paperBox(g, b.x, y, b.w, b.h, b.color);
      if (b.shelf) {
        const s = this.add.zone(b.x + b.w / 2, y + b.h / 2, b.w, b.h);
        this.shelves.add(s);
        const body = s.body as Phaser.Physics.Arcade.StaticBody;
        body.checkCollision.down = false; body.checkCollision.left = false; body.checkCollision.right = false;
      } else this.addSolid(b.x, y, b.w, b.h);
    });

    // The finish: a bottle cap pan sitting over a birthday candle.
    const gx = GOAL_X;
    const top = this.add.graphics().setDepth(2);
    paperBox(top, gx - 24, GROUND - 74, 16, 74, 0xf6a6c8);          // candle
    top.fillStyle(0xffffff, 0.8); for (let y = GROUND - 66; y < GROUND - 4; y += 16) top.fillRect(gx - 24, y, 16, 5);
    this.add.sprite(gx - 16, GROUND - 92, "flameA").play("flame").setDepth(3);
    paperBox(top, gx - 64, GROUND - 120, 96, 16, 0xc7c9cf);          // bottle cap, held up on two toothpicks
    top.fillStyle(0x9aa0a8, 1); for (let x = gx - 60; x < gx + 28; x += 8) top.fillRect(x, GROUND - 108, 4, 4);
    paperBox(top, gx - 58, GROUND - 104, 4, 104, 0xe8d3a0, false); paperBox(top, gx + 22, GROUND - 104, 4, 104, 0xe8d3a0, false);
    // The pick-up window behind the stove, with its sign.
    const win = this.add.graphics().setDepth(-1);
    paperBox(win, gx + 44, GROUND - 170, 140, 110, 0x14121a, false);
    win.fillStyle(0xffe9a8, 0.25); win.fillRect(gx + 50, GROUND - 160, 128, 94);
    win.fillStyle(0x9aa0a8, 1); win.fillRect(gx + 44, GROUND - 66, 140, 8);   // the window ledge
    paperBox(win, gx + 54, GROUND - 204, 120, 28, 0xd2322a, false);
    text(this, gx + 114, GROUND - 198, "PICK UP", 14, "#ffd23f", "center").setDepth(0);
    paperBox(g, gx + 50, GROUND - 52, 10, 52, 0x9aa0a8, false);      // signpost
    paperBox(g, gx + 60, GROUND - 52, 60, 26, 0xffd23f, false);
    text(this, gx + 90, GROUND - 47, "COOK", 13, "#d2322a", "center").setStroke("#14121a", 2).setDepth(2);

    // Leaky pipes along the top: this is where the water drops come from.
    DRIPS.forEach(x => {
      paperBox(top, x - 7, -10, 14, 70, 0x8c96a0);
      paperBox(top, x - 12, 56, 24, 12, 0x6c7680);
      top.fillStyle(0x4aa8ff, 1); top.fillRect(x - 2, 68, 4, 3);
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

  private buildHud() {
    const hearts: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < HEARTS; i++) hearts.push(this.add.image(20 + i * 20, 18, "heart").setScrollFactor(0).setDepth(50));
    const panel = this.add.graphics().setScrollFactor(0).setDepth(49);
    paperBox(panel, 80, 6, 104, 26, 0x17151f, false);
    this.add.image(104, 19, "crumb").setScrollFactor(0).setDepth(50).setScale(0.8);
    const crumbs = text(this, 126, 10, "0/" + CRUMBS.length, 13).setScrollFactor(0).setDepth(50);
    this.hud = { hearts, crumbs };
  }

  // ---------- Each frame ----------

  update(time: number, delta: number) {
    if (this.ending) return;
    const p = this.player, body = p.body as Body;
    const onGround = body.blocked.down || body.touching.down;
    const L = isDown("left"), R = isDown("right"), U = isDown("up"), D = isDown("down");

    const dt = delta / 1000;
    if (onGround) this.lastGround = time;
    const dir = L && !R ? -1 : R && !L ? 1 : 0;

    if (this.riding) { this.ride(dt, dir); }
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
      if (skidding && Math.random() < 0.5) this.puff(p.x - dir * 10, p.y + 32);

      this.jumpControl(time, dt, onGround, body);

      // A toy on a base can't walk, so it hops along. It leans back when it skids.
      if (Math.abs(vx) > 20 && onGround) { this.hop += delta * 0.022; p.setAngle(skidding ? -dir * 10 : Math.sin(this.hop) * 6); }
      else { this.hop = 0; p.setAngle(0); }
    }
    p.setFlipX(this.facing < 0);
    this.updateCamera(time, dt);

    // Aim in 8 directions, like the classic run-and-gun games.
    const moving = Math.abs(body.velocity.x) > 20;
    let ax = L ? -1 : R ? 1 : 0, ay = U ? -1 : D && !onGround ? 1 : D && moving && !this.riding ? 1 : 0;
    if (!ax && !ay) ax = this.facing;
    if (U && !L && !R) ax = 0;
    const ang = Math.atan2(ay, ax);
    const shoulderY = this.ducking ? p.y + 20 : p.y + 14; // low enough that a straight shot hits an ant // the fork is held low enough that a straight shot hits an ant
    this.fork.setPosition(p.x + this.facing * 6, shoulderY).setRotation(ang).setFlipY(ax < 0);

    if (isDown("shoot") && time >= this.nextShot) { this.nextShot = time + SHOT_GAP; this.shoot(ang, shoulderY); }
    wasTapped("shoot");

    this.movePests(delta);
    this.beltBags.forEach(b => { b.x += delta * 0.02; if (b.x > WORLD * 0.75 + W) b.x -= WORLD * 0.75 + W; }); // the belt moves
    this.triggerApples();

    // Fell into a gap.
    if (p.y > H + 30) this.fall();
    // Reached the bottle-cap pan.
    if (p.x >= GOAL_X - 50 && (onGround || this.riding)) this.finish(false);
    this.respawnSpools();

    // Blink while safe after a hit.
    p.setAlpha(time < this.safeUntil ? (Math.floor(time / 90) % 2 ? 0.35 : 1) : 1);
    this.fork.setAlpha(p.alpha);
  }

  // ---------- Jumping (hold to charge, let go to jump) ----------

  private jumpControl(time: number, dt: number, onGround: boolean, body: Body) {
    const canJump = onGround || time - this.lastGround < COYOTE;
    const held = isDown("jump");
    wasTapped("jump");
    if (held && onGround && this.charge < 0) this.charge = 0;           // start charging (also if you land while holding)
    if (held && this.charge >= 0) this.charge = Math.min(CHARGE_TIME, this.charge + dt * 1000);
    if (!held && this.charge >= 0) {                                      // let go: jump
      if (canJump && body.velocity.y >= -1) {
        body.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        this.lastGround = 0;
        this.puff(this.player.x - 8, this.player.y + 32); this.puff(this.player.x + 8, this.player.y + 32);
      }
      this.charge = -1;
    }
    if (this.charge >= 0 && !canJump) this.charge = -1;                   // walked off an edge while charging
    // Squash down while charging, and show a small power bar over your head.
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.player.setScale(1 + 0.08 * k, 1 - 0.14 * k);
    this.chargeBar.clear();
    if (this.charge >= 0) {
      const x = this.player.x - 16, y = this.player.y - 50;
      this.chargeBar.fillStyle(0x1d1a22, 1).fillRect(x - 1, y - 1, 34, 7);
      this.chargeBar.fillStyle(k >= 1 ? 0xffb21e : 0x6fcf4a, 1).fillRect(x, y, 32 * k, 5);
    }
  }

  // ---------- Camera: looks a little ahead, and further ahead when you duck and hold ----------

  private updateCamera(time: number, dt: number) {
    let want = LOOK_AHEAD;
    if (this.ducking && isDown("down") && time - this.duckSince > PEEK_AFTER) want = PEEK_DIST;
    if (this.riding) want = Math.max(LOOK_AHEAD, Math.abs((this.riding.body as Body).velocity.x) * 0.5);
    this.peek += (want - this.peek) * Math.min(1, dt * 4);
    this.cameras.main.setFollowOffset(-this.facing * this.peek, 40);
  }

  // ---------- Riding a thread spool ----------

  private mount(sp: Spr) {
    if (this.riding || this.ending || this.time.now < this.mountAfter) return;
    if (this.ducking) return;
    this.riding = sp;
    this.charge = -1;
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

  private ride(dt: number, dir: number) {
    const sp = this.riding!, sb = sp.body as Body;
    const onGround = sb.blocked.down || sb.touching.down;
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
    if (onGround && Math.abs(vx) > 140 && Math.random() < 0.3) this.puff(sp.x - Math.sign(vx) * 24, sp.y + 32);

    // Jump flips the spool: you and the spool hop together and it does a full spin. Hold Jump longer for a bigger flip.
    const held = isDown("jump");
    wasTapped("jump");
    if (held && onGround && this.charge < 0) this.charge = 0;
    if (held && this.charge >= 0) this.charge = Math.min(CHARGE_TIME, this.charge + dt * 1000);
    if (!held && this.charge >= 0) {
      if (onGround) {
        sb.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        // From a standstill (say, pressed against a box) the flip still carries you forward, so you can get over it.
        if (Math.abs(vx) < 150) { vx = this.facing * 150; sb.setVelocityX(vx); }
        this.tweens.add({ targets: sp, angle: sp.angle + 360 * (vx < 0 ? -1 : 1), duration: 520 });
      }
      this.charge = -1;
    }
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.chargeBar.clear();
    if (this.charge >= 0) {
      const x = sp.x - 16, y = sp.y - 118;
      this.chargeBar.fillStyle(0x1d1a22, 1).fillRect(x - 1, y - 1, 34, 7);
      this.chargeBar.fillStyle(k >= 1 ? 0xffb21e : 0x6fcf4a, 1).fillRect(x, y, 32 * k, 5);
    }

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

  private standBody() { this.player.setTexture("chef"); (this.player.body as Body).setSize(30, 60).setOffset(12, 12); } // Fries Guy: 54 x 78 px, feet at 72
  private duckBody() { this.player.setTexture("chefDuck"); (this.player.body as Body).setSize(34, 48).setOffset(10, 24); }

  private shoot(ang: number, y: number) {
    if (this.peas.countActive() >= 6) return;
    const x = this.player.x + this.facing * 6 + Math.cos(ang) * 34, yy = y + Math.sin(ang) * 34; // from the fork tip
    const pea = this.peas.create(x, yy, "pea") as Img;
    pea.setDepth(9);
    (pea.body as Body).setAllowGravity(false).setCircle(4, 1, 1);
    pea.setVelocity(Math.cos(ang) * SHOT_SPEED, Math.sin(ang) * SHOT_SPEED);
    this.time.delayedCall(SHOT_LIFE, () => pea.destroy());
    this.tweens.add({ targets: this.fork, scaleX: 0.8, duration: 50, yoyo: true });
  }

  private movePests(delta: number) {
    const px = this.player.x, py = this.player.y;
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
        if (!e.getData("awake") && Math.abs(px - e.x) < 420) e.setData("awake", true);
        if (!e.getData("awake")) return;
        const t = (e.getData("t") as number) + delta / 1000;
        e.setData("t", t);
        const tx = px - e.x, ty = (py - 30) - e.y;
        const d = Math.hypot(tx, ty) || 1;
        b.setVelocity((tx / d) * 70, (ty / d) * 50 + Math.sin(t * 5) * 70);
        e.setFlipX(tx < 0);
      } else if (kind === "apple") {
        b.setVelocityX(-130);
        e.setAngle(e.angle - delta * 0.35);
        if (e.y > H + 40) e.destroy();
      }
    });
  }

  private triggerApples() {
    APPLE_TRIGGERS.forEach(x => {
      if (this.applesDone.has(x) || this.player.x < x) return;
      this.applesDone.add(x);
      const a = this.pests.create(this.player.x + W * 0.62, GROUND - 60, "apple") as Spr;
      a.setData({ kind: "apple", hp: 3 }).setDepth(6);
      (a.body as Body).setCircle(18, 6, 6);
    });
  }

  private drip(x: number) {
    if (this.ending || Math.abs(x - this.player.x) > W) return; // only drip where you can see it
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
    p.destroy();
    const hp = (e.getData("hp") as number) - 1;
    e.setData("hp", hp);
    this.tweens.add({ targets: e, alpha: 0.3, duration: 60, yoyo: true });
    if (hp > 0) return;
    this.popped++;
    const pop = this.add.image(e.x, e.y, "splash").setDepth(8).setScale(1.5);
    this.tweens.add({ targets: pop, alpha: 0, scale: 2.5, duration: 260, onComplete: () => pop.destroy() });
    e.destroy();
  }

  private collect(c: Phaser.Physics.Arcade.Image) {
    if (!c.active) return;
    this.got++;
    this.hud.crumbs.setText(this.got + "/" + CRUMBS.length);
    const t = text(this, c.x, c.y - 18, "+1", 12, "#ffb21e", "center").setDepth(20);
    this.tweens.add({ targets: t, y: t.y - 16, alpha: 0, duration: 500, onComplete: () => t.destroy() });
    c.destroy();
  }

  private hurt() {
    const now = this.time.now;
    if (this.ending || now < this.safeUntil) return;
    if (this.riding) this.dismount(false);
    this.hearts--;
    this.safeUntil = now + SAFE_TIME;
    this.hud.hearts.forEach((h, i) => h.setTexture(i < this.hearts ? "heart" : "heartOff"));
    this.cameras.main.shake(120, 0.006);
    (this.player.body as Body).setVelocity(-this.facing * 160, -240);
    if (this.hearts <= 0) this.finish(true);
  }

  private fall() {
    if (this.riding) this.dismount(false);
    this.charge = -1;
    this.hearts--;
    this.hud.hearts.forEach((h, i) => h.setTexture(i < this.hearts ? "heart" : "heartOff"));
    if (this.hearts <= 0) { this.finish(true); return; }
    const back = CHECKPOINTS.filter(c => c < this.player.x).pop() ?? CHECKPOINTS[0];
    this.player.setPosition(back, GROUND - 60);
    (this.player.body as Body).setVelocity(0, 0);
    this.safeUntil = this.time.now + SAFE_TIME;
  }

  private finish(failed: boolean) {
    if (this.ending) return;
    this.ending = true;
    (this.player.body as Body).setVelocity(0, 0);
    this.physics.pause();
    const r: Result = { crumbs: this.got, crumbsTotal: CRUMBS.length, hearts: Math.max(0, this.hearts), heartsMax: HEARTS, pests: this.popped, failed };
    const msg = failed ? "Out of hearts!" : "Made it to the pan!";
    const t = text(this, W / 2, 140, msg, 26, failed ? "#e04a2f" : "#ffb21e", "center").setScrollFactor(0).setDepth(60);
    t.setScale(0.6);
    this.tweens.add({ targets: t, scale: 1, duration: 220, ease: "Back.easeOut" });
    this.time.delayedCall(1100, () => this.scene.start(failed ? "verdict" : "cook", r));
  }
}
