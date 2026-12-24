// The workshop where every sound effect is made. There are no sound files in this game: each sound is worked out
// as a list of numbers (a "Float32Array"), the same way the pictures are drawn in code. Nothing here plays anything;
// engine.ts does that. Nothing here touches the browser, so the sounds can also be checked outside it.

/** Numbers per second of sound. 32,000 is plenty for effects and keeps the work and memory small on a phone. */
export const SR = 32000;

/** A pitch in Hz: fixed, sliding from one to another, or worked out from how far along the piece is (0 to 1). */
export type Pitch = number | [from: number, to: number] | ((k: number) => number);
export type Wave = "sine" | "triangle" | "square" | "saw";
/** How a piece swells and fades. a: seconds to reach full. hold: seconds at full. The rest fades out; curve 1 = straight, higher = drops fast then tails off. */
export interface Env { a?: number; hold?: number; curve?: number }

export interface ToneOpts { f: Pitch; dur: number; at?: number; vol?: number; wave?: Wave; env?: Env; duty?: number; vib?: { hz: number; depth: number }; trem?: { hz: number; depth: number } }
export interface NoiseOpts { dur: number; at?: number; vol?: number; env?: Env; low?: Pitch; high?: Pitch; band?: Pitch; q?: number; trem?: { hz: number; depth: number } }
export interface RingOpts { f: number; dur: number; at?: number; vol?: number; parts?: number[]; bright?: number }

const pitchAt = (f: Pitch, k: number): number =>
  typeof f === "number" ? f : typeof f === "function" ? f(k) : f[0] * Math.pow(f[1] / f[0], k); // slides evenly to the ear
const clampHz = (f: number) => Math.max(20, Math.min(SR * 0.45, f));

function shape(t: number, dur: number, e: Env = {}): number {
  const a = Math.min(e.a ?? 0.003, dur), hold = e.hold ?? 0;
  if (t < a) return t / a;
  if (t < a + hold) return 1;
  const left = 1 - (t - a - hold) / Math.max(1e-4, dur - a - hold);
  return left <= 0 ? 0 : Math.pow(left, e.curve ?? 2);
}

/** One sound being put together: lay tones, noises and rings on it, then finish with done() or loop(). */
export class Track {
  readonly d: Float32Array;
  private seed: number;
  constructor(seconds: number, seed = 1) { this.d = new Float32Array(Math.ceil(seconds * SR)); this.seed = (seed * 2654435761) >>> 0 || 1; }

  /** A number from 0 to 1 that looks random but is the same every time for the same seed. */
  rnd(): number { let s = this.seed; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.seed = s; return s / 4294967296; }
  /** A random number between lo and hi. */
  between(lo: number, hi: number): number { return lo + (hi - lo) * this.rnd(); }

  /** A pitched tone. duty (square only): 0.5 is hollow, 0.1 is thin and reedy. */
  tone(o: ToneOpts): this {
    const from = Math.round((o.at ?? 0) * SR), n = Math.round(o.dur * SR), vol = o.vol ?? 1, wave = o.wave ?? "sine", duty = o.duty ?? 0.5;
    let ph = 0;
    for (let i = 0; i < n && from + i < this.d.length; i++) {
      const t = i / SR, k = i / n;
      let f = pitchAt(o.f, k);
      if (o.vib) f *= 1 + o.vib.depth * Math.sin(2 * Math.PI * o.vib.hz * t);
      const step = clampHz(f) / SR;
      ph += step; if (ph >= 1) ph -= 1;
      let v: number;
      if (wave === "sine") v = Math.sin(2 * Math.PI * ph);
      else if (wave === "triangle") v = 1 - 4 * Math.abs(ph - 0.5);
      else if (wave === "saw") v = 2 * ph - 1 - blep(ph, step);
      else { const q = ph + 1 - duty; v = (ph < duty ? 1 : -1) + blep(ph, step) - blep(q >= 1 ? q - 1 : q, step); }
      if (o.trem) v *= 1 - o.trem.depth * (0.5 + 0.5 * Math.sin(2 * Math.PI * o.trem.hz * t));
      this.d[from + i] += v * vol * shape(t, o.dur, o.env);
    }
    return this;
  }

  /** Hiss, shaped by filters. low: lets through what is below. high: what is above. band: a narrow strip around it (q: how narrow, 1 to 20). */
  noise(o: NoiseOpts): this {
    const from = Math.round((o.at ?? 0) * SR), n = Math.round(o.dur * SR), vol = o.vol ?? 1;
    const L = new Svf(), Hh = new Svf(), B = new Svf();
    for (let i = 0; i < n && from + i < this.d.length; i++) {
      const t = i / SR, k = i / n;
      let v = this.rnd() * 2 - 1;
      if (o.band !== undefined) v = B.run(v, clampHz(pitchAt(o.band, k)), o.q ?? 3).band * Math.sqrt(o.q ?? 3);
      if (o.low !== undefined) v = L.run(v, clampHz(pitchAt(o.low, k)), 0.7).low;
      if (o.high !== undefined) v = Hh.run(v, clampHz(pitchAt(o.high, k)), 0.7).high;
      if (o.trem) v *= 1 - o.trem.depth * (0.5 + 0.5 * Math.sin(2 * Math.PI * o.trem.hz * t));
      this.d[from + i] += v * vol * shape(t, o.dur, o.env);
    }
    return this;
  }

