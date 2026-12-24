// The kitchen in 3D: the room the flat characters play in.
//
// This file only DRAWS. It reads the same plan as the physics (plan.ts), it never moves anything in the game, and the
// game never asks it a question. Turn it off and the shift plays exactly the same with the flat kitchen.
//
// How 2D and 3D line up:
//   - The 3D camera looks straight ahead from the middle of the view, at just the distance where the "play line"
//     (z = 0) is the same size as the 2D game. So a box whose front is at z = 0 sits exactly on its 2D shape.
//   - Everything with a hit box has its FRONT on the play line and its body going away from you (z below 0).
//   - The floor carries on 36 px towards you, and 300 px back to the wall.
//   - Measurements below are in the game's own pixels, y going DOWN; the helpers turn them into 3D units (100 px = 1, y up).

import Phaser from "phaser";
import { H, viewW, zoomOf } from "../view";
import { inkBox, stoneFloor, tone } from "../art";
import {
  GROUND, WORLD, FLOORS, THINGS, GOAL_X, DRIPS, BELT_SPEED, BELT_GAP, BELT_TILE, BELT_BAGS, BELT_Y, LAMP_GAP, FRIDGE_W,
  INK, STEEL, STEEL_LIGHT, STEEL_DARK, STEEL_DEEP, Pen, paintThing, type Thing,
} from "./plan";

type Mesh = Phaser.GameObjects.Mesh3D;
type Light = Phaser.GameObjects.Light3D;
/** Something that casts a soft round shadow under itself: where its middle is, where its feet are, how wide it is. */
export interface Caster { x: number; feet: number; w: number }

const U = 100;                                   // game pixels to one 3D unit
const FOV = 50, EYE = H / 2;                     // the lens, and the height it looks from
const DIST = EYE / Math.tan(Phaser.Math.DegToRad(FOV / 2)); // how far back the camera stands from the play line
const WALL_Z = -300, PIT_Z = -76, FRONT_Z = 36;  // back wall; back edge of the pits; front edge of the floor
const LEFT = -960, RIGHT = 4640;                 // the room is built this wide, so its ends are never in view
const TILE = 128;                                // the floor's pattern repeats every so many px
const LAMP_Z = -112, LAMPS = 6, SHADOWS = 14;
const SET = "k3_set", SET_SIZE = 1024;           // one picture holding every painted face of the furniture

const X = (x: number) => x / U, Y = (y: number) => (EYE - y) / U, S = (n: number) => n / U;

// How deep each thing is (front to back) and the colour of its sides.
const DEEP: Record<string, number> = { boxes: 58, bin: 40, prep: 64, crate: 44, fridge: 52, range: 64, pallet: 92, sacks: 44, freezer: 54, shelf: 42 };

export class Kitchen3D {
  readonly world: Phaser.GameObjects.World3D;
  private lamps: Light[] = [];
  private heat!: Light;
  private riders: { mesh: Mesh; x: number }[] = [];
  private beltTop!: Mesh;
  private blobs: Mesh[] = [];
  private drums: Mesh[] = [];
  private bubbles: Mesh[] = [];
  private shade = { x: 0, y: 0, z: -1.2 };       // the middle of the patch that has real shadows
  private t = 0;

  constructor(private scene: Phaser.Scene) {
    this.paintPictures();
    const w = this.world = scene.add.world3D(0, 0, 64, 64).setDepth(-5);
    w.setBackgroundColor(0x0b0916);
    w.camera.setPerspective(FOV, 0.5, 40);
    // Cool light from the room, a soft key light from the front left that throws the shadows, and warm lamps.
    w.setAmbientColor(0x77728a);
    w.setDirectionalLight(0.42, -1, -0.62, 0xc9c4dc, 0.8);
    w.setShadows(17, 512, 0.75);
    w.shadowTarget = this.shade as unknown as typeof w.shadowTarget;
    w.setFog(0x0b0916, 5, 17);
    this.buildRoom();
    this.buildPits();
    this.buildBelt();
    this.buildLamps();
    THINGS.forEach(t => this.buildThing(t));
    this.buildEnds();
    this.buildFryer();
    this.buildPipes();
    for (let i = 0; i < SHADOWS; i++) this.blobs.push(w.addPlane(0, 0, 0, 1, 1, "k3_blob").setTransparent().setLighting(false).setCastShadow(false).setVisible(false));
    this.fit();
  }

  /** Fits the 3D picture to the screen. It is drawn at half the screen's sharpness: 3D costs far more per pixel than flat art. */
  fit() {
    const z = zoomOf(this.scene), q = Math.min(z, Math.max(1.5, z / 2)), w = viewW(this.scene);
    this.world.resize(Math.max(2, Math.round(w * q)), Math.max(2, Math.round(H * q)));
    this.world.setDisplaySize(w, H);
  }

