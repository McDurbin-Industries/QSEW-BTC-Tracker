// The noises of the vermin: roaches (dry, brittle, wet inside), flies (buzz) and rats (squeaks and claws),
// plus the hot grease that drips from the pipes. All worked out as numbers with the toolkit in synth.ts.
import { SR, Track, type SoundDef } from "./synth";

// ---- Building blocks shared by several sounds ----

/** One tiny dry tap, such as a claw or a leg on stone. */
function tick(t: Track, at: number, vol: number, f: number, dur = 0.007, q = 2) {
  t.noise({ at, dur, vol, band: f, q, env: { a: 0.0006, curve: 3 } });
}

/** Shell breaking: a crowd of brittle snaps, thick at first and thinning out. */
function crunch(t: Track, at: number, dur: number, n: number, vol: number, lo = 900, hi = 4200) {
  for (let i = 0; i < n; i++) {
    const k = Math.pow((i + t.rnd() * 0.8) / n, 1.5);
    tick(t, at + k * dur, vol * (1 - 0.65 * k) * t.between(0.5, 1), t.between(lo, hi), t.between(0.005, 0.014), 1.6);
  }
}

/** Something wet being squeezed: gurgling noise that opens and shuts, with a few bubbles in it. */
function squish(t: Track, at: number, dur: number, vol: number, f = 1) {
  t.noise({ at, dur, vol: vol * 1.7, q: 4, env: { a: dur * 0.2, curve: 1.6 }, trem: { hz: t.between(26, 36), depth: 0.75 },
    band: k => f * (650 + 1100 * Math.sin(Math.PI * Math.min(1, k * 1.25))) });
  for (let i = 0; i < 4; i++) {
    const b = f * t.between(420, 900);
    t.tone({ at: at + dur * 0.8 * t.rnd(), dur: t.between(0.014, 0.034), vol: vol * t.between(0.12, 0.34), f: [b, b * t.between(1.4, 2.3)], env: { a: 0.004, curve: 1.5 } });
  }
}

/** One squeak: the pitch jumps from f0 up to f1 and falls to f2. Breath and overtones keep it animal, not electronic. */
function squeak(t: Track, at: number, dur: number, vol: number, f0: number, f1: number, f2: number, rough = 0.2) {
  const up = 0.3, f = (k: number) => {
    if (k < up) { const u = k / up; return f0 + (f1 - f0) * u * (2 - u); }
    const u = (k - up) / (1 - up); return f1 + (f2 - f1) * u * (0.6 + 0.4 * u);
  };
  const env = { a: Math.min(0.012, dur * 0.2), hold: dur * 0.35, curve: 1.4 }, vib = { hz: t.between(38, 52), depth: 0.025 }, trem = { hz: t.between(75, 95), depth: rough };
  t.tone({ at, dur, vol: vol * 0.75, f, env, vib, trem, wave: "triangle" });
  t.tone({ at, dur, vol: vol * 0.3, f, env, vib, trem, wave: "saw" });
  t.noise({ at, dur: dur * 0.35, vol: vol * 0.35, band: f1, q: 2, env });
}

/** The raw sound of fly wings: one thin, reedy, slightly unsteady buzz. */
function wings(t: Track, at: number, dur: number, vol: number, f: (k: number) => number, env: { a?: number; hold?: number; curve?: number }, wob = 0.03) {
  t.tone({ at, dur, vol, wave: "square", duty: 0.13, f, env, vib: { hz: 27, depth: wob } });
}

/** Evens out the join of a steady hum whose waves already line up from end to start, which loop() would otherwise make louder. */
function evenJoin(t: Track, fade: number) {
  const g = Math.round(fade * SR), n = t.d.length - g;
  for (let i = 0; i < g; i++) { const k = i / g, c = 1 / (Math.sqrt(k) + Math.sqrt(1 - k)); t.d[i] *= c; t.d[n + i] *= c; }
}