  /** Something struck: metal, glass, wood. parts: the pitches above f, as multiples (uneven numbers sound like metal). bright: 0 dull to 1 bright. */
  ring(o: RingOpts): this {
    const parts = o.parts ?? [1, 2.76, 5.4, 8.93], bright = o.bright ?? 0.5;
    parts.forEach((m, i) => {
      if (o.f * m > SR * 0.45) return;
      this.tone({ f: o.f * m, at: o.at, dur: o.dur / (1 + i * 0.7), vol: (o.vol ?? 1) * Math.pow(0.25 + 0.65 * bright, i) / parts.length * 1.6, env: { a: 0.001, curve: 3 } });
    });
    return this;
  }

  /** Filters everything laid down so far. */
  filter(kind: "low" | "high" | "band", f: Pitch, q = 0.7): this {
    const s = new Svf(), n = this.d.length;
    for (let i = 0; i < n; i++) { const r = s.run(this.d[i], clampHz(pitchAt(f, i / n)), q); this.d[i] = r[kind]; }
    return this;
  }
  /** Pushes it hard, like a cheap speaker: 1 is clean, 5 is dirty. */
  drive(k: number): this { for (let i = 0; i < this.d.length; i++) this.d[i] = Math.tanh(this.d[i] * k); return this; }
  /** Makes it chunky, like an old game machine: holds each value for a few steps, and rounds it to fewer levels. */
  crush(hold = 2, bits = 7): this {
    const L = Math.pow(2, bits - 1); let v = 0;
    for (let i = 0; i < this.d.length; i++) { if (i % hold === 0) v = Math.round(this.d[i] * L) / L; this.d[i] = v; }
    return this;
  }
  /** A short echo, for a tiled kitchen. */
  echo(sec = 0.06, back = 0.25): this { const g = Math.round(sec * SR); for (let i = g; i < this.d.length; i++) this.d[i] += this.d[i - g] * back; return this; }

  /** Finished one-shot sound: brought to the same loudest point as every other, with soft ends so it never clicks. */
  done(peak = 0.9): Float32Array {
    this.level(peak);
    const n = this.d.length, a = Math.min(32, n), z = Math.min(Math.round(0.006 * SR), n);
    for (let i = 0; i < a; i++) this.d[i] *= i / a;
    for (let i = 0; i < z; i++) this.d[n - 1 - i] *= i / z;
    return this.d;
  }
  /** Finished endless sound: the end is melted into the start, so it can go round and round with no seam. fade: seconds melted (the result is that much shorter). */
  loop(fade = 0.08, peak = 0.8): Float32Array {
    const g = Math.round(fade * SR), n = this.d.length - g, out = this.d.slice(0, n);
    for (let i = 0; i < g; i++) { const k = i / g; out[i] = this.d[i] * Math.sqrt(k) + this.d[n + i] * Math.sqrt(1 - k); }
    this.level(peak, out);
    return out;
  }
  private level(peak: number, d = this.d) {
    let mean = 0; for (const v of d) mean += v; mean /= d.length || 1;
    let top = 0; for (let i = 0; i < d.length; i++) { d[i] -= mean; const v = Math.abs(d[i]); if (v > top) top = v; }
    if (top > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / top;
  }
}

// Rounds off the sharp corners of square and saw waves, which would otherwise whistle.
function blep(ph: number, step: number): number {
  if (ph < step) { const t = ph / step; return t + t - t * t - 1; }
  if (ph > 1 - step) { const t = (ph - 1) / step; return t * t + t + t + 1; }
  return 0;
}

/** A filter that stays steady while its pitch is being moved. */
class Svf {
  private a = 0; private b = 0;
  run(v: number, f: number, q: number) {
    const g = Math.tan(Math.PI * f / SR), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const v3 = v - this.b, band = a1 * this.a + a2 * v3, low = this.b + a2 * this.a + a3 * v3;
    this.a = 2 * band - this.a; this.b = 2 * low - this.b;
    return { low, band: band * k, high: v - k * band - low };
  }
}

/** One entry in a list of sounds. */
export interface SoundDef {
  /** Works the sound out. v is 0, 1, 2 ... for each variant: use it as the seed and to vary the pitch a little. */
  make: (v: number) => Float32Array;
  /** How loud it plays, 0 to 1 (every sound is made equally tall, so this is the mix). */
  vol: number;
  /** How many slightly different versions to make, so repeats do not sound like a machine. */
  variants?: number;
  /** An endless sound (it must be made with loop()). */
  loop?: boolean;
  /** Never play it again within this many milliseconds. */
  gap?: number;
}
