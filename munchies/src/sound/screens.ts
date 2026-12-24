// Sounds for the menus, the shift signals, the deep fryer, Potato Chef and the pick-up window.
// Each one is built from a few small pieces: hiss, tones, struck metal ("clang") and paper or crumb crackle ("crackle").

import { SR, Track, type SoundDef } from "./synth";

// ---------- Small helpers used by many sounds ----------

/** Struck things start a hair late, so the soft start that done() gives every sound does not blunt the strike. */
const LEAD = 0.0012;

/** One struck note that dies away by itself, as real metal and glass do. fade: seconds until it is nearly gone. */
function ping(t: Track, at: number, f: number, fade: number, vol: number) {
  if (f > SR * 0.42) return;
  const from = Math.round((at + LEAD) * SR), n = Math.min(Math.round(fade * SR), t.d.length - from);
  const w = 2 * Math.PI * f / SR, r = Math.exp(-5 / (fade * SR)), c = 2 * r * Math.cos(w), rr = r * r;
  let y1 = 0, y2 = -Math.sin(w) * vol / r;
  for (let i = 0; i < n; i++) { t.d[from + i] += y1; const y = c * y1 - rr * y2; y2 = y1; y1 = y; }
}

const BELL = [1, 2.03, 2.74, 4.12, 5.4], TIN = [1, 1.52, 2.27, 2.94, 4.18], GLASS = [1, 1.63, 2.42, 3.71];

/** Something hard being struck: several notes at once, the higher ones dying sooner. bright: how strong the higher ones are. */
function clang(t: Track, at: number, f: number, fade: number, vol: number, parts: number[] = TIN, bright = 0.6) {
  parts.forEach((m, i) => ping(t, at, f * m, fade / (1 + i * 0.6), vol * Math.pow(bright, i)));
}

/** One tiny burst of hiss, only thousandths of a second long, centred on the pitch f. */
function speck(t: Track, at: number, f: number, ms: number, vol: number, tight = 0.8) {
  const from = Math.round((at + LEAD) * SR), len = Math.round(ms * SR / 1000), n = Math.min(len * 2, t.d.length - from);
  const c = 2 * tight * Math.cos(2 * Math.PI * f / SR), rr = tight * tight, drop = Math.exp(-3 / len);
  let y1 = 0, y2 = 0, x1 = 0, x2 = 0, e = vol * (1 - tight) * 2.2;
  for (let i = 0; i < n; i++) { const x = (t.rnd() * 2 - 1) * e, y = c * y1 - rr * y2 + x - x2; x2 = x1; x1 = x; y2 = y1; y1 = y; e *= drop; t.d[from + i] += y; }
}

/** Many specks scattered over a stretch of time: paper, crumbs, popping oil. swell: how loud along the way (0 to 1). */
function crackle(t: Track, at: number, dur: number, count: number, lo: number, hi: number, vol: number, ms = 3, swell: (k: number) => number = () => 1) {
  for (let i = 0; i < count; i++) {
    const k = t.rnd(), size = 0.15 + 0.85 * Math.pow(t.rnd(), 3);       // mostly small ones, a few big ones
    speck(t, at + k * dur, lo * Math.pow(hi / lo, t.rnd()), ms * t.between(0.5, 1.6), vol * size * swell(k));
  }
}

/** Glitter: faint high pings at uneven times and pitches, so it twinkles without turning into a tune. */
function glitter(t: Track, at: number, dur: number, count: number, lo: number, hi: number, vol: number, fade = 0.2) {
  for (let i = 0; i < count; i++) { const k = (i + t.rnd()) / count; ping(t, at + k * dur, t.between(lo, hi), fade * t.between(0.5, 1.2), vol * t.between(0.35, 1) * (0.12 + 0.88 * (1 - k) * (1 - 0.4 * k))); }
}

/** A paper bag landing: a soft puff of air with crisp paper on top. */
function flump(t: Track, at: number, vol: number) {
  t.noise({ at, dur: 0.17, vol: 1.1 * vol, low: [2200, 600], high: 250, env: { a: 0.006, curve: 2.4 } });
  t.tone({ at, dur: 0.12, f: [520, 200], vol: 0.32 * vol, env: { a: 0.004, curve: 2 } });
  crackle(t, at, 0.24, 60, 900, 4200, 2 * vol, 4, k => Math.pow(1 - k, 1.3));
}

