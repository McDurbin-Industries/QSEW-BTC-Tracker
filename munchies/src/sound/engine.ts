// Plays the sound effects. The rest of the game only needs four things from here:
//   play("jump")                 one sound, once
//   feed("flyBuzz", 0.5)         an endless sound: call it every frame while it should be heard. Stop calling and it fades away
//                                by itself, so nothing can get stuck on when the game is paused or the screen changes
//   speak(line)                  Potato Chef's voice
//   soundOn() / setSound(on)     the on/off switch, remembered on this device
//
// Phones only allow sound after the first touch, so everything stays silent until then. If a phone has no sound
// support at all, every call here quietly does nothing and the game plays as before.

import { SR, type SoundDef } from "./synth";
import { playerSounds } from "./player";
import { pestSounds } from "./pests";
import { screenSounds } from "./screens";

const SOUNDS = { ...playerSounds, ...pestSounds, ...screenSounds };
export type SoundName = keyof typeof SOUNDS;
const defOf = (n: SoundName): SoundDef => SOUNDS[n];
const NAMES = Object.keys(SOUNDS) as SoundName[];

const KEY = "munchies.sound";
const LOUDNESS = 1.5;             // the whole game's volume
const UNFED_MS = 240;             // an endless sound not fed for this long fades out
const MAX_VOICES = 24;            // never more than this many at once: protects weak phones, and ears

let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let voices = 0;
const raw = new Map<SoundName, Float32Array[]>();    // the worked-out numbers
const ready = new Map<SoundName, AudioBuffer[]>();   // the same, in the form the phone plays
const lastAt = new Map<SoundName, number>();
const lastPick = new Map<SoundName, number>();

/** Filled only when the page is opened with ?debug, for the automated checks. */
let log: { name: string; at: number; vol: number }[] | null = null;

function numbers(n: SoundName): Float32Array[] {
  let r = raw.get(n);
  if (!r) { const d = defOf(n); r = Array.from({ length: d.variants ?? 1 }, (_, v) => d.make(v)); raw.set(n, r); }
  return r;
}
function buffers(n: SoundName): AudioBuffer[] {
  let b = ready.get(n);
  if (!b && ctx) {
    const c = ctx;
    b = numbers(n).map(d => { const buf = c.createBuffer(1, d.length, SR); buf.getChannelData(0).set(d); return buf; });
    ready.set(n, b); raw.delete(n);
  }
  return b ?? [];
}

export interface PlayOpts { vol?: number; rate?: number; pan?: number; delay?: number; tag?: string }
const tagged = new Map<string, Set<AudioBufferSourceNode>>();

export function play(n: SoundName, o: PlayOpts = {}) {
  if (!on) return;
  const d = defOf(n), now = performance.now(), at = now + (o.delay ?? 0) * 1000, vol = d.vol * (o.vol ?? 1);
  if (vol < 0.004) return;
  if (d.gap && at - (lastAt.get(n) ?? -1e9) < d.gap) return;
  lastAt.set(n, at);
  log?.push({ name: n, at: Math.round(at), vol: Math.round(vol * 100) / 100 });
  if (!ctx || !master || ctx.state !== "running") { if (waiting.length < 8) waiting.push({ n, o, at: now }); return; }
  emit(n, o, vol);
}
// Sounds asked for just before the phone allowed any (the very first tap): played as soon as it does, if that is soon enough.
let waiting: { n: SoundName; o: PlayOpts; at: number }[] = [];
function flush() {
  const now = performance.now(), list = waiting; waiting = [];
  if (on) list.forEach(w => { if (now - w.at < 500) emit(w.n, w.o, defOf(w.n).vol * (w.o.vol ?? 1)); });
}

function emit(n: SoundName, o: PlayOpts, vol: number) {
  if (!ctx || !master || (voices >= MAX_VOICES && !o.tag)) return; // (tagged sounds are planned ahead, one after another, so they are not counted)
  const b = buffers(n);
  let i = Math.floor(Math.random() * b.length);
  if (b.length > 1 && i === lastPick.get(n)) i = (i + 1) % b.length;   // never the same version twice running
  lastPick.set(n, i);
  const src = ctx.createBufferSource();
  src.buffer = b[i]; src.playbackRate.value = o.rate ?? 1;
  const g = ctx.createGain(); g.gain.value = vol;
  let tail: AudioNode = g;
  if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); tail = p; }
  src.connect(g); tail.connect(master);
  const counts = !o.tag;
  if (counts) voices++;
  const set = o.tag ? tagged.get(o.tag) ?? new Set() : null;
  if (o.tag && set) { set.add(src); tagged.set(o.tag, set); }
  src.onended = () => { if (counts) voices--; src.disconnect(); g.disconnect(); tail.disconnect(); set?.delete(src); };
  src.start(ctx.currentTime + (o.delay ?? 0));
}

/** Cuts off every sound that was played with this tag, including ones still waiting their turn. */
export function hush(tag: string) { tagged.get(tag)?.forEach(s => { try { s.stop(); } catch { /* already over */ } }); tagged.delete(tag); }

// ---------- Endless sounds ----------
interface Loop { src: AudioBufferSourceNode; g: GainNode; p: StereoPannerNode; fed: number }
const loops = new Map<SoundName, Loop>();
let sweeper = 0;