  /** left: where the view starts. drums: the oil drums' pictures. casters: who throws a soft shadow. */
  update(left: number, dt: number, drums: { x: number; y: number; rotation: number }[], casters: Caster[]) {
    const mid = left + viewW(this.scene) / 2;
    this.t += dt;
    this.world.setPosition(mid, EYE);
    this.world.camera.setPosition(X(mid), 0, S(DIST));
    this.shade.x = X(mid); this.shade.y = Y(GROUND);

    // The six lamps nearest the middle of the view are the ones that really shine. The rest are out of sight.
    const first = Math.round((mid - 120) / LAMP_GAP - (LAMPS - 1) / 2);
    this.lamps.forEach((l, i) => l.setPosition(X(120 + (first + i) * LAMP_GAP), Y(16), S(LAMP_Z)));
    // One warm glow for whichever hot thing is nearest: the grease trap, the oven or the fryer.
    const hot = [[940, GROUND + 6, 0], [2198, GROUND - 22, 26], [GOAL_X - 16, GROUND - 74, 6]].reduce((a, b) => Math.abs(b[0] - mid) < Math.abs(a[0] - mid) ? b : a);
    this.heat.setPosition(X(hot[0]), Y(hot[1]), S(hot[2])).setIntensity(1.5 + 0.12 * Math.sin(this.t * 7));

    // The belt runs, and carries its load round.
    const span = this.riders.length * BELT_GAP;
    this.riders.forEach(r => { r.x += BELT_SPEED * dt; if (r.x > LEFT + span) r.x -= span; r.mesh.x = X(r.x); });
    this.beltTop.setTextureScroll(-(this.t * BELT_SPEED / 20) % 1, 0);
    this.bubbles.forEach((b, i) => { const s = Math.max(0.05, Math.sin(this.t * 1.7 + i * 1.9)); b.setScale(s, s * 0.6, s); });

    drums.forEach((d, i) => {
      const m = this.drums[i] ??= this.makeDrum();
      m.setPosition(X(d.x), Y(d.y), 0).setRotation(0, 0, -d.rotation);
    });

    let n = 0;
    for (const c of casters) {
      if (n >= SHADOWS || c.x < left - 60 || c.x > 2 * mid - left + 60) continue;
      const y = this.surfaceUnder(c.x, c.feet);
      if (y === null) continue;
      const far = Phaser.Math.Clamp((y - c.feet) / 170, 0, 1), size = c.w * (1 - far * 0.45);
      this.blobs[n++].setVisible(true).setPosition(X(c.x), Y(y - 1.5), S(-2)).setSize(S(size), 1, S(size * 0.55)).setAlpha(0.8 * (1 - far * 0.7));
    }
    for (; n < SHADOWS; n++) this.blobs[n].setVisible(false);
  }

  destroy() { this.world.destroy(); }

  /** The height of whatever is straight below: the top of a thing, or the floor. Nothing over a pit. */
  private surfaceUnder(x: number, feet: number): number | null {
    let best: number | null = FLOORS.some(([a, b]) => x >= a && x <= b) ? GROUND : null;
    for (const t of THINGS) {
      const top = t.y ?? GROUND - t.h;
      if (x >= t.x && x <= t.x + t.w && top >= feet - 6 && (best === null || top < best)) best = top;
    }
    return best !== null && best >= feet - 6 ? best : null;
  }

  // ---------- Building the room ----------

  private buildRoom() {
    const w = this.world, long = RIGHT - LEFT, mid = X((LEFT + RIGHT) / 2);
    // The brick wall at the back, with brick pillars and two runs of pipe so the eye has something to measure depth by.
    w.addQuad(mid, Y(60), S(WALL_Z), S(long), S(GROUND + 188), "bricks").setTextureRepeat(long / 256, (GROUND + 188) / 160);
    for (let x = LEFT + 30; x < RIGHT; x += 2 * LAMP_GAP) {
      w.addBox(X(x), Y(60), S(WALL_Z + 14), S(46), S(GROUND + 188), S(28), "bricks").setTextureRepeat(46 / 256, (GROUND + 188) / 160).setTint(0xd8d0f0);
    }
    [[34, 7, 0x6a5a86], [58, 4, 0x8a4a4a]].forEach(([y, r, c]) =>
      w.addCylinder(mid, Y(y), S(WALL_Z + 34), S(r), S(long), undefined, undefined, 8).setRotation(0, 0, Math.PI / 2).setTint(c));
    // The floor behind the pits: one long strip. In front of it, one piece for each stretch you can walk on.
    this.floor(LEFT, RIGHT, WALL_Z, PIT_Z);
    FLOORS.forEach(([a0, b0], i) => {
      const a = i ? a0 : LEFT, b = i === FLOORS.length - 1 ? RIGHT : b0;
      this.floor(a, b, PIT_Z, FRONT_Z);
      w.addQuad(X((a + b) / 2), Y(GROUND + 38), S(FRONT_Z), S(b - a), S(76), "k3_face").setTextureRepeat((b - a) / 512, 1).setTextureScroll(((a % 512) + 512) % 512 / 512, 0);
    });
  }