/** The shape of a mouth for each vowel: the two pitches it lets through best, then a third that makes it sound like a man. */
const VOWELS: [number, number, number][] = [[730, 1090, 2440], [570, 840, 2410], [530, 1840, 2480], [520, 1190, 2390], [340, 2280, 3010], [490, 1350, 1690]];
/** The small noise at the front of each: b, g, d, k, t, sh. */
const FRONTS: [pitch: number, ms: number, vol: number][] = [[700, 7, 0.5], [1500, 8, 0.6], [2700, 6, 0.5], [1900, 11, 0.7], [3600, 9, 0.5], [2600, 20, 0.45]];

/** One syllable in Potato Chef's voice: a rough buzz from the throat, passed through the shape of the mouth. */
function syllable(v: number, dur: number, hz: number, o: { rough: number; wide: number; breath: number; push: number; upper: number }): Float32Array {
  const throat = new Track(dur, v + 31), front = 0.009, len = dur - front;
  const tune = (k: number) => hz * (1.05 + 0.07 * Math.sin(k * 3) - 0.2 * k);
  const env = { a: 0.01, hold: len * 0.5, curve: 1.3 };
  throat.tone({ at: front, dur: len, f: tune, wave: "saw", vol: 0.8, env, trem: { hz: hz / 2, depth: o.rough } });
  throat.tone({ at: front, dur: len, f: k => tune(k) * 1.013, wave: "square", duty: 0.16, vol: 0.3, env });
  throat.noise({ at: front, dur: len, vol: o.breath, high: 900, env });
  const out = new Track(dur, v + 77), [f1, f2, f3] = VOWELS[v % 6];
  const upper = o.upper * (f1 < 400 ? 3.2 : 1);                          // "ee" lives in its high part, and a phone plays little else
  // The mouth opens during the first part of the syllable: that slide is much of what makes it read as speech.
  const opens = (f: number, from: number) => (k: number) => f * (k < 0.35 ? from + (1 - from) * (k / 0.35) : 1);
  const bands: [(k: number) => number, number, number][] = [
    [opens(f1 * o.wide, 0.6), 5, 1], [opens(f2 * (1 + (o.wide - 1) / 2), v % 2 ? 1.18 : 0.82), 9, -upper], [opens(f3, 0.95), 9, upper * 0.55]];
  for (const [f, q, vol] of bands) {
    const part = new Track(dur); part.d.set(throat.d); part.filter("band", f, q);
    for (let i = 0; i < out.d.length; i++) out.d[i] += part.d[i] * vol;
  }
  let top = 0; for (const x of out.d) top = Math.max(top, Math.abs(x));
  for (let i = 0; i < out.d.length; i++) out.d[i] /= top;                // the voice at full height, so the consonant sits under it
  const [cf, ms, cv] = FRONTS[v % 6];
  speck(out, 0, cf, ms, cv, 0.85);
  return out.drive(o.push).done();
}

