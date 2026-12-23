// The mission: a side-scrolling run-and-gun across a messy kitchen counter.
// You are a tiny plastic chef with a broken plastic fork that flicks peas.
// Grab crumbs, dodge water drops and rolling apples, pop the ants and flies, and reach the bottle-cap pan at the end.

import Phaser from "phaser";
import { W, H, text } from "../ui";
import { paperBox } from "../art";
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
  { x: 330, w: 56, h: 78, color: 0xc0392b },            // cereal box
  { x: 600, w: 40, h: 44, color: 0x2f62b8 },            // mug
  { x: 1150, w: 96, h: 34, color: 0x3f8a3a },           // big book
  { x: 1168, w: 62, h: 28, color: 0xd9a514, y: GROUND - 34 - 28 }, // book on top
  { x: 1420, w: 48, h: 70, color: 0x8e6bbf },           // jam jar
  { x: 1600, w: 120, h: 10, color: 0x9c6b3e, y: 216, shelf: true }, // spice shelf
  { x: 2150, w: 96, h: 60, color: 0x9aa3ad },           // toaster
  { x: 2350, w: 110, h: 10, color: 0x9c6b3e, y: 212, shelf: true },
  { x: 2600, w: 140, h: 12, color: 0xd6b07a },          // cutting board
  { x: 2760, w: 60, h: 64, color: 0x2c8a8a },           // kettle
  { x: 3160, w: 70, h: 40, color: 0xe08a2a },           // butter dish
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
  private charge = -1;          // -1: not charging; otherwise ms of charge built up
  private lastGround = 0;       // when you last stood on something (for the late-jump grace time)
  private duckSince = 0;
  private peek = 0;             // how far the view is pushed ahead right now
  private chargeBar!: Phaser.GameObjects.Graphics;
  private spools!: Phaser.Physics.Arcade.Group;
  private riding: Spr | null = null;
  private mountAfter = 0;       // can't jump straight back on a spool you just left

  create() {
    this.facing = 1; this.hearts = HEARTS; this.safeUntil = 0; this.nextShot = 0;
    this.got = 0; this.popped = 0; this.applesDone = new Set(); this.ending = false; this.ducking = false; this.hop = 0;
    this.charge = -1; this.lastGround = 0; this.duckSince = 0; this.peek = 0; this.riding = null; this.mountAfter = 0;
    clearAll();

    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.setBounds(0, -200, WORLD, H + 400);
    this.physics.world.checkCollision.down = false; // falling into a gap must be possible
    this.cameras.main.setBounds(0, 0, WORLD, H);
    this.cameras.main.setBackgroundColor("#e9dcc4");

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
    // Far layer: wall, window and cabinets, as flat paper pieces that move slower than you (feels deep).
    const far = this.add.graphics().setScrollFactor(0.35).setDepth(-3);
    far.fillStyle(0xe9dcc4, 1); far.fillRect(0, 0, WORLD, H);
    for (let x = 0; x < WORLD * 0.45 + W; x += 260) {
      paperBox(far, x + 20, 18, 200, 92, 0xb98b5a);           // upper cabinet
      far.fillStyle(0x8a6239, 1); far.fillRect(x + 118, 22, 4, 84); // cabinet door split
      far.fillStyle(0xf3d9a2, 1); far.fillRect(x + 104, 92, 8, 4); far.fillRect(x + 128, 92, 8, 4); // knobs
    }
    for (let x = 140; x < WORLD * 0.45 + W; x += 780) {
      paperBox(far, x, 130, 130, 90, 0x9fd3ef);                // window
      far.fillStyle(0xfbf7ee, 1); far.fillRect(x + 63, 130, 4, 90); far.fillRect(x, 173, 130, 4);
      far.fillStyle(0xffffff, 0.6); far.fillCircle(x + 30, 150, 10); far.fillCircle(x + 44, 154, 8); // a cloud
    }
    // Near layer: tiled backsplash just behind the counter.
    const near = this.add.graphics().setScrollFactor(0.7).setDepth(-2);
    const top = 214;
    near.fillStyle(0xf4efe3, 1); near.fillRect(0, top, WORLD, GROUND - top);
    near.lineStyle(2, 0xd8cdb8, 1);
    for (let y = top; y < GROUND; y += 18) near.lineBetween(0, y, WORLD, y);
    for (let y = top, r = 0; y < GROUND; y += 18, r++) for (let x = (r % 2) * 18; x < WORLD; x += 36) near.lineBetween(x, y, x, y + 18);
    // Jars and a bottle on the back of the counter, for depth.
    // Kept pale and see-through so they read as "far back", not as things to jump on.
    const props = this.add.graphics().setScrollFactor(0.7).setDepth(-2).setAlpha(0.45);
    for (let x = 90; x < WORLD * 0.7 + W; x += 340) {
      paperBox(props, x, GROUND - 52, 30, 52, 0xd98a4a, false);
      paperBox(props, x + 4, GROUND - 60, 22, 8, 0x6b4a2a, false);
      paperBox(props, x + 150, GROUND - 76, 18, 76, 0x4f9a6a, false);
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
      back.fillStyle(i === 1 ? 0x6e7f8c : 0x3a2f2a, 1); back.fillRect(gapA, GROUND, gapB - gapA, H - GROUND);
      if (i === 1) { back.fillStyle(0x4aa8ff, 0.8); back.fillRect(gapA, GROUND + 34, gapB - gapA, H - GROUND - 34); }
      void b;
    });

    COUNTERS.forEach(([a, b]) => {
      paperBox(g, a, GROUND, b - a, 14, 0xdedad2, false);           // counter top
      paperBox(g, a, GROUND + 14, b - a, H - GROUND - 14, 0xa8794c, false); // counter front
      for (let x = a + 16; x < b - 100; x += 150) {                   // drawers
        g.fillStyle(0x8a6239, 1); g.fillRect(x, GROUND + 24, 120, 30);
        g.fillStyle(0xf3d9a2, 1); g.fillRect(x + 52, GROUND + 36, 16, 5);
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
    paperBox(g, gx + 50, GROUND - 150, 10, 150, 0xfbf7ee, false);    // a little paper flag pole
    paperBox(g, gx + 60, GROUND - 148, 60, 32, 0xffb21e, false);
    text(this, gx + 90, GROUND - 141, "COOK", 14, "#1d1a22", "center").setStroke("#1d1a22", 0).setDepth(2);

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
      if (skidding && Math.random() < 0.5) this.puff(p.x - dir * 10, p.y + 28);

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
    const shoulderY = this.ducking ? p.y + 16 : p.y + 8; // the fork is held low enough that a straight shot hits an ant
    this.fork.setPosition(p.x + this.facing * 6, shoulderY).setRotation(ang).setFlipY(ax < 0);

    if (isDown("shoot") && time >= this.nextShot) { this.nextShot = time + SHOT_GAP; this.shoot(ang, shoulderY); }
    wasTapped("shoot");

    this.movePests(delta);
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
        this.puff(this.player.x - 8, this.player.y + 28); this.puff(this.player.x + 8, this.player.y + 28);
      }
      this.charge = -1;
    }
    if (this.charge >= 0 && !canJump) this.charge = -1;                   // walked off an edge while charging
    // Squash down while charging, and show a small power bar over your head.
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.player.setScale(1 + 0.08 * k, 1 - 0.14 * k);
    this.chargeBar.clear();
    if (this.charge >= 0) {
      const x = this.player.x - 16, y = this.player.y - 44;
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
    if (onGround && Math.abs(vx) > 140 && Math.random() < 0.3) this.puff(sp.x - Math.sign(vx) * 24, sp.y + 28);

    // Jump flips the spool: you and the spool hop together and it does a full spin. Hold Jump longer for a bigger flip.
    const held = isDown("jump");
    wasTapped("jump");
    if (held && onGround && this.charge < 0) this.charge = 0;
    if (held && this.charge >= 0) this.charge = Math.min(CHARGE_TIME, this.charge + dt * 1000);
    if (!held && this.charge >= 0) {
      if (onGround) {
        sb.setVelocityY(-(JUMP_MIN + (JUMP_MAX - JUMP_MIN) * (this.charge / CHARGE_TIME)));
        this.tweens.add({ targets: sp, angle: sp.angle + 360 * (vx < 0 ? -1 : 1), duration: 520 });
      }
      this.charge = -1;
    }
    const k = this.charge >= 0 ? this.charge / CHARGE_TIME : 0;
    this.chargeBar.clear();
    if (this.charge >= 0) {
      const x = sp.x - 16, y = sp.y - 104;
      this.chargeBar.fillStyle(0x1d1a22, 1).fillRect(x - 1, y - 1, 34, 7);
      this.chargeBar.fillStyle(k >= 1 ? 0xffb21e : 0x6fcf4a, 1).fillRect(x, y, 32 * k, 5);
    }

    // You stand on top of the spool and lean with its speed.
    this.player.setPosition(sp.x, sp.y - 29 - 28 + 3 * k);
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

  private standBody() { this.player.setTexture("chef"); (this.player.body as Body).setSize(28, 51).setOffset(10, 9); }
  private duckBody() { this.player.setTexture("chefDuck"); (this.player.body as Body).setSize(32, 42).setOffset(8, 18); }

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