  private floor(a: number, b: number, back: number, front: number) {
    this.world.addPlane(X((a + b) / 2), Y(GROUND), S((back + front) / 2), S(b - a), S(front - back), "k3_floor")
      .setTextureRepeat((b - a) / TILE, (front - back) / TILE)
      .setTextureScroll(((a % TILE) + TILE) % TILE / TILE, ((back - WALL_Z) % TILE) / TILE).setCastShadow(false);
  }

  private buildPits() {
    const w = this.world, zMid = S((PIT_Z + FRONT_Z) / 2), deep = S(FRONT_Z - PIT_Z), tall = 150;
    for (let i = 1; i < FLOORS.length; i++) {
      const a = FLOORS[i - 1][1], b = FLOORS[i][0], mid = X((a + b) / 2), y = Y(GROUND + tall / 2);
      // Its three walls, going down into the dark.
      w.addQuad(X(a), y, zMid, deep, S(tall), "k3_pit").setRotation(0, Math.PI / 2, 0);
      w.addQuad(X(b), y, zMid, deep, S(tall), "k3_pit").setRotation(0, -Math.PI / 2, 0);
      w.addQuad(mid, y, S(PIT_Z), S(b - a), S(tall), "k3_pit");
      // Yellow and black warning strips along both lips and the back edge. They stick out 1.5 px over the hole:
      // two surfaces in exactly the same place would flicker.
      [a - 7.25, b + 7.25].forEach(x => w.addBox(X(x), Y(GROUND - 0.5), zMid, S(17.5), S(3), deep + 0.03, "k3_warn").setTextureRepeat(1, 5));
      w.addBox(mid, Y(GROUND - 0.6), S(PIT_Z - 6.25), S(b - a - 3), S(3), S(15.5), "k3_warnx").setTextureRepeat(4, 1);
      if (i === 1) { // the grease trap: a tank of old fryer grease, slowly bubbling
        w.addBox(mid, Y(GROUND + 91), zMid, S(b - a), S(120), deep - 0.02).setTint(0x7a4c0a).setLighting(false).setCastShadow(false);
        w.addPlane(mid, Y(GROUND + 30), zMid, S(b - a), deep - 0.02).setTint(0xc98a1e).setLighting(false);
        [[16, -40], [36, 6], [60, -20], [50, 22], [24, 18]].forEach(([dx, z]) => this.bubbles.push(w.addSphere(X(a + dx), Y(GROUND + 30), S(z), S(5), undefined, undefined, 8).setTint(0xf4b200).setLighting(false).setCastShadow(false)));
      } else {       // a cellar hatch with a ladder down
        const c = (a + b) / 2, wood = (x: number, y0: number, ww: number, h: number, tint: number) => w.addBox(X(x), Y(y0), S(PIT_Z + 8), S(ww), S(h), S(5)).setTint(tint);
        [-12, 12].forEach(dx => wood(c + dx, GROUND + 26, 4, 76, 0x8f6a3c));
        [0, 1, 2, 3].forEach(k => wood(c, GROUND + 2 + k * 15, 22, 3, tone(0xb98a52, 1 - k * 0.24)));
      }
    }
  }

  private buildBelt() {
    const w = this.world, long = RIGHT - LEFT, mid = X((LEFT + RIGHT) / 2), front = -196, back = -256, tall = GROUND - BELT_Y;
    w.addQuad(mid, Y(BELT_Y + tall / 2), S(front), S(long), S(tall), "lv_belt").setTextureRepeat(long / BELT_TILE, 1);
    this.beltTop = w.addPlane(mid, Y(BELT_Y), S((front + back) / 2), S(long), S(front - back), "k3_rubber").setTextureRepeat(long / 20, 1);
    let n = 0;
    for (let x = LEFT; x < RIGHT; x += BELT_GAP, n++) {
      const key = n % 3 === 0 ? "spud" : n % 3 === 1 ? "bag_" + BELT_BAGS[Math.floor(n / 3) % BELT_BAGS.length] : "basket";
      const f = this.scene.textures.getFrame(key), k = 1.3;
      const mesh = w.addQuad(X(x), Y(BELT_Y - f.height * k / 2 + 1), S(-222), S(f.width * k), S(f.height * k), key).setTint(0xe8e4f4);
      this.riders.push({ mesh, x });
    }
  }

