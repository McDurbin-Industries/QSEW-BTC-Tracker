// Every sound Fries Guy makes: his feet, his sauce, his tongs, his bruises and his oil drum.
// All of it is worked out in code with the tools in synth.ts. Phone speakers play almost nothing below 300 Hz,
// so every thud here also has a "knock" higher up that a phone can really play.
import { SR, Track, type NoiseOpts, type Pitch, type SoundDef } from "./synth";

/** The same workbench as Track, with a quicker way to make plain steady hiss (same result, several times less work), so the game starts sooner. */
class Kit extends Track {
  override noise(o: NoiseOpts): this {
    if (typeof o.band !== "number" || o.low !== undefined || o.high !== undefined) return super.noise(o);
    const from = Math.round((o.at ?? 0) * SR), n = Math.min(Math.round(o.dur * SR), this.d.length - from), q = o.q ?? 3;
    const g = Math.tan((Math.PI * o.band) / SR), a1 = 1 / (1 + g * (g + 1 / q)), a2 = g * a1, a3 = g * a2, vol = ((o.vol ?? 1) * Math.sqrt(q)) / q;
    const rise = Math.min(o.env?.a ?? 0.003, o.dur) * SR, stay = rise + (o.env?.hold ?? 0) * SR, fade = Math.max(1, o.dur * SR - stay), curve = o.env?.curve ?? 2;
    const wob = o.trem ? (2 * Math.PI * o.trem.hz) / SR : 0, deep = o.trem ? o.trem.depth / 2 : 0;
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const v3 = this.rnd() * 2 - 1 - b, band = a1 * a + a2 * v3, low = b + a2 * a + a3 * v3;
      a = 2 * band - a; b = 2 * low - b;
      const left = 1 - (i - stay) / fade;
      const size = i < rise ? i / rise : i < stay ? 1 : left <= 0 ? 0 : curve === 2 ? left * left : Math.pow(left, curve);
      this.d[from + i] += band * vol * size * (deep ? 1 - deep - deep * Math.sin(wob * i) : 1);
    }
    return this;
  }
}

/** Lays one finished piece on top of another. */
function lay(onto: Kit, piece: Kit, vol = 1, at = 0): Kit {
  const from = Math.round(at * SR), a = onto.d, b = piece.d;
  for (let i = 0; i < b.length && from + i < a.length; i++) a[from + i] += b[i] * vol;
  return onto;
}

/** A cartoon throat: a buzz pushed through a few "mouth shapes" (pitch of the strip, how narrow, how loud). */
function throat(seconds: number, f: Pitch, mouth: [f: Pitch, q: number, vol: number][], a = 0.012, hold = 0.06, rough = 0.25): Kit {
  const buzz = new Kit(seconds, 5).tone({ f, dur: seconds, wave: "saw", env: { a, hold, curve: 1.6 }, vib: { hz: 31, depth: 0.03 * rough * 4 }, trem: { hz: 47, depth: rough } });
  const out = new Kit(seconds);
  for (const [at, q, vol] of mouth) {
    const strip = new Kit(seconds); strip.d.set(buzz.d);
    lay(out, strip.filter("band", at, q), vol);
  }
  return out;
}

/** Bubbles: tiny round blips that each slide up, scattered between two times. */
function bubbles(t: Kit, n: number, from: number, to: number, lo: number, hi: number, vol: number): Kit {
  for (let i = 0; i < n; i++) {
    const f = t.between(lo, hi), len = t.between(0.03, 0.06);
    t.tone({ f: [f, f * t.between(1.5, 2.1)], at: from + (to - from) * (i + t.rnd() * 0.8) / n, dur: len, vol: vol * t.between(0.5, 1), env: { a: 0.006, curve: 1.5 } });
  }
  return t;
}

