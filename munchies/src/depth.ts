// The 3D setting: Auto, On or Off, remembered on this device.
//   Auto: 3D, unless this device can't draw it, asks for less movement, or turned out to be too slow for it this visit.
//   On:   3D whenever the device can draw it at all, however slowly.
//   Off:  the flat kitchen.
// It only changes how the kitchen is DRAWN. Where everything is, and how the game plays, is the same either way.

import Phaser from "phaser";

export type DepthMode = "auto" | "on" | "off";
const KEY = "munchies.depth", ORDER: DepthMode[] = ["auto", "on", "off"];

const read = (): DepthMode => {
  try { const v = localStorage.getItem(KEY); return ORDER.includes(v as DepthMode) ? v as DepthMode : "auto"; } catch { return "auto"; }
};
let mode: DepthMode = read();
let tooSlow = false; // Auto found this device too slow; it stays flat until the page is opened again or the button is pressed

export const depthMode = () => mode;

/** The next setting in the row: Auto, On, Off, and round again. */
export function nextDepth(): DepthMode {
  mode = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
  tooSlow = false;
  try { localStorage.setItem(KEY, mode); } catch { /* private window: it holds until the page is closed */ }
  return mode;
}

/** Can this device draw 3D at all? (Phaser falls back to plain drawing where there is no WebGL.) */
export const canDepth = (game: Phaser.Game) => game.renderer?.type === Phaser.WEBGL;

/** Should the kitchen be drawn in 3D right now? */
export function depthOn(game: Phaser.Game): boolean {
  if (!canDepth(game) || mode === "off") return false;
  return mode === "on" || (!tooSlow && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

// ---------- Auto's stopwatch ----------
// Counts real pictures per second over stretches of 3 seconds. The first stretch is thrown away (things are still loading).
const STRETCH = 3000, TOO_FEW = 50;
let last = 0, spent = 0, frames = 0, warm = false;

/** Start counting afresh: a new shift, or the setting changed. */
export function resetWatch() { last = 0; spent = 0; frames = 0; warm = false; }

/** Call once for every picture drawn in 3D. Answers true, once, when Auto decides this device is too slow. */
export function watchSpeed(now: number): boolean {
  const gap = now - last; last = now;
  if (mode !== "auto" || tooSlow) return false;
  if (gap <= 0 || gap > 1000) { spent = 0; frames = 0; return false; } // paused, or the page was hidden: that is not slowness
  spent += gap; frames++;
  if (spent < STRETCH) return false;
  const fps = frames * 1000 / spent;
  spent = 0; frames = 0;
  if (!warm) { warm = true; return false; }
  if (fps >= TOO_FEW) return false;
  tooSlow = true;
  return true;
}