  private buildLamps() {
    const w = this.world;
    w.createLathe("k3shade", [0.22, 0, 0.2, 0.03, 0.09, 0.12, 0.05, 0.14, 0.04, 0.22, 0, 0.22], 16);
    for (let x = 120 - 4 * LAMP_GAP; x < RIGHT; x += LAMP_GAP) {
      w.addMesh(X(x), Y(12), S(LAMP_Z), "k3shade").setTint(0xe01818).setDoubleSided().setCastShadow(false);
      w.addSphere(X(x), Y(13), S(LAMP_Z), S(5), undefined, undefined, 8).setTint(0xfff3c8).setLighting(false).setCastShadow(false);
      w.addBox(X(x), Y(-120), S(LAMP_Z), S(2), S(230), S(2)).setTint(0x14121a).setCastShadow(false);
      w.addQuad(X(x), Y(16 + (GROUND - 16) / 2), S(LAMP_Z), S(190), S(GROUND - 16), "k3_cone").setLighting(false).setBlendMode("ADD").setCastShadow(false);
    }
    for (let i = 0; i < LAMPS; i++) this.lamps.push(w.addSpotLight(0, 0, 0, 5.2, 0xffd9a0, 3.4, 0.8, 0.8));
    this.heat = w.addLight(0, 0, 0, 1.7, 0xff9a30, 1.5);
  }

  // ---------- Furniture ----------

  /** A box with its FRONT at z, painted with the named faces from the one shared picture. */
  private furniture(name: string, x: number, y: number, w: number, h: number, d: number, z = 0) {
    const f = (side: string) => `${name}_${side}`;
    return this.world.addBox(X(x + w / 2), Y(y + h / 2), S(z - d / 2), S(w), S(h), S(d), SET, [f("side"), f("side"), f("top"), f("top"), f("front"), f("side")]);
  }

  private buildThing(t: Thing) {
    const y = t.y ?? GROUND - t.h, name = t.shelf ? "shelf" + t.w : t.kind as string, d = DEEP[t.shelf ? "shelf" : name];
    if (t.kind === "sacks") { this.buildSacks(t, y, d); return; }
    this.furniture(name, t.x, y, t.w, t.h, d, t.kind === "crate" ? -5 : 0);
    // Shelves hang from the ceiling on four steel rods.
    if (t.shelf) [t.x + 6, t.x + t.w - 6].forEach(x => [-5, -d + 5].forEach(z => this.world.addBox(X(x), Y(y - 200), S(z), S(2), S(400), S(2)).setTint(STEEL_DEEP)));
    if (t.kind === "range") [18, 58].forEach((dx, i) => { // two pots on the back burners, well behind where you stand
      this.world.addCylinder(X(t.x + dx + 8), Y(y - 8 - i * 2), S(-50), S(11), S(16 + i * 4), undefined, undefined, 12).setTint(i ? 0x9aa3ad : 0x6c7686);
    });
  }

  /** Fat rounded sacks, one on another, with their painted fronts laid on. */
  private buildSacks(t: Thing, y: number, d: number) {
    const w = this.world, hw = t.w / 2, step = t.h / 3, c = 7, r = step / 2;
    w.createExtrude("k3sack", [-hw + c, -r, hw - c, -r, hw - 2, -r + 3, hw, 0, hw - 2, r - 3, hw - c, r, -hw + c, r, -hw + 2, r - 3, -hw, 0, -hw + 2, -r + 3].map(S), S(d - 2));
    for (let i = 0; i < 3; i++) w.addMesh(X(t.x + hw), Y(y + step * (i + 0.5)), S(-d / 2 - 1), "k3sack").setTint(i % 2 ? 0xc4b084 : 0xd6c294);
    w.addQuad(X(t.x + hw), Y(y + t.h / 2), 0, S(t.w), S(t.h), SET, "sacks_front");
  }

  private buildEnds() {
    const top = -140;
    [-FRIDGE_W, WORLD].forEach(x => this.furniture("end", x, top, FRIDGE_W, GROUND - top, 130));
  }