export function feed(n: SoundName, vol = 1, rate = 1, pan = 0) {
  if (!on || vol < 0.01) return;
  if (log && !log.some(l => l.name === n && performance.now() - l.at < 500)) log.push({ name: n, at: Math.round(performance.now()), vol: Math.round(vol * defOf(n).vol * 100) / 100 });
  if (!ctx || !master || ctx.state !== "running") return;
  let l = loops.get(n);
  if (!l) {
    const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = buffers(n)[0]; src.loop = true; g.gain.value = 0;
    src.connect(g); g.connect(p); p.connect(master);
    src.start(0, Math.random() * src.buffer.duration);
    l = { src, g, p, fed: 0 };
    loops.set(n, l);
    if (!sweeper) sweeper = window.setInterval(sweep, 60);
  }
  l.fed = performance.now();
  const t = ctx.currentTime;
  l.g.gain.setTargetAtTime(vol * defOf(n).vol, t, 0.03);
  l.src.playbackRate.setTargetAtTime(rate, t, 0.03);
  l.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
}
function sweep() {
  const now = performance.now();
  loops.forEach((l, n) => { if (now - l.fed > UNFED_MS) endLoop(n, l); });
  if (!loops.size) { clearInterval(sweeper); sweeper = 0; }
}
function endLoop(n: SoundName, l: Loop) {
  loops.delete(n);
  if (!ctx) return;
  l.g.gain.cancelScheduledValues(ctx.currentTime);
  l.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
  l.src.stop(ctx.currentTime + 0.2);
  l.src.onended = () => { l.src.disconnect(); l.g.disconnect(); l.p.disconnect(); };
}

// ---------- Potato Chef's voice ----------
/**
 * He does not say real words: each syllable is a gruff grunt, louder and higher for words in CAPITALS, and a proper
 * television BLEEP wherever the line says [BLEEP]. from: seconds to wait first. Returns when he is done, in seconds from now.
 */
export function speak(line: string, from = 0.12): number {
  let t = from, n = 0;
  for (const part of line.split(/(\[BLEEP\])/)) {
    if (part === "[BLEEP]") { play("bleep", { delay: t, tag: "voice" }); t += 0.42; continue; }
    for (const word of part.split(/\s+/)) {
      const letters = word.replace(/[^A-Za-z']/g, "");
      if (!letters) continue;
      const loud = letters.length > 1 && letters === letters.toUpperCase();
      const beats = Math.max(1, Math.min(4, (letters.match(/[aeiouy]+/gi) ?? []).length));
      const asks = /\?/.test(word);
      for (let b = 0; b < beats && n < 44; b++, n++) {
        const lift = asks && b === beats - 1 ? 0.22 : 0;
        play(loud ? "chefShout" : "chefTalk", { delay: t, tag: "voice", rate: 0.93 + ((letters.charCodeAt(b % letters.length) * 7) % 15) / 100 + lift });
        t += loud ? 0.125 : 0.1;
      }
      t += /[.!?]$/.test(word) ? 0.2 : /,$/.test(word) ? 0.12 : 0.035;
    }
  }
  return t;
}

// ---------- Starting up, and the switch ----------
export function soundOn(): boolean { return on; }
export function setSound(want: boolean) {
  on = want;
  try { localStorage.setItem(KEY, want ? "on" : "off"); } catch { /* storage blocked: it works until the page is closed */ }
  if (!want) { loops.forEach((l, n) => endLoop(n, l)); [...tagged.keys()].forEach(hush); }
  if (master && ctx) master.gain.setTargetAtTime(want ? LOUDNESS : 0, ctx.currentTime, 0.02);
}

function wake() {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC({ latencyHint: "interactive" });
      master = ctx.createGain(); master.gain.value = on ? LOUDNESS : 0;
      const squash = ctx.createDynamicsCompressor();          // keeps ten things at once from crackling
      squash.threshold.value = -14; squash.ratio.value = 6; squash.attack.value = 0.003; squash.release.value = 0.12;
      // A soft ceiling after it: whatever is left over is rounded off instead of being chopped flat (chopping is what crackles).
      const ceiling = ctx.createWaveShaper(), N = 1025, top = 3;   // the curve covers -3 to 3
      ceiling.curve = Float32Array.from({ length: N }, (_, i) => { const v = (i / (N - 1) * 2 - 1) * top, a = Math.abs(v); return Math.sign(v) * (a < 0.6 ? a : 0.6 + 0.36 * Math.tanh((a - 0.6) / 0.36)); });
      const fit = ctx.createGain(); fit.gain.value = 1 / top;
      master.connect(squash); squash.connect(fit); fit.connect(ceiling); ceiling.connect(ctx.destination);
    }
    if (ctx.state !== "running" && !document.hidden) void ctx.resume().then(flush).catch(() => { /* not allowed yet: the next touch tries again */ });
  } catch { ctx = null; /* no sound on this device */ }
}

export function setupSound() {
  for (const e of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) window.addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (!ctx) return; if (document.hidden) void ctx.suspend(); else wake(); });
  // Work the sounds out a few at a time while the menu is up, so the first jump never waits for its sound.
  let i = 0;
  const some = () => {
    const stop = performance.now() + 6;
    while (i < NAMES.length && performance.now() < stop) { if (!ready.has(NAMES[i])) numbers(NAMES[i]); i++; }
    if (i < NAMES.length) setTimeout(some, 12);
  };
  setTimeout(some, 300);
  if (new URLSearchParams(location.search).has("debug")) {
    log = [];
    (window as unknown as { __sfx: unknown }).__sfx = { log, names: NAMES, state: () => ({ ctx: ctx?.state ?? "none", voices, loops: [...loops.keys()], on, master }), play, feed, speak };
  }
}