/** Something struck and left to ring: each part is [pitch, how loud, seconds until it has died away]. Fades the way real metal and wood do. */
function struck(t: Kit, at: number, vol: number, parts: [f: number, vol: number, secs: number][]): Kit {
  const from = Math.round(at * SR);
  for (const [f, v, secs] of parts) {
    const w = (2 * Math.PI * f) / SR, r = Math.pow(0.001, 1 / (secs * SR)), c = 2 * r * Math.cos(w), rr = r * r;
    let y1 = 0, y = Math.sin(w) * v * vol; // each step is worked out from the last two, which is much quicker than a sine
    for (let i = from + 1, end = Math.min(t.d.length, from + Math.round(secs * SR)); i < end; i++) { t.d[i] += y; const next = c * y - rr * y1; y1 = y; y = next; }
  }
  return t;
}

/** An empty steel oil drum: a hollow low note, uneven rings above it. size: 1 is a full boom, higher is lighter. secs: how long it rings. */
const drum = (t: Kit, at: number, vol: number, size: number, secs: number): Kit => struck(t, at, vol, [
  [236 * size, 0.35, secs], [372 * size, 0.7, secs], [441 * size, 0.7, secs * 0.9], [688 * size, 0.6, secs * 0.75],
  [1013 * size, 0.45, secs * 0.6], [1490 * size, 0.3, secs * 0.45], [2170 * size, 0.18, secs * 0.3]]);