export const pestSounds = {
  // ---- Roaches ----

  // A roach notices you: a dry chittering hiss, like a tiny rattle.
  roachHiss: { variants: 3, vol: 0.34, gap: 700, make: v => {
    const t = new Track(0.25, 11 + v), step = 0.0135 + v * 0.0012;
    t.noise({ dur: 0.21, vol: 0.22, band: [2300 + v * 150, 3200 + v * 150], q: 1.6, env: { a: 0.05, hold: 0.06, curve: 1.6 } });
    for (let at = 0.012, i = 0; at < 0.22; at += step * t.between(0.85, 1.2), i++)
      tick(t, at, 0.9 * Math.sin(Math.PI * Math.min(1, at / 0.23 + 0.12)), (i % 2 ? 3300 : 2400) + v * 180, 0.008, 3);
    return t.done();
  } },

  // A shot cracks its shell: a brittle snap, then an angry little click-click.
  roachHit: { variants: 3, vol: 0.47, make: v => {
    const t = new Track(0.125, 21 + v), p = 1 + (v - 1) * 0.1;
    t.noise({ dur: 0.03, vol: 1.1, band: [3200 * p, 1300 * p], q: 1.1, env: { a: 0.0006, curve: 2.5 } });
    t.ring({ f: 760 * p, dur: 0.04, vol: 0.35, parts: [1, 1.83, 3.1], bright: 0.7 });
    crunch(t, 0.006, 0.035, 5, 0.8, 1500, 4200);
    for (const [at, vol] of [[0.062, 0.75], [0.085 + v * 0.003, 0.6]]) { tick(t, at, vol, 2300 * p, 0.012, 4); t.ring({ f: 1250 * p, at, dur: 0.016, vol: vol * 0.45, parts: [1, 2.3] }); }
    return t.drive(1.4).done();
  } },

  // A roach dies: crunched like a crisp, then a wet squish out of the middle.
  roachDie: { variants: 3, vol: 0.56, make: v => {
    const t = new Track(0.31, 31 + v), p = 1 + (v - 1) * 0.12;
    crunch(t, 0, 0.1, 15, 1.2, 900 * p, 3900);
    t.tone({ dur: 0.07, vol: 0.6, f: [620 * p, 240], env: { a: 0.001 } });
    squish(t, 0.085, 0.21, 1, p);
    return t.drive(1.6).done();
  } },

  // An oil drum rolls over a roach: a big flat crunch, a pop, and juice.
  roachSquash: { variants: 2, vol: 0.4, make: v => {
    const t = new Track(0.36, 41 + v), p = v ? 0.9 : 1;
    t.noise({ dur: 0.07, vol: 1, low: [3000, 700], env: { a: 0.001, curve: 2 } });
    t.tone({ dur: 0.12, vol: 0.7, f: [680 * p, 270], env: { a: 0.001 } });
    crunch(t, 0, 0.13, 22, 1.3, 700, 3600);
    t.tone({ at: 0.128, dur: 0.045, vol: 0.95, f: [430 * p, 1500 * p], env: { a: 0.002, curve: 1.4 } });
    t.noise({ at: 0.165, dur: 0.02, vol: 1.2, band: 1900 * p, q: 1.2, env: { a: 0.0006 } });
    squish(t, 0.165, 0.19, 0.85, 0.8 * p);
    return t.drive(1.8).done();
  } },

  // Lots of little dry legs hurrying over stone: ticks in uneven bunches of six.
  roachRun: { loop: true, vol: 0.52, make: () => {
    const t = new Track(0.71, 51);
    t.noise({ dur: 0.71, vol: 0.035, band: 2800, q: 0.8, env: { a: 0.001, hold: 0.71 } });
    for (let b = 0; b < 7; b++) for (let leg = 0; leg < 6; leg++) {
      const at = 0.014 + b * 0.098 + leg * 0.0085 + (leg > 2 ? 0.009 : 0) + t.between(-0.004, 0.004);
      tick(t, Math.max(0.011, at), (leg % 3 === 0 ? 1 : 0.6) * t.between(0.65, 1), [2000, 2900, 3700, 2400, 3300, 4000][leg] * t.between(0.9, 1.1), 0.006, 2);
    }
    return t.loop(0.01);
  } },

  // ---- Flies ----

  // A fly takes off: the buzz spins up from nothing.
  flyWake: { variants: 2, vol: 0.38, make: v => {
    const t = new Track(0.3, 61 + v), p = v ? 1.1 : 1;
    wings(t, 0, 0.3, 1, k => p * (75 + 175 * Math.min(1, k * 1.4)), { a: 0.16, hold: 0.07, curve: 1.3 });
    return t.filter("high", 560, 1.1).done();
  } },

  // The housefly buzz itself. Every pitch fits a whole number of waves into 0.6 s, so it circles without a bump.
  flyBuzz: { loop: true, vol: 0.34, make: () => {
    const L = 0.6, fade = 0.05, t = new Track(L + fade, 71), dur = L + fade, env = { a: 0.0005, hold: dur };
    t.tone({ dur, vol: 0.55, wave: "saw", f: 190, env, vib: { hz: 5, depth: 0.022 }, trem: { hz: 10 / 3, depth: 0.2 } });
    t.tone({ dur, vol: 0.55, wave: "square", duty: 0.1, f: 116 / L, env, vib: { hz: 7 / L, depth: 0.012 } });
    t.noise({ dur, vol: 0.07, band: 1700, q: 1, env });
    t.filter("high", 620, 1.2).filter("low", 4200);
    evenJoin(t, fade);
    return t.loop(fade);
  } },

  // A fly is shot down: the buzz spirals down, coughs, cuts out, and lands with a tiny splat.
  flyDie: { variants: 3, vol: 0.45, make: v => {
    const t = new Track(0.36, 81 + v), p = 1 + (v - 1) * 0.12;
    wings(t, 0, 0.255, 1, k => p * (300 * Math.pow(0.27, k)) * (1 + 0.13 * k * Math.sin(k * (30 + v * 4))), { a: 0.002, hold: 0.21, curve: 1 }, 0.05);
    t.filter("high", 540, 1.1);
    t.noise({ at: 0.285, dur: 0.05, vol: 0.9, band: [2100 * p, 800 * p], q: 1.5, env: { a: 0.001 } });
    t.tone({ at: 0.287, dur: 0.045, vol: 0.6, f: [500 * p, 1050 * p], env: { a: 0.002 } });
    return t.drive(1.3).done();
  } },

  // ---- Rats ----

  // A rat arrives: one loud, rude, raspy squeal.
  ratIn: { variants: 2, vol: 0.41, make: v => {
    const t = new Track(0.46, 91 + v), p = v ? 0.88 : 1;
    squeak(t, 0, 0.1, 0.8, 1300 * p, 2300 * p, 1800 * p, 0.5);
    squeak(t, 0.105, 0.35, 1, 1500 * p, 3000 * p, 1250 * p, 0.7);
    t.tone({ at: 0.105, dur: 0.33, vol: 0.35, wave: "saw", f: k => p * (750 + 750 * Math.sin(Math.PI * Math.min(1, k * 1.1 + 0.12))), env: { a: 0.02, hold: 0.14 }, vib: { hz: 60, depth: 0.05 } });
    return t.drive(1.8).done();
  } },

  // Rat chatter on the run: two or three quick squeaks.
  ratSqueak: { variants: 4, vol: 0.27, gap: 500, make: v => {
    const t = new Track(0.25, 101 + v), n = v % 2 ? 2 : 3, gap = 0.25 / n;
    for (let i = 0; i < n; i++) { const b = t.between(1550, 1900) * (1 + 0.06 * v); squeak(t, i * gap + t.between(0, 0.01), gap * t.between(0.62, 0.8), t.between(0.75, 1), b, b * t.between(1.7, 2.1), b * t.between(0.7, 0.95)); }
    return t.done();
  } },

  // A rat jumps: a strained upward squeak as its claws scrabble.
  ratHop: { variants: 2, vol: 0.29, gap: 300, make: v => {
    const t = new Track(0.185, 111 + v), p = v ? 1.14 : 1;
    for (let i = 0; i < 6; i++) tick(t, i * 0.013 + t.between(0, 0.005), t.between(0.5, 0.9), t.between(1800, 3800), 0.009);
    squeak(t, 0.045, 0.135, 0.9, 1350 * p, 1800 * p, 3100 * p, 0.35);
    return t.done();
  } },

  // A rat is hurt: one sharp "eek" that drops.
  ratHit: { variants: 3, vol: 0.23, make: v => {
    const t = new Track(0.15, 121 + v), p = 1 + (v - 1) * 0.08;
    t.noise({ dur: 0.02, vol: 0.9, band: 1100, q: 1, env: { a: 0.0006 } });
    squeak(t, 0.006, 0.14, 1, 2300 * p, 3400 * p, 1500 * p, 0.45);
    return t.drive(1.5).done();
  } },

  // A rat dies: a long cartoon squeal falling away, ending in a small puff.
  ratDie: { variants: 3, vol: 0.35, make: v => {
    const t = new Track(0.52, 131 + v), p = 1 + (v - 1) * 0.12, wob = 7 + v;
    const f = (k: number) => p * 3100 * Math.pow(0.2, k * k * 0.55 + k * 0.45) * (1 + 0.07 * Math.sin(k * wob * 6.28));
    const env = { a: 0.008, hold: 0.24, curve: 1.3 };
    t.tone({ dur: 0.41, vol: 0.75, wave: "triangle", f, env, trem: { hz: 80, depth: 0.3 } }).tone({ dur: 0.41, vol: 0.3, wave: "saw", f, env, trem: { hz: 80, depth: 0.5 } });
    t.noise({ dur: 0.15, vol: 0.2, band: 2600 * p, q: 2, env: { a: 0.004 } });
    t.noise({ at: 0.405, dur: 0.11, vol: 1.1, band: [1500 * p, 550 * p], q: 1, env: { a: 0.012, curve: 1.8 } });
    return t.drive(1.2).done();
  } },

  // Rat claws at a gallop: two bounds, each four quick footfalls with claws clicking after each foot.
  ratRun: { loop: true, vol: 0.55, make: () => {
    const t = new Track(0.51, 141);
    t.noise({ dur: 0.51, vol: 0.015, band: 1800, q: 0.8, env: { a: 0.001, hold: 0.51 } });
    for (let b = 0; b < 2; b++) [0, 0.042, 0.105, 0.14].forEach((s, i) => {
      const at = 0.016 + b * 0.25 + s + t.between(0, 0.006), loud = [0.75, 0.9, 0.7, 1][i];
      t.tone({ at, dur: 0.03, vol: loud * 0.2, f: [620 + 60 * i, 360], env: { a: 0.0015, curve: 2.5 } });
      for (let c = 0; c < 3; c++) tick(t, at + c * 0.006 + t.between(0, 0.002), loud * t.between(0.5, 0.95), t.between(1700, 3300), 0.008, 2.5);
    });
    return t.loop(0.01);
  } },

  // ---- Heat and grease ----

  // A pest in the blowtorch: fat crackling in a pan.
  sizzle: { variants: 3, vol: 0.31, gap: 140, make: v => {
    const t = new Track(0.16, 151 + v);
    t.noise({ dur: 0.16, vol: 0.35, band: [2900, 2000], q: 1.2, env: { a: 0.012, hold: 0.05, curve: 1.3 } });
    for (let i = 0; i < 11; i++) tick(t, 0.004 + 0.135 * t.rnd(), Math.pow(t.rnd(), 2) * 1.3 + 0.2, t.between(900, 3600), t.between(0.003, 0.009), 1.5);
    return t.done();
  } },

  // A drop of hot grease lets go of a pipe: "plip".
  drip: { variants: 3, vol: 0.14, make: v => {
    const t = new Track(0.12, 161 + v), p = 1 + (v - 1) * 0.15;
    t.tone({ dur: 0.022, vol: 0.4, f: [1500 * p, 800 * p], env: { a: 0.001 } });
    t.tone({ at: 0.02, dur: 0.095, vol: 1, f: k => p * (780 + 1150 * Math.pow(k, 0.6)), env: { a: 0.002, curve: 3 } });
    return t.done();
  } },

  // The drop hits hot stone: a small tap, then it spits and fizzles out.
  dripLand: { variants: 3, vol: 0.22, make: v => {
    const t = new Track(0.2, 171 + v), p = 1 + (v - 1) * 0.12;
    t.tone({ dur: 0.03, vol: 0.9, f: [950 * p, 480 * p], env: { a: 0.001 } });
    t.noise({ dur: 0.018, vol: 0.6, band: 1500 * p, q: 1, env: { a: 0.0006 } });
    t.noise({ at: 0.018, dur: 0.18, vol: 0.4, band: [2100 * p, 3300 * p], q: 1.4, env: { a: 0.015, curve: 1.8 } });
    for (let i = 0; i < 6; i++) tick(t, 0.03 + 0.13 * t.rnd(), t.between(0.3, 0.8), t.between(1800, 4500), 0.005);
    return t.done();
  } },

  // The drop is shot out of the air: a wet pop and a spit of grease.
  dripPop: { variants: 2, vol: 0.34, make: v => {
    const t = new Track(0.15, 181 + v), p = v ? 1.18 : 1;
    t.tone({ dur: 0.04, vol: 1.1, f: [480 * p, 1700 * p], env: { a: 0.0015, curve: 1.5 } });
    t.noise({ at: 0.032, dur: 0.022, vol: 1, band: 2000 * p, q: 1, env: { a: 0.0006 } });
    t.noise({ at: 0.045, dur: 0.1, vol: 0.8, band: [3000 * p, 1300 * p], q: 1.6, env: { a: 0.006, curve: 1.6 }, trem: { hz: 48, depth: 0.7 } });
    return t.done();
  } },
} satisfies Record<string, SoundDef>;