  private buildFryer() {
    // Fries Guy walks in front of the fryer, so all of it stands a little way back from the play line.
    const w = this.world, gx = GOAL_X, fx = gx - 66, z = -18, d = 62;
    this.furniture("fryer", fx, GROUND - 58, 100, 58, d, z);
    this.furniture("splash", fx + 8, GROUND - 114, 84, 58, 8, z - d + 8);
    [gx - 40, gx + 8].forEach(x => { // the team's fry baskets, standing in the oil
      const f = this.scene.textures.getFrame("basket");
      w.addQuad(X(x), Y(GROUND - 39 - f.height / 2), S(z - 30), S(f.width), S(f.height), "basket");
    });
    // The hood, its sign, and the pipe taking the fumes away.
    w.createExtrude("k3hood", [S(-62), 0, S(62), 0, S(62), S(9), S(28), S(34), S(-28), S(34), S(-62), S(9)], S(d + 8), undefined, false);
    w.addMesh(X(fx + 50), Y(GROUND - 116), S(z - d / 2), "k3hood").setTint(STEEL);
    this.furniture("sign", fx + 26, GROUND - 146, 48, 20, 6, z + 8);
    w.addCylinder(X(fx + 50), Y(GROUND - 300), S(z - d / 2), S(9), S(302), undefined, undefined, 12).setTint(STEEL_DARK);
    // The team's pick-up window on its stone base.
    this.furniture("base", gx + 37, GROUND - 30, 136, 30, 54, z);
    const f = this.scene.textures.getFrame("window");
    w.addQuad(X(gx + 105), Y(GROUND - 30 - f.height / 2), S(z - 6), S(f.width), S(f.height), "window").setLighting(false);
  }

  private buildPipes() {
    const w = this.world, long = RIGHT - LEFT, mid = X((LEFT + RIGHT) / 2);
    // The extractor duct along the ceiling, with a flange at every joint.
    w.addBox(mid, Y(-12), S(-22), S(long), S(40), S(40)).setTint(STEEL_DEEP).setCastShadow(false);
    for (let x = LEFT; x < RIGHT; x += 80) w.addBox(X(x), Y(-11), S(-22), S(3), S(42), S(44)).setTint(STEEL_DARK).setCastShadow(false);
    // The greasy pipes. Drops fall from exactly here.
    DRIPS.forEach(x => {
      w.addCylinder(X(x), Y(32), S(-6), S(6), S(54), undefined, undefined, 10).setTint(STEEL_DARK);
      w.addCylinder(X(x), Y(62), S(-6), S(10), S(12), undefined, undefined, 10).setTint(STEEL_DEEP);
      w.addSphere(X(x), Y(69), S(-6), S(4), undefined, undefined, 8).setTint(0xf2a516).setLighting(false).setCastShadow(false);
    });
  }

  /** The body of an oil drum, going away behind its flat picture. */
  private makeDrum() {
    const w = this.world, m = w.addContainer(0, 0, 0), lying = (z: number, r: number, d: number, tint: number) =>
      w.addCylinder(0, 0, S(z), S(r), S(d), undefined, undefined, 20).setRotation(Math.PI / 2, 0, 0).setTint(tint);
    m.add([lying(-27, 28.5, 52, 0x2f78b8), lying(-4, 30, 5, 0x4a9ad8), lying(-20, 30, 4, 0x4a9ad8), lying(-36, 30, 4, 0x4a9ad8), lying(-51, 30, 5, 0x4a9ad8)]);
    return m;
  }

  // ---------- Pictures, painted once in code ----------