export const playerSounds = {
  // One shoe on a stone slab: a soft dull tap with a little grit.
  step: {
    make: (v) => {
      const t = new Kit(0.07, v + 11), p = [1, 0.88, 1.1, 0.95][v];
      return t.tone({ f: [560 * p, 330 * p], dur: 0.03, vol: 0.3, env: { a: 0.002 } })
        .noise({ dur: 0.045, vol: 1.2, band: 850 * p, q: 0.9, env: { a: 0.002, curve: 2.5 } })
        .noise({ at: 0.014, dur: 0.054, vol: 0.3, band: 2100 * p, q: 1, env: { a: 0.01, curve: 1.8 } }).done();
    }, vol: 0.22, variants: 4, gap: 90,
  },
  // Rubber sole squeaking and scraping as he turns round.
  skid: {
    make: (v) => {
      const t = new Kit(0.19, v + 21), p = [1, 1.14][v];
      return t.tone({ f: (k) => p * (980 + 420 * Math.sin(k * 2.6)), dur: 0.17, wave: "saw", vol: 0.4, env: { a: 0.02, hold: 0.05, curve: 1.6 }, vib: { hz: 63, depth: 0.05 }, trem: { hz: 63, depth: 0.7 } })
        .noise({ dur: 0.18, vol: 0.9, band: 1800 * p, q: 2.2, env: { a: 0.015, hold: 0.04, curve: 1.6 } }).done();
    }, vol: 0.34, variants: 2, gap: 200,
  },
  // Leather jacket and carton rustling as he drops into a crouch.
  duck: {
    make: (v) => {
      const t = new Kit(0.13, v + 31), p = [1, 0.88][v];
      return t.noise({ dur: 0.07, vol: 0.8, band: [2600 * p, 1300 * p], q: 1, env: { a: 0.018, curve: 1.6 } })
        .noise({ at: 0.05, dur: 0.075, vol: 1, band: [1500 * p, 650 * p], q: 1.2, env: { a: 0.014, curve: 1.8 } })
        .tone({ at: 0.055, f: [420 * p, 300 * p], dur: 0.06, vol: 0.2, env: { a: 0.01 } }).done();
    }, vol: 0.19, variants: 2,
  },
  // A soft breath of air as the view slides to look ahead.
  peek: {
    make: () => new Kit(0.26, 41)
      .noise({ dur: 0.25, band: (k) => 700 + 1100 * Math.sin(k * Math.PI * 0.6), q: 3, env: { a: 0.11, curve: 1.6 } }).done(),
    vol: 0.14,
  },
  // One small bright tick: the big jump is ready.
  chargeFull: {
    make: () => new Kit(0.1, 51)
      .tone({ f: 2350, dur: 0.095, vol: 0.8, env: { a: 0.001, curve: 3 } })
      .tone({ f: 3710, dur: 0.05, vol: 0.35, env: { a: 0.001, curve: 3 } })
      .noise({ dur: 0.012, vol: 0.5, band: 3000, q: 1.5, env: { a: 0.001 } }).done(),
    vol: 0.2,
  },
  // Springy leap: a boing that slides up and wobbles, with a scuff as the shoes leave.
  jump: {
    make: (v) => {
      const t = new Kit(0.21, v + 61), p = [1, 1.07, 0.94][v];
      return t.tone({ f: (k) => p * (330 + 560 * Math.pow(k, 0.7)), dur: 0.2, wave: "triangle", env: { a: 0.006, hold: 0.04, curve: 1.5 }, vib: { hz: 27, depth: 0.07 } })
        .noise({ dur: 0.05, vol: 0.6, band: [1000, 2000], q: 1.2, env: { a: 0.002 } }).done();
    }, vol: 0.21, variants: 3,
  },
  // Energy drink: the can cracks open, fizzes, and kicks him up a second time.
  airJump: {
    make: (v) => {
      const t = new Kit(0.32, v + 71), p = [1, 1.08][v];
      t.noise({ dur: 0.02, vol: 1.3, band: 2600 * p, q: 2, env: { a: 0.001, curve: 2 } })
        .ring({ f: 1750 * p, dur: 0.05, vol: 0.5 })
        .noise({ at: 0.02, dur: 0.29, vol: 0.75, band: 3300, q: 1.3, env: { a: 0.02, hold: 0.05, curve: 1.6 }, trem: { hz: 90, depth: 0.5 } })
        .tone({ at: 0.055, f: (k) => p * (440 + 850 * Math.pow(k, 0.7)), dur: 0.2, wave: "triangle", vol: 0.9, env: { a: 0.006, hold: 0.04, curve: 1.6 } });
      return t.done();
    }, vol: 0.25, variants: 2,
  },
  // Two shoes hitting stone, one just after the other.
  land: {
    make: (v) => {
      const t = new Kit(0.13, v + 81), p = [1, 0.92, 1.07][v], gap = [0.03, 0.036, 0.026][v];
      for (const [at, vol] of [[0, 1], [gap, 0.8]]) t
        .tone({ at, f: [600 * p, 250 * p], dur: 0.05, vol: vol * 0.65, env: { a: 0.002 } })
        .noise({ at, dur: 0.05, vol: vol * 1.5, band: 950 * p, q: 0.9, env: { a: 0.001, curve: 2.2 } });
      return t.noise({ at: 0.04, dur: 0.088, vol: 0.3, band: 1900, q: 1, env: { a: 0.012, curve: 1.6 } }).done();
    }, vol: 0.37, variants: 3, gap: 80,
  },
  // Ketchup bottle: a wet, slightly rude little raspberry.
  squirt: {
    make: (v) => {
      const t = new Kit(0.135, v + 91), p = [1, 1.12, 0.9, 1.05][v];
      return t.tone({ f: [205 * p, 122 * p], dur: 0.125, wave: "saw", vol: 0.8, env: { a: 0.006, hold: 0.04, curve: 1.3 }, vib: { hz: 38 + v * 5, depth: 0.18 } })
        .noise({ dur: 0.125, vol: 1, band: 1300 * p, q: 1.2, env: { a: 0.004, hold: 0.04, curve: 1.6 }, trem: { hz: 68 + v * 6, depth: 0.8 } })
        .filter("band", [700 * p, 1500 * p], 1.6).drive(3)
        .tone({ at: 0.09, f: [650 * p, 1250 * p], dur: 0.042, vol: 0.4, env: { a: 0.006, curve: 1.5 } }).done();
    }, vol: 0.26, variants: 4,
  },
  // Hot sauce: a hard, sharp, high-pressure hiss.
  jet: {
    make: (v) => {
      const t = new Kit(0.14, v + 101), p = [1, 1.09, 0.93, 1.04][v];
      return t.noise({ dur: 0.135, vol: 1, band: [3600 * p, 2100 * p], q: 2.2, env: { a: 0.001, hold: 0.03, curve: 1.6 } })
        .tone({ f: [1700 * p, 520 * p], dur: 0.07, wave: "saw", vol: 0.6, env: { a: 0.001, curve: 2 } })
        .noise({ dur: 0.05, vol: 0.8, band: 1300 * p, q: 1, env: { a: 0.001, curve: 2.5 } })
        .drive(1.4).done();
    }, vol: 0.26, variants: 4,
  },
  // A blob of ketchup slapping a wall, then a little slither.
  splat: {
    make: (v) => {
      const t = new Kit(0.13, v + 111), p = [1, 0.9, 1.12][v];
      t.noise({ dur: 0.055, vol: 1.9, band: [2100 * p, 750 * p], q: 0.9, env: { a: 0.001, curve: 2 } })
        .tone({ f: [560 * p, 300 * p], dur: 0.04, vol: 0.5, env: { a: 0.001 } })
        .noise({ at: 0.03, dur: 0.098, vol: 0.9, band: [900 * p, 1700 * p], q: 2.5, env: { a: 0.015, curve: 1.3 }, trem: { hz: 55, depth: 0.85 } });
      return bubbles(t, 2, 0.04, 0.09, 600 * p, 900 * p, 0.35).done();
    }, vol: 0.45, variants: 3,
  },
  // A potato in the hand: an earthy knock, then a satisfying pop.
  grab: {
    make: (v) => {
      const t = new Kit(0.145, v + 121), p = [1, 1.05, 0.95][v];
      return t.tone({ f: [480 * p, 330 * p], dur: 0.045, vol: 0.7, env: { a: 0.001, curve: 2.2 } })
        .noise({ dur: 0.03, vol: 0.7, band: 800 * p, q: 1.5, env: { a: 0.001, curve: 2.5 } })
        .tone({ at: 0.042, f: (k) => p * (520 + 1000 * k * k), dur: 0.075, vol: 1, env: { a: 0.004, hold: 0.035, curve: 1.4 } })
        .noise({ at: 0.095, dur: 0.012, vol: 0.35, band: 2200, q: 1, env: { a: 0.001 } }).done();
    }, vol: 0.18, variants: 3,
  },
  // Metal tongs snapping twice: clack-clack.
  tongs: {
    make: (v) => {
      const t = new Kit(0.15, v + 131), p = [1, 1.07][v];
      for (const [at, vol, q] of [[0, 0.8, 1], [0.062, 1, 1.12]]) struck(t, at, vol, [[1180, 0.4, 0.1], [1930, 0.45, 0.09], [2760, 0.4, 0.075], [3900, 0.25, 0.05]].map(([f, a, s]) => [f * p * q, a, s]))
        .noise({ at, dur: 0.02, vol: 1.1 * vol, band: 2100 * p * q, q: 1.2, env: { a: 0.001 } });
      return t.drive(1.8).done();
    }, vol: 0.42, variants: 2,
  },
  // The hidden tool: a scrape of metal, then a long shivering shimmer.
  foundTongs: {
    make: () => {
      const t = new Kit(0.72, 141);
      t.noise({ dur: 0.1, vol: 0.6, band: [1800, 4000], q: 2.5, env: { a: 0.03 } });
      // Pairs of nearly equal pitches beat against each other, which is what makes it shiver.
      const pairs: [number, number, number][] = [[1310, 0.3, 1], [1321, 0.3, 1], [2087, 0.25, 0.9], [2101, 0.25, 0.9], [2893, 0.16, 0.8], [2911, 0.16, 0.8], [3790, 0.09, 0.6], [3813, 0.09, 0.6], [4655, 0.05, 0.5]];
      pairs.forEach((part, i) => struck(t, 0.03 + (i >> 1) * 0.028, 1, [part]));
      return t.echo(0.07, 0.25).done();
    }, vol: 0.38,
  },
  // Fries Guy takes a hit: a thump and a gruff "oof".
  hurt: {
    make: (v) => {
      const t = new Kit(0.31, v + 151), p = [1, 1.12, 0.9][v], open = [1100, 1250, 980][v];
      lay(t, throat(0.29, [215 * p, 105 * p], [[[640 * p, 430], 4, 1], [[open, 760], 5, 1.3]], 0.035, 0.08, 0.3).drive(2.5), 0.8, 0.018);
      return t.tone({ f: [600, 190], dur: 0.08, vol: 0.7, env: { a: 0.001 } })
        .noise({ dur: 0.04, vol: 0.8, band: 1000, q: 1, env: { a: 0.001, curve: 2.4 } })
        .noise({ at: 0.13, dur: 0.17, vol: 0.3, band: 1250, q: 1.2, env: { a: 0.06, curve: 1.5 } }).done();
    }, vol: 0.44, variants: 3,
  },
  // Hot grease on bare fries: a sizzle and a high "yipe".
  burnt: {
    make: (v) => {
      const t = new Kit(0.36, v + 161), p = [1, 1.12][v];
      t.noise({ dur: 0.35, vol: 1.1, band: 3300, q: 1, env: { a: 0.002, hold: 0.07, curve: 1.5 }, trem: { hz: 71, depth: 0.7 } });
      for (let i = 0; i < 9; i++) t.noise({ at: 0.01 + i * 0.032 + t.rnd() * 0.02, dur: 0.008, vol: 0.9 * (1 - i / 12), band: t.between(2200, 4200), q: 2, env: { a: 0.001 } });
      const yelp = (k: number) => p * (430 + 560 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.86));
      return lay(t, throat(0.25, yelp, [[950, 3, 1], [2100, 4, 1]], 0.012, 0.09, 0.12).drive(2), 0.75, 0.07).done();
    }, vol: 0.4, variants: 2,
  },
  // Grease on the oven mitts: a soft pat and a tiny fizz. No harm done.
  mitts: {
    make: (v) => {
      const t = new Kit(0.16, v + 171), p = [1, 0.92][v];
      return t.tone({ f: [520 * p, 350 * p], dur: 0.055, vol: 0.45, env: { a: 0.004 } })
        .noise({ dur: 0.06, vol: 1, band: 800 * p, q: 1, env: { a: 0.005 } })
        .noise({ at: 0.035, dur: 0.12, vol: 0.55, band: 3000, q: 1.2, env: { a: 0.012, curve: 1.5 }, trem: { hz: 80, depth: 0.7 } }).done();
    }, vol: 0.34, variants: 2,
  },
  // The cartoon whistle of somebody falling a long way.
  fall: {
    make: () => new Kit(0.57, 181)
      .tone({ f: [1900, 480], dur: 0.56, env: { a: 0.03, hold: 0.3, curve: 1.3 }, vib: { hz: 11, depth: 0.018 } })
      .noise({ dur: 0.56, vol: 0.28, band: [2000, 600], q: 4, env: { a: 0.05, hold: 0.25 } }).done(),
    vol: 0.28,
  },
  // Into the old fryer grease: a thick, heavy gloop, then bubbles.
  plunge: {
    make: (v) => {
      const t = new Kit(0.62, v + 191), p = [1, 0.92][v];
      t.noise({ dur: 0.24, vol: 1.7, band: [1700 * p, 550 * p], q: 0.9, env: { a: 0.004, hold: 0.03 } })
        .tone({ f: [680 * p, 260 * p], dur: 0.11, vol: 0.7, env: { a: 0.002 } })
        .tone({ at: 0.11, f: (k) => p * (360 + 480 * k * k), dur: 0.13, vol: 0.9, env: { a: 0.02, hold: 0.05 } })
        .noise({ at: 0.16, dur: 0.4, vol: 0.5, band: 750 * p, q: 2, env: { a: 0.05 }, trem: { hz: 19, depth: 0.8 } });
      return bubbles(t, 7, 0.24, 0.56, 450 * p, 820 * p, 0.6).done();
    }, vol: 0.4, variants: 2,
  },
  // Down an open cellar hatch: wood clatters, then a dull thud with an echo.
  cellar: {
    make: (v) => {
      const t = new Kit(0.64, v + 201), p = [1, 0.93][v];
      [0, 0.055, 0.1, 0.17].forEach((at, i) => {
        const f = p * [620, 780, 540, 690][i], vol = [1, 0.7, 0.8, 0.5][i];
        struck(t, at, vol, [[f, 0.6, 0.09], [f * 2.42, 0.4, 0.06], [f * 4.1, 0.2, 0.04]]).noise({ at, dur: 0.02, vol: vol * 0.8, band: f * 2.2, q: 1.5, env: { a: 0.001 } });
      });
      return t.tone({ at: 0.24, f: [540 * p, 240 * p], dur: 0.14, vol: 0.9, env: { a: 0.002 } })
        .noise({ at: 0.24, dur: 0.11, vol: 1.7, band: [900 * p, 520 * p], q: 1, env: { a: 0.002 } })
        .echo(0.11, 0.38).done();
    }, vol: 0.5, variants: 2,
  },
  // Back at the last safe spot: a quick swoosh in and a pop.
  back: {
    make: () => new Kit(0.26, 211)
      .noise({ dur: 0.15, vol: 0.6, band: [600, 2600], q: 2, env: { a: 0.11, curve: 1.5 } })
      .tone({ at: 0.145, f: [620, 1500], dur: 0.06, vol: 1, env: { a: 0.002, hold: 0.02 } })
      .tone({ at: 0.15, f: 1240, dur: 0.1, vol: 0.25, env: { a: 0.004, curve: 2.5 } }).done(),
    vol: 0.24,
  },
  // Both feet on an empty steel oil drum: a hollow boom that rings.
  drumOn: {
    make: (v) => {
      const t = new Kit(0.42, v + 221), p = [1, 0.94][v];
      return drum(t, 0, 0.5, p, 0.85)
        .noise({ dur: 0.05, vol: 1.1, band: 900 * p, q: 1, env: { a: 0.001, curve: 2.4 } })
        .noise({ dur: 0.36, vol: 0.7, band: 480 * p, q: 5, env: { a: 0.006, hold: 0.04, curve: 1.6 } }).done();
    }, vol: 0.5, variants: 2,
  },
  // Kicking the drum up into the air: a clank, then a hollow whoop as it spins.
  drumFlip: {
    make: (v) => {
      const t = new Kit(0.42, v + 231), p = [1, 1.08][v], whoop = (k: number) => p * (400 + 600 * Math.sin(k * 2.4));
      return drum(t, 0, 0.45, 1.45 * p, 0.55)
        .noise({ dur: 0.025, vol: 1.1, band: 1500 * p, q: 1.2, env: { a: 0.001 } })
        .tone({ at: 0.03, f: whoop, dur: 0.37, vol: 0.55, env: { a: 0.05, hold: 0.1, curve: 1.4 }, trem: { hz: 13, depth: 0.6 } })
        .noise({ at: 0.03, dur: 0.37, vol: 0.6, band: whoop, q: 3, env: { a: 0.08, hold: 0.05, curve: 1.5 }, trem: { hz: 13, depth: 0.6 } }).done();
    }, vol: 0.52, variants: 2,
  },
  // The drum coming down on stone: a hollow clunk with a small second bounce.
  drumLand: {
    make: (v) => {
      const t = new Kit(0.32, v + 241), p = [1, 0.93][v];
      for (const [at, vol] of [[0, 1], [0.12, 0.45]]) drum(t, at, 0.5 * vol, 1.12 * p, 0.24)
        .tone({ at, f: [640 * p, 400 * p], dur: 0.06, vol: 0.5 * vol, env: { a: 0.001 } })
        .noise({ at, dur: 0.05, vol: 1.3 * vol, band: 850 * p, q: 1, env: { a: 0.001, curve: 2.2 } });
      return t.done();
    }, vol: 0.6, variants: 2, gap: 120,
  },
  // Hopping off the drum: a light clank and a small springy hop.
  drumOff: {
    make: (v) => {
      const t = new Kit(0.26, v + 251), p = [1, 1.07][v];
      return drum(t, 0, 0.5, 1.7 * p, 0.32)
        .noise({ dur: 0.025, vol: 0.9, band: 1800 * p, q: 1.2, env: { a: 0.001 } })
        .tone({ at: 0.04, f: [430 * p, 920 * p], dur: 0.18, wave: "triangle", vol: 0.42, env: { a: 0.015, hold: 0.04, curve: 1.5 } }).done();
    }, vol: 0.57, variants: 2,
  },
  // The drum running into something solid: a dull, choked clang.
  drumBump: {
    make: (v) => {
      const t = new Kit(0.25, v + 261), p = [1, 0.92][v];
      return struck(t, 0, 0.6, [[262 * p, 0.3, 0.2], [418 * p, 0.8, 0.24], [505 * p, 0.7, 0.2], [742 * p, 0.6, 0.16], [1120 * p, 0.35, 0.1]])
        .noise({ dur: 0.08, vol: 1.3, band: [850 * p, 550 * p], q: 1, env: { a: 0.001 } }).drive(1.4).done();
    }, vol: 0.46, variants: 2, gap: 250,
  },
  // Winding up for a big jump: a tight, straining creak that goes round and round.
  charge: {
    make: () => {
      const on = { a: 0, hold: 1 };
      // The tones fit the loop exactly (so they need no melting); only the breathy part has its ends melted together.
      const breath = new Kit(0.68, 271).noise({ dur: 0.68, vol: 1, band: 1300, q: 4, env: on, trem: { hz: 15, depth: 0.8 } });
      const t = new Kit(0.6).tone({ f: 420, dur: 0.6, wave: "triangle", vol: 0.8, env: on, vib: { hz: 15, depth: 0.03 }, trem: { hz: 15, depth: 0.5 } })
        .tone({ f: 840, dur: 0.6, wave: "saw", vol: 0.16, env: on, vib: { hz: 15, depth: 0.03 }, trem: { hz: 30, depth: 0.7 } });
      return lay(t, { d: breath.loop(0.08, 0.35) } as Kit).loop(0);
    }, vol: 0.11, loop: true,
  },
  // An empty steel drum rolling over stone slabs: a hollow rumble with a clunk at every joint.
  roll: {
    make: () => {
      const t = new Kit(0.88, 281), on = { a: 0, hold: 1 };
      t.noise({ dur: 0.88, vol: 0.75, band: 480, q: 3, env: on, trem: { hz: 10, depth: 0.5 } })
        .noise({ dur: 0.88, vol: 0.4, band: 1010, q: 4, env: on, trem: { hz: 15, depth: 0.5 } });
      [0.1, 0.3, 0.5, 0.7].forEach((at, i) => {
        const vol = [1, 0.7, 0.9, 0.65][i], size = [1, 1.05, 0.97, 1.03][i];
        drum(t, at, 0.5 * vol, size, 0.22).noise({ at, dur: 0.03, vol: 1.1 * vol, band: 1100, q: 1, env: { a: 0.002 } });
      });
      return t.drive(1.2).loop(0.08);
    }, vol: 0.26, loop: true,
  },
  // A blowtorch: a steady, throaty roar of gas.
  torch: {
    make: () => {
      const on = { a: 0, hold: 1 };
      return new Kit(0.8, 292)
        .noise({ dur: 0.8, vol: 1, band: 620, q: 1, env: on, trem: { hz: 20, depth: 0.35 } })
        .noise({ dur: 0.8, vol: 0.45, band: 1700, q: 1.3, env: on })
        .drive(1.4).loop(0.1);
    }, vol: 0.27, loop: true,
  },
} satisfies Record<string, SoundDef>;