export const screenSounds = {
  // ---------- Menus and page buttons ----------

  // A chunky plastic till button going down.
  press: { vol: 0.36, variants: 2, make: v => {
    const t = new Track(0.055, v + 1), f = 560 + v * 45;
    speck(t, 0, 2300, 2.5, 1.1);
    clang(t, 0.002, f, 0.05, 0.8, [1, 2.31, 3.9], 0.45);
    t.tone({ dur: 0.04, f: [340, 190], vol: 0.5, env: { a: 0.002 } });
    return t.done();
  } },
  // The same button springing back up: higher and lighter.
  release: { vol: 0.42, variants: 2, make: v => {
    const t = new Track(0.045, v + 3), f = 980 + v * 70;
    speck(t, 0, 3000, 1.6, 0.9);
    clang(t, 0.001, f, 0.032, 0.6, [1, 2.31, 3.4], 0.4);
    return t.done();
  } },
  // A small tick for tapping a shop tile.
  pick: { vol: 0.42, variants: 2, make: v => {
    const t = new Track(0.05, v + 5), f = 1420 + v * 130;
    speck(t, 0, 2600, 1.2, 0.5);
    ping(t, 0.001, f, 0.04, 0.8); ping(t, 0.001, f * 1.51, 0.02, 0.35);
    return t.done();
  } },
  // A paper panel sliding open: a rising swish with a little paper crackle.
  open: { vol: 0.3, make: () => {
    const t = new Track(0.18, 7);
    t.noise({ dur: 0.17, vol: 0.9, band: [700, 2900], q: 1.4, env: { a: 0.07, curve: 1.6 } });
    crackle(t, 0.01, 0.14, 26, 1200, 4200, 0.9, 2.5, k => 0.3 + k * 0.7);
    return t.done();
  } },
  // The panel sliding shut: a falling swish that ends in a soft pat.
  close: { vol: 0.33, make: () => {
    const t = new Track(0.14, 8);
    t.noise({ dur: 0.1, vol: 0.7, band: [2700, 800], q: 1.4, env: { a: 0.02, curve: 1.2 } });
    crackle(t, 0, 0.08, 12, 1200, 3600, 0.7, 2.5);
    t.noise({ at: 0.085, dur: 0.05, vol: 1.3, low: [1500, 600], env: { a: 0.002, curve: 2.5 } });
    t.tone({ at: 0.085, dur: 0.05, f: [460, 240], vol: 0.5 });
    return t.done();
  } },
  // Punching a time clock: a light "ka", then a heavy "chunk" with a spring behind it.
  start: { vol: 0.35, make: () => {
    const t = new Track(0.36, 9);
    speck(t, 0, 2200, 4, 1.2); clang(t, 0, 870, 0.06, 0.45);
    t.noise({ at: 0.025, dur: 0.07, vol: 0.12, band: 1700, q: 2 });
    speck(t, 0.1, 1300, 12, 2.4); speck(t, 0.112, 2400, 5, 1);
    t.tone({ at: 0.1, dur: 0.12, f: [430, 130], vol: 0.55, env: { a: 0.002, curve: 2 } });
    clang(t, 0.1, 465, 0.17, 0.8, TIN, 0.7);
    clang(t, 0.115, 1240, 0.22, 0.14, BELL, 0.6);
    return t.drive(1.5).done();
  } },
  // Two soft clicks stepping down: everything stops.
  pause: { vol: 0.3, make: () => {
    const t = new Track(0.16, 10);
    clang(t, 0, 900, 0.06, 0.8, [1, 2.4], 0.3); speck(t, 0, 1800, 2, 0.4);
    clang(t, 0.075, 590, 0.08, 0.9, [1, 2.4], 0.3); speck(t, 0.075, 1300, 2, 0.4);
    return t.done();
  } },
  // The same two clicks stepping up: off we go again.
  resume: { vol: 0.34, make: () => {
    const t = new Track(0.16, 11);
    clang(t, 0, 590, 0.07, 0.8, [1, 2.4], 0.3); speck(t, 0, 1300, 2, 0.4);
    clang(t, 0.075, 900, 0.08, 0.9, [1, 2.4], 0.3); speck(t, 0.075, 1800, 2, 0.4);
    return t.done();
  } },
  // Two tiny friendly blips, so you know the sound is on.
  soundOn: { vol: 0.16, make: () => {
    const t = new Track(0.2, 12);
    t.tone({ dur: 0.075, f: [620, 700], wave: "triangle", vol: 0.8, env: { a: 0.004, hold: 0.02 } });
    t.tone({ at: 0.09, dur: 0.105, f: [940, 1060], wave: "triangle", vol: 0.9, env: { a: 0.004, hold: 0.03 } });
    return t.done();
  } },
  // A cash drawer: it slides, thumps to a stop, the bell rings and the coins jump.
  buy: { vol: 0.4, make: () => {
    const t = new Track(0.62, 13);
    t.noise({ dur: 0.12, vol: 0.5, band: [600, 1300], q: 1.5, env: { a: 0.05, curve: 1 }, trem: { hz: 70, depth: 0.5 } });
    speck(t, 0.115, 1100, 9, 1.8); clang(t, 0.115, 430, 0.1, 0.5);
    clang(t, 0.135, 1890, 0.5, 0.42, BELL, 0.5); ping(t, 0.135, 1901, 0.5, 0.3);
    for (let i = 0; i < 6; i++) clang(t, 0.21 + i * 0.045 + t.rnd() * 0.02, t.between(2300, 3500), 0.1, t.between(0.12, 0.28), [1, 1.47, 2.09], 0.6);
    return t.drive(1.6).done();
  } },
  // A dull low double buzz: no, you cannot have that.
  denied: { vol: 0.25, make: () => {
    const t = new Track(0.25, 14);
    for (const at of [0, 0.13]) {
      const env = { a: 0.006, hold: 0.07, curve: 1.5 };
      t.tone({ at, dur: 0.11, f: 168, wave: "square", duty: 0.4, vol: 0.5, env });
      t.tone({ at, dur: 0.11, f: 178, wave: "saw", vol: 0.5, env });
    }
    return t.filter("low", 1300).filter("high", 480).drive(1.5).done(); // kept off the very low notes a phone cannot play
  } },
  // A padlock rattled against its hasp.
  locked: { vol: 0.5, make: () => {
    const t = new Track(0.21, 15);
    [0, 0.042, 0.075, 0.128].forEach((at, i) => {
      const hard = [1, 0.6, 0.85, 0.5][i];
      clang(t, at, [1130, 1410, 1060, 1290][i], 0.06, 0.6 * hard, TIN, 0.65);
      clang(t, at, 520, 0.035, 0.4 * hard); speck(t, at, 2600, 2.5, 0.8 * hard);
    });
    return t.drive(1.4).done();
  } },

  // ---------- Shift signals ----------

  // The bell on a kitchen pass, tapped once: "ding".
  orderUp: { vol: 0.5, make: () => {
    const t = new Track(0.8, 16);
    speck(t, 0, 3000, 1.5, 0.7);
    clang(t, 0, 1660, 0.95, 0.7, BELL, 0.5); ping(t, 0, 1669, 0.9, 0.35);
    return t.done();
  } },
  // You reached the fryer: the same kind of bell hit twice, fast.
  madeIt: { vol: 0.6, make: () => {
    const t = new Track(0.8, 17);
    for (const [at, vol] of [[0, 0.6], [0.12, 0.8]]) {
      speck(t, at, 3000, 1.5, 0.8 * vol);
      clang(t, at, 1980, 0.75, 0.7 * vol, BELL, 0.55); ping(t, at, 1993, 0.75, 0.35 * vol);
    }
    return t.done();
  } },
  // Out of hearts: a tired buzzer that sags and gives up.
  failed: { vol: 0.35, make: () => {
    const t = new Track(0.9, 18), sag = (k: number) => 330 * Math.pow(0.36, k * k * 0.9 + k * 0.1), env = { a: 0.01, hold: 0.45, curve: 1.4 };
    t.tone({ dur: 0.88, f: sag, wave: "saw", vol: 0.5, env, vib: { hz: 7, depth: 0.018 } });
    t.tone({ dur: 0.88, f: k => sag(k) * 1.02, wave: "square", duty: 0.3, vol: 0.4, env, trem: { hz: 26, depth: 0.5 } });
    return t.filter("low", [2600, 1100]).filter("high", 420).drive(1.6).done();
  } },

  // ---------- The deep fryer ----------

  // The wire basket yanked out of the oil: metal rattle and a burst of sizzle.
  basketUp: { vol: 0.42, variants: 3, make: v => {
    const t = new Track(0.5, v + 20);
    t.noise({ dur: 0.48, vol: 0.5, band: [2200, 3600], q: 0.8, low: 6500, env: { a: 0.05, hold: 0.06, curve: 1.8 } });
    crackle(t, 0.03, 0.44, 70, 1500, 5000, 1.6, 2, k => 1 - k * 0.8);
    for (let i = 0, at = 0; i < 6; i++, at += t.between(0.028, 0.06)) clang(t, at, t.between(620, 1250), 0.12, (i ? 0.4 : 0.75) * t.between(0.6, 1), TIN, 0.75);
    return t.drive(1.7).done();
  } },
  // Cooked just right: a crisp crunch, then a bright ding.
  golden: { vol: 0.45, variants: 2, make: v => {
    const t = new Track(0.46, v + 24), f = 2130 + v * 90;
    for (const at of [0, 0.028, 0.062]) speck(t, at, t.between(1100, 1900), 9, 2.2, 0.7);
    crackle(t, 0, 0.11, 34, 1000, 4200, 2, 3.5);
    clang(t, 0.1, f, 0.42, 0.55, BELL, 0.5); ping(t, 0.1, f * 1.006, 0.4, 0.25);
    return t.drive(1.5).done();
  } },
  // Undercooked: a floppy wet slap that droops.
  raw: { vol: 0.4, variants: 2, make: v => {
    const t = new Track(0.36, v + 26), m = 1 + v * 0.08;
    t.noise({ dur: 0.07, vol: 1.6, low: [2600, 500], env: { a: 0.001, curve: 2.5 } });
    t.tone({ dur: 0.1, f: [620 * m, 210], vol: 0.8, env: { a: 0.002, curve: 1.6 } });
    t.noise({ at: 0.05, dur: 0.12, vol: 0.5, band: k => 650 * m + 900 * Math.sin(k * Math.PI), q: 7, env: { a: 0.02, curve: 1.5 } });
    t.noise({ at: 0.15, dur: 0.05, vol: 0.7, low: [1700, 400], env: { a: 0.002, curve: 2.5 } });
    t.tone({ at: 0.15, dur: 0.19, f: [520 * m, 250], wave: "triangle", vol: 0.4, env: { a: 0.006, curve: 1.4 }, vib: { hz: 17, depth: 0.05 } });
    return t.drive(1.3).done();
  } },
  // Burnt: a harsh crackle, then a puff of smoke that fizzles out.
  overdone: { vol: 0.5, variants: 2, make: v => {
    const t = new Track(0.46, v + 28);
    crackle(t, 0, 0.2, 60, 700, 3800, 2.6, 4, k => 1 - k * 0.5);
    t.noise({ at: 0.13, dur: 0.32, vol: 0.9, band: [1900, 520], q: 1.1, env: { a: 0.03, curve: 1.8 }, trem: { hz: 31, depth: 0.6 } });
    crackle(t, 0.22, 0.2, 14, 1500, 3500, 0.8, 2, k => 1 - k);
    return t.drive(2.2).done();
  } },
  // Nothing in the basket: two hollow clanks and a sad little squeak of the handle.
  noFood: { vol: 0.55, make: () => {
    const t = new Track(0.5, 30);
    clang(t, 0, 640, 0.26, 0.8, TIN, 0.6); speck(t, 0, 1900, 4, 1);
    clang(t, 0.16, 505, 0.3, 0.6, TIN, 0.55); speck(t, 0.16, 1500, 4, 0.7);
    t.tone({ at: 0.27, dur: 0.2, f: [1180, 760], wave: "triangle", vol: 0.16, env: { a: 0.04, curve: 1.3 }, vib: { hz: 23, depth: 0.03 } });
    return t.done();
  } },

  // ---------- Potato Chef and results ----------

  // One muttered syllable from a gruff potato; each version has its own vowel.
  chefTalk: { vol: 0.35, variants: 6, make: v => syllable(v, 0.095, 122 + ((v * 11) % 27), { rough: 0.45, wide: 1, breath: 0.12, push: 1.3, upper: 0.85 }) },
  // The same man shouting: higher, wider and rougher.
  chefShout: { vol: 0.35, variants: 6, make: v => syllable(v, 0.125, 212 + ((v * 17) % 45), { rough: 0.35, wide: 1.18, breath: 0.25, push: 3, upper: 1.2 }) },
  // The television bleep that covers a rude word.
  bleep: { vol: 0.18, make: () => new Track(0.36).tone({ f: 1000, dur: 0.36, env: { a: 0.002, hold: 0.355, curve: 1 } }).done() },
  // Points ticking up: five rapid little ticks.
  xp: { vol: 0.6, make: () => {
    const t = new Track(0.3, 34);
    for (let i = 0; i < 5; i++) { const at = i * 0.055, f = 1150 + i * 95; speck(t, at, 2600, 1.2, 0.5); clang(t, at, f, 0.05, 0.5 + i * 0.07, [1, 2.4], 0.35); }
    return t.done();
  } },
  // A level gained: one long rising sweep that breaks into sparkle.
  levelUp: { vol: 0.42, make: () => {
    const t = new Track(0.72, 35), env = { a: 0.12, hold: 0.2, curve: 1.6 };
    t.tone({ dur: 0.46, f: [320, 1900], wave: "saw", vol: 0.3, env, vib: { hz: 13, depth: 0.02 } });
    t.tone({ dur: 0.46, f: [323, 1930], wave: "triangle", vol: 0.4, env });
    t.noise({ dur: 0.5, vol: 0.5, band: [600, 4200], q: 2, env: { a: 0.3, curve: 1.6 } });
    t.filter("low", [1800, 6500]);
    glitter(t, 0.34, 0.24, 13, 2100, 4700, 0.4, 0.2);
    return t.done();
  } },
  // The boss slams a glass bottle on the counter; it rocks twice before it settles.
  hotSauce: { vol: 0.4, make: () => {
    const t = new Track(0.42, 36);
    t.tone({ dur: 0.11, f: [560, 170], vol: 0.5, env: { a: 0.001, curve: 2 } });
    t.noise({ dur: 0.06, vol: 1.1, low: [3000, 700], env: { a: 0.001, curve: 2.5 } });
    clang(t, 0, 1730, 0.3, 0.75, GLASS, 0.6);
    for (const [at, vol] of [[0.1, 0.28], [0.165, 0.16]]) { clang(t, at, 1790, 0.12, vol, GLASS, 0.6); speck(t, at, 900, 5, vol * 2); }
    return t.drive(1.2).done();
  } },
  // A few coins dropped in a tin.
  coins: { vol: 0.55, variants: 2, make: v => {
    const t = new Track(0.46, v + 38);
    [0, 0.07, 0.115, 0.19, 0.235, 0.265].forEach((at, i) => {
      const hard = t.between(0.6, 1) * (1 - i * 0.1), when = at + t.rnd() * 0.02;
      clang(t, when, t.between(2350, 3700), 0.15, 0.4 * hard, [1, 1.47, 2.09], 0.6);
      clang(t, when, t.between(760, 940), 0.08, 0.4 * hard, TIN, 0.55); speck(t, when, 2200, 1.5, 0.7 * hard);
    });
    return t.drive(1.5).done();
  } },
  // An empty paper bag scrunched into a ball and tossed away.
  noBag: { vol: 0.6, make: () => {
    const t = new Track(0.46, 40);
    for (const [at, n] of [[0, 45], [0.09, 60], [0.18, 40]]) crackle(t, at, 0.1, n, 900, 4500, 1.6, 3.5, k => Math.sin(Math.PI * Math.min(1, k + 0.15)));
    t.noise({ at: 0.27, dur: 0.12, vol: 0.4, band: [900, 1900], q: 1.5, env: { a: 0.05, curve: 1.5 } });
    speck(t, 0.4, 800, 10, 1.5); crackle(t, 0.4, 0.04, 6, 1200, 3500, 0.9);
    return t.drive(2).done();
  } },
  // A paper bag moves by itself: there is something in there.
  rustle: { vol: 0.35, variants: 3, make: v => {
    const t = new Track(0.36, v + 42);
    let at = 0; const bursts = 3 + (v % 2);
    for (let i = 0; i < bursts; i++) { const len = t.between(0.04, 0.085); crackle(t, at, len, 22, 1000, 4200, t.between(0.7, 1.4), 2.8, k => Math.sin(Math.PI * k) + 0.1); at += len + t.between(0.012, 0.04); }
    t.noise({ dur: 0.33, vol: 0.05, band: 1500, q: 1, trem: { hz: 11, depth: 0.9 }, env: { a: 0.03, curve: 1 } });
    return t.drive(1.5).done();
  } },

  // ---------- The pick-up window ----------

  // A paper bag snatched off the counter: a quick crisp grab, then a flick of air.
  grabBag: { vol: 0.5, variants: 2, make: v => {
    const t = new Track(0.35, v + 46);
    speck(t, 0.004, 1500, 9, 2); crackle(t, 0, 0.09, 60, 1000, 4600, 2, 3.5);
    t.noise({ at: 0.06, dur: 0.18, vol: 0.55, band: [900, 2800], q: 1.4, env: { a: 0.07, curve: 1.6 } });
    crackle(t, 0.1, 0.22, 34, 1300, 4600, 1.1, 2.5, k => 1 - k);
    return t.drive(1.9).done();
  } },
  // A plain bag: "flump", and that is all you get.
  bagCommon: { vol: 0.36, make: () => { const t = new Track(0.35, 48); flump(t, 0, 1); return t.drive(1.5).done(); } },
  // A better bag: the flump, then a short silver shimmer.
  bagRare: { vol: 0.42, make: () => {
    const t = new Track(0.62, 49);
    flump(t, 0, 0.85);
    glitter(t, 0.09, 0.26, 15, 1900, 4300, 0.42, 0.22);
    return t.drive(1.5).done();
  } },
  // A great bag: a bigger flump, an electric swell, and a brighter, longer shimmer.
  bagEpic: { vol: 0.4, make: () => {
    const t = new Track(0.92, 50), env = { a: 0.3, hold: 0.02, curve: 2 };
    t.tone({ dur: 0.52, f: [190, 520], wave: "saw", vol: 0.42, env, trem: { hz: 38, depth: 0.75 } });
    t.tone({ dur: 0.52, f: [193, 534], wave: "square", duty: 0.2, vol: 0.32, env, trem: { hz: 31, depth: 0.6 } });
    t.filter("low", [700, 6000]);
    t.noise({ dur: 0.42, vol: 0.4, band: [700, 3600], q: 2, env: { a: 0.3, curve: 2 } });
    flump(t, 0, 0.7); flump(t, 0.31, 1);
    crackle(t, 0.1, 0.25, 22, 2000, 4800, 1, 1.5, k => k);
    glitter(t, 0.32, 0.4, 30, 1700, 4600, 0.48, 0.3);
    return t.drive(1.6).done();
  } },
  // The best bag there is: a rushing whoosh, one deep hit, then a long fall of glitter with small sleigh bells shaking in it.
  bagLegendary: { vol: 0.37, make: () => {
    const t = new Track(1.42, 51), hit = 0.34;
    t.noise({ dur: 0.4, vol: 0.9, band: [350, 3400], q: 1.3, env: { a: 0.32, curve: 2.5 } });
    crackle(t, 0, 0.3, 40, 1000, 4400, 1, 3, k => k);
    t.tone({ at: hit, dur: 0.5, f: [520, 70], vol: 0.85, env: { a: 0.002, curve: 2.2 } });
    t.tone({ at: hit, dur: 0.34, f: [980, 210], wave: "triangle", vol: 0.45, env: { a: 0.002, curve: 2.5 } });
    t.noise({ at: hit, dur: 0.3, vol: 1.2, low: [4000, 500], env: { a: 0.002, curve: 2.5 } });
    clang(t, hit, 590, 0.8, 0.35, [1, 1.41, 2.19, 3.13, 4.6], 0.8);
    glitter(t, hit + 0.02, 0.85, 56, 1700, 4700, 0.42, 0.34);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) // each shake sets off several little bells, never quite together
      clang(t, hit + 0.14 + i * 0.125 + t.rnd() * 0.022, t.between(2500, 3700), 0.09, 0.2 * (1 - i * 0.12), [1, 1.34, 1.79], 0.7);
    return t.drive(1.3).done();
  } },

  // ---------- Endless ----------

  // Hot oil: soft hiss, with bubbles popping up at random.
  fryer: { vol: 0.2, loop: true, make: () => {
    const t = new Track(1.35, 53), hold = { a: 0.001, hold: 1.4 };
    t.noise({ dur: 1.35, vol: 0.2, band: 2300, q: 0.7, low: 5500, env: hold });
    for (let i = 0; i < 80; i++) { const f = t.between(420, 1100); t.tone({ at: t.rnd() * 1.32, dur: t.between(0.012, 0.035), f: [f, f * t.between(1.3, 1.9)], vol: t.between(0.05, 0.28), env: { a: 0.004, curve: 1.6 } }); }
    crackle(t, 0, 1.33, 90, 1500, 4500, 0.6, 1.5);
    return t.drive(2.2).loop(0.12); // the drive evens out the biggest pops, so none stands out each time round
  } },
} satisfies Record<string, SoundDef>;