  private canvas(key: string, w: number, h: number, draw: (pen: Pen, ctx: CanvasRenderingContext2D) => void, crisp = false) {
    const all = this.scene.textures;
    if (all.exists(key)) return;
    const tex = all.createCanvas(key, w, h);
    if (!tex) return;
    draw(new Pen(tex.getContext()), tex.getContext());
    tex.refresh();
    if (crisp) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  private paintPictures() {
    // Stone slabs for the floor, in the colours of the slabs on the team's page.
    this.canvas("k3_floor", TILE, TILE, pen => {
      pen.fillStyle(0x14101f).fillRect(0, 0, TILE, TILE);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const x = c * 32, y = r * 32, body = tone(0x5e556c, 0.86 + ((r * 7 + c * 5 + r * c * 3) % 5) * 0.06);
        pen.fillStyle(body).fillRect(x + 1, y + 1, 30, 30);
        pen.fillStyle(tone(body, 1.18)).fillRect(x + 1, y + 1, 30, 1).fillRect(x + 1, y + 1, 1, 30);
        pen.fillStyle(tone(body, 0.78)).fillRect(x + 1, y + 30, 30, 1).fillRect(x + 30, y + 1, 1, 30);
        pen.fillStyle(tone(body, 0.82)).fillRect(x + 6 + (r * 5 + c * 3) % 17, y + 8 + (c * 7 + r) % 15, 3, 1).fillRect(x + 20 - (r * 3) % 9, y + 22 - c * 3, 2, 2);
      }
    });
    // The cut edge of the floor.
    this.canvas("k3_face", 512, 76, pen => stoneFloor(pen, 0, 512, 0, 76));
    this.canvas("k3_pit", 128, 150, (pen, ctx) => {
      stoneFloor(pen, 0, 128, 0, 76);
      const g = ctx.createLinearGradient(0, 0, 0, 90); g.addColorStop(0, "rgba(7,5,15,.45)"); g.addColorStop(1, "rgba(7,5,15,1)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 150);
    });
    this.canvas("k3_warn", 16, 16, pen => { pen.fillStyle(0xf4b200).fillRect(0, 0, 16, 16).fillStyle(INK).fillRect(0, 8, 16, 8); });
    this.canvas("k3_warnx", 16, 16, pen => { pen.fillStyle(0xf4b200).fillRect(0, 0, 16, 16).fillStyle(INK).fillRect(8, 0, 8, 16); });
    this.canvas("k3_rubber", 20, 60, pen => {
      pen.fillStyle(0x2a2438).fillRect(0, 0, 20, 60).fillStyle(0x3a3350).fillRect(0, 0, 2, 60);
      pen.fillStyle(0xefb200).fillRect(9, 2, 2, 4).fillRect(9, 54, 2, 4);
    });
    this.canvas("k3_blob", 64, 64, (_pen, ctx) => {
      const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(0.55, "rgba(0,0,0,.65)"); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    });
    this.canvas("k3_cone", 96, 138, (_pen, ctx) => {
      for (let y = 0; y < 138; y++) {
        const half = 8 + y * 0.29, a = 0.2 * (1 - y / 138), g = ctx.createLinearGradient(48 - half, 0, 48 + half, 0);
        g.addColorStop(0, "rgba(255,225,160,0)"); g.addColorStop(0.5, `rgba(255,225,160,${a})`); g.addColorStop(1, "rgba(255,225,160,0)");
        ctx.fillStyle = g; ctx.fillRect(48 - half, y, half * 2, 1);
      }
    });
    this.canvas(SET, SET_SIZE, SET_SIZE, (_pen, ctx) => this.paintSet(ctx), true);
  }

  /** Every face of the furniture, packed into one picture. The fronts are the very same paintings the flat kitchen uses. */
  private paintSet(ctx: CanvasRenderingContext2D) {
    let x = 2, y = 2, row = 0;
    const tex = this.scene.textures.get(SET);
    const face = (name: string, w: number, h: number, draw: (pen: Pen) => void, ox = 0, oy = 0) => {
      if (x + w + 2 > SET_SIZE) { x = 2; y += row + 4; row = 0; }
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.translate(x, y - oy);
      draw(new Pen(ctx, ox));
      ctx.restore();
      // Repeat the outermost pixels just outside the face, so its neighbours can never show along an edge.
      ctx.drawImage(ctx.canvas, x, y, 1, h, x - 1, y, 1, h); ctx.drawImage(ctx.canvas, x + w - 1, y, 1, h, x + w, y, 1, h);
      ctx.drawImage(ctx.canvas, x - 1, y, w + 2, 1, x - 1, y - 1, w + 2, 1); ctx.drawImage(ctx.canvas, x - 1, y + h - 1, w + 2, 1, x - 1, y + h, w + 2, 1);
      tex.add(name, 0, x, y, w, h);
      x += w + 4; row = Math.max(row, h);
    };
    const plain = (c: number, light = tone(c, 1.2), dark = tone(c, 0.75)) => (w: number, h: number) => (pen: Pen) => inkBox(pen, 0, 0, w, h, c, light, dark);
    const steel = plain(STEEL, STEEL_LIGHT, STEEL_DARK), card = 0xb98a52, wood = 0xb98a52;
    const stack = (n: number, step: number, c: number, light: number, dark: number, tape = 0) => (w: number, _h: number) => (pen: Pen) => {
      for (let i = 0; i < n; i++) { inkBox(pen, 0, i * step, w, step, c, light, dark); if (tape) pen.fillStyle(tape).fillRect(w / 2 - 3, i * step + 1, 7, step - 2); }
    };
    type Maker = (w: number, h: number) => (pen: Pen) => void;
    const LOOK: Record<string, { side: Maker; top: Maker }> = {
      boxes: { side: stack(3, 26, card, 0xd3a66c, 0x8f6a3c), top: (w, d) => pen => { inkBox(pen, 0, 0, w, d, 0xc99a60, 0xe0b67c, 0x8f6a3c); pen.fillStyle(0xe4cf9a).fillRect(w / 2 - 4, 1, 8, d - 2); } },
      bin: { side: plain(0x6c7686), top: (w, d) => pen => { inkBox(pen, 0, 0, w, d, 0x596273, 0x8f9bb0, 0x3d4558); pen.fillStyle(0x4a5262).fillRect(8, 8, w - 16, d - 16); } },
      prep: { side: steel, top: (w, d) => pen => { inkBox(pen, 0, 0, w, d, 0xccd3dc, STEEL_LIGHT, STEEL_DARK); pen.fillStyle(0xffffff, 0.25); for (let k = 6; k < d - 4; k += 7) pen.fillRect(5, k, w - 12, 1); } },
      crate: { side: (w, h) => pen => { inkBox(pen, 0, 0, w, h, 0xf4b200, 0xffd23f, 0xb97a00); for (let k = 5; k < w - 5; k += 6) pen.fillStyle(0x7a5200).fillRect(k, 10, 3, 11); }, top: (w, d) => pen => { inkBox(pen, 0, 0, w, d, 0xf4b200, 0xffd23f, 0xb97a00); pen.fillStyle(0xb97a00); for (let k = 5; k < w - 5; k += 6) pen.fillRect(k, 5, 3, d - 10); } },
      fridge: { side: steel, top: steel },
      range: { side: plain(STEEL_DARK, STEEL, STEEL_DEEP), top: (w, d) => pen => {
        inkBox(pen, 0, 0, w, d, 0x2a2730, 0x4a4654, INK);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const bx = 6 + i * 22, by = 6 + j * 28; pen.fillStyle(INK).fillRect(bx, by, 18, 22).fillStyle(0x4a4654).fillRect(bx + 8, by, 2, 22).fillRect(bx, by + 10, 18, 2); }
      } },
      pallet: { side: (w, h) => pen => { inkBox(pen, 0, 0, w, 4, wood, 0xd3a66c, 0x8f6a3c); pen.fillStyle(0x07050f).fillRect(0, 4, w, 4); inkBox(pen, 0, h - 4, w, 4, 0xa67a46, wood, 0x6b4a26); }, top: (w, d) => pen => { pen.fillStyle(INK).fillRect(0, 0, w, d); for (let k = 0; k < d; k += 13) inkBox(pen, 0, k, w, 11, wood, 0xd3a66c, 0x8f6a3c); } },
      sacks: { side: stack(3, 21, 0xcdb98b, 0xe6d7ae, 0xa89466), top: plain(0xd8c698, 0xe6d7ae, 0xa89466) },
      freezer: { side: plain(0xdfe3ea, 0xffffff, 0xaeb7c4), top: plain(0xd4dce6, 0xf2f5f9, 0x8f9bb0) },
    };
    THINGS.forEach(t => {
      const name = t.shelf ? "shelf" + t.w : t.kind as string, d = DEEP[t.shelf ? "shelf" : name], look = t.shelf ? { side: steel, top: plain(0xccd3dc, STEEL_LIGHT, STEEL_DARK) } : LOOK[name];
      face(name + "_front", t.w, t.h, pen => { if (t.kind !== "sacks") pen.fillStyle(INK).fillRect(t.x, t.y ?? GROUND - t.h, t.w, t.h); paintThing(pen, t); }, t.x, t.y ?? GROUND - t.h);
      face(name + "_side", d, t.h, look.side(d, t.h));
      face(name + "_top", t.w, d, look.top(t.w, d));
    });

    // The walk-in fridges at both ends. (Painted from their top, which is above the screen, so y here is "up from the floor".)
    const ew = FRIDGE_W, eh = GROUND + 140, at = (v: number) => v + 140;
    face("end_front", ew, eh, pen => {
      inkBox(pen, 0, 0, ew, eh, 0x9aa3ad, 0xc9d3de, 0x6c7680);
      pen.fillStyle(0xffffff, 0.22).fillRect(1, 1, 5, eh - 2).fillStyle(0x000000, 0.18).fillRect(ew - 8, 1, 7, eh - 2);
      inkBox(pen, 14, at(24), ew - 28, 140, 0x8690a0, 0xaeb7c4, 0x5a6478);
      for (let k = 38; k < 156; k += 14) pen.fillStyle(0x4a4f5a).fillRect(26, at(k), ew - 52, 5);
      pen.fillStyle(0x14121a).fillRect(22, at(174), ew - 44, 26).fillStyle(0xf4b200);
      for (let k = 0; k < 3; k++) pen.fillRect(24 + k * 26, at(176), 13, 22);
      inkBox(pen, 14, at(208), ew - 28, 72, 0x8690a0, 0xaeb7c4, 0x5a6478);
      pen.fillStyle(0x4a4f5a).fillRect(ew / 2 - 3, at(218), 6, 46).fillRect(1, eh - 9, ew - 2, 8);
      pen.fillStyle(0x6c7680);
      for (let k = 10; k < eh - 14; k += 40) pen.fillRect(6, k, 4, 4).fillRect(ew - 10, k, 4, 4);
    });
    face("end_side", 130, eh, pen => { inkBox(pen, 0, 0, 130, eh, 0x8a939e, 0xaeb7c4, 0x5a6478); pen.fillStyle(0x6c7680); for (let k = 10; k < eh - 14; k += 40) pen.fillRect(6, k, 4, 4).fillRect(120, k, 4, 4); pen.fillRect(64, 0, 2, eh); });
    face("end_top", 8, 8, steel(8, 8));

    // The fryer.
    face("fryer_front", 100, 58, pen => {
      inkBox(pen, 0, 0, 100, 58, STEEL, STEEL_LIGHT, STEEL_DARK);
      pen.fillStyle(INK).fillRect(1, 5, 98, 1).fillRect(49, 6, 1, 45).fillStyle(STEEL_DEEP).fillRect(41, 12, 3, 16).fillRect(55, 12, 3, 16);
      pen.fillStyle(0xffffff, 0.22).fillRect(1, 6, 2, 45).fillStyle(0x3d4558).fillRect(1, 51, 98, 6);
    });
    face("fryer_side", 62, 58, steel(62, 58));
    face("fryer_top", 100, 62, pen => {
      inkBox(pen, 0, 0, 100, 62, 0xccd3dc, STEEL_LIGHT, STEEL_DARK);
      [8, 56].forEach(k => { pen.fillStyle(0x2a2118).fillRect(k, 10, 36, 44).fillStyle(0xc98a1e).fillRect(k + 2, 12, 32, 40).fillStyle(0xf2b63a).fillRect(k + 5, 18, 8, 2).fillRect(k + 20, 34, 9, 2).fillRect(k + 9, 45, 6, 2); });
    });
    face("splash_front", 84, 58, pen => {
      inkBox(pen, 0, 0, 84, 58, STEEL_DARK, STEEL, STEEL_DEEP);
      pen.fillStyle(INK).fillRect(6, 10, 30, 14).fillStyle(0x1f1838).fillRect(7, 11, 28, 12).fillStyle(0xe8322a).fillRect(10, 14, 4, 4).fillStyle(0x6fcf4a).fillRect(18, 14, 4, 4).fillStyle(0xf4b200).fillRect(26, 14, 6, 2).fillRect(26, 18, 4, 2);
      pen.fillStyle(INK).fillRect(48, 12, 9, 9).fillRect(62, 12, 9, 9).fillStyle(STEEL_LIGHT).fillRect(49, 13, 7, 7).fillRect(63, 13, 7, 7).fillStyle(INK).fillRect(52, 13, 1, 4).fillRect(67, 16, 3, 1);
    });
    face("splash_side", 8, 58, steel(8, 58)); face("splash_top", 84, 8, steel(84, 8));
    face("sign_front", 48, 20, pen => {
      inkBox(pen, 0, 0, 48, 20, 0xcf0000, 0xe8564a, 0x7a0000);
      ctx.fillStyle = "#ffd23f"; ctx.font = '12px "Press Start 2P"'; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText("FRY", 25, 5);
    });
    face("sign_side", 6, 20, plain(0x7a0000)(6, 20)); face("sign_top", 48, 6, plain(0xe8564a)(48, 6));
    const stones = (w: number) => (pen: Pen) => {
      pen.fillStyle(INK).fillRect(0, 0, w, 30);
      for (let r = 0; r < 3; r++) for (let k = r % 2 ? 1 : -6; k < w - 1; k += 14) { const a = Math.max(1, k), b = Math.min(k + 13, w - 1); pen.fillStyle(0x8e7586).fillRect(a, r * 10 + 1, b - a, 9).fillStyle(0xb99fa9).fillRect(a, r * 10 + 1, b - a, 1).fillStyle(0x795f74).fillRect(a, r * 10 + 8, b - a, 1); }
    };
    face("base_front", 136, 30, stones(136)); face("base_side", 54, 30, stones(54)); face("base_top", 136, 54, plain(0xa58b9b, 0xb99fa9, 0x795f74)(136, 54));
  }
}
