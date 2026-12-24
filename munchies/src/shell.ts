// Things about the page around the game (not the game itself):
// which screen is showing, full screen, pause, and the phone's buzz.

import type Phaser from "phaser";
import { clearAll } from "./input";
import { play, soundOn, setSound } from "./sound/engine";
import { canDepth, depthMode, depthOn, nextDepth } from "./depth";

/**
 * Tells the page which game screen is showing ("menu", "level", "cook", "verdict"), so the page can show or hide
 * the thumb controls. Moving to another screen also lets go of every held button.
 */
export function markScene(name: string) {
  if (document.body.dataset.scene === name) return;
  document.body.dataset.scene = name;
  clearAll();
}

/** True on phones and tablets (finger input), false with a mouse. */
export function isTouch(): boolean { return matchMedia("(hover: none), (pointer: coarse)").matches; }

/** A short buzz on phones that support it (Android). Does nothing elsewhere. */
export function vibrate(pattern: number | number[]) {
  try { if ("vibrate" in navigator) navigator.vibrate(pattern); } catch { /* not allowed right now: fine */ }
}

export function canFullscreen(): boolean { return document.fullscreenEnabled === true && typeof document.documentElement.requestFullscreen === "function"; }
export function isFullscreen(): boolean { return document.fullscreenElement != null; }

/**
 * Full screen on or off. Going full screen also turns the picture sideways (landscape), because the game is
 * made for that, unless the phone is half-folded (Flex mode), where it stays as it is.
 */
export async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) { await document.exitFullscreen(); return; }
    if (!canFullscreen()) return;
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    const posture = (navigator as unknown as { devicePosture?: { type?: string } }).devicePosture?.type;
    const lock = (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock;
    if (posture !== "folded" && lock) await lock.call(screen.orientation, "landscape").catch(() => { /* not supported here: stays as held */ });
  } catch { /* the browser said no (some phones, some settings): the game still plays in the page */ }
}

/** Wires the page's own buttons (sound, pause, full screen) to the game. */
export function wirePage(game: Phaser.Game) {
  // ---------- Pause ----------
  // Freezes the shift or the frying and covers the stage with "Paused. Tap to carry on".
  // It also pauses by itself when you leave the page or turn the phone, so nothing happens while you are not ready.
  const pauseBtn = document.getElementById("pauseBtn") as HTMLButtonElement | null;
  const pausedBox = document.getElementById("paused");
  const PAUSABLE = ["level", "cook"];
  const showPaused = (on: boolean) => {
    document.body.classList.toggle("is-paused", on);
    if (pauseBtn) {
      pauseBtn.setAttribute("aria-pressed", String(on));
      pauseBtn.setAttribute("aria-label", on ? "Carry on" : "Pause");
      pauseBtn.title = on ? "Carry on" : "Pause";
    }
    if (pausedBox) pausedBox.hidden = !on;
  };
  const pause = () => {
    if (PAUSABLE.some(k => game.scene.isPaused(k))) return;
    const running = PAUSABLE.find(k => game.scene.isActive(k));
    if (!running) return;
    game.scene.pause(running);
    clearAll();
    showPaused(true);
  };
  const resume = () => {
    const paused = PAUSABLE.find(k => game.scene.isPaused(k));
    if (paused) game.scene.resume(paused);
    clearAll();
    showPaused(false);
  };
  const togglePause = () => { if (PAUSABLE.some(k => game.scene.isPaused(k))) { play("resume"); resume(); } else { play("pause"); pause(); } };
  pauseBtn?.addEventListener("click", () => { togglePause(); pauseBtn.blur(); });
  pausedBox?.addEventListener("click", () => { play("resume"); resume(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  try { screen.orientation?.addEventListener("change", pause); } catch { /* very old browsers: no automatic pause on turning */ }
  // Menu and results screens have nothing to pause, so the paused look is cleared there.
  game.events.on("step", () => { if (document.body.classList.contains("is-paused") && !PAUSABLE.some(k => game.scene.isPaused(k))) showPaused(false); });

  // ---------- Sound on or off (remembered on this device) ----------
  const sndBtn = document.getElementById("sndBtn") as HTMLButtonElement | null;
  const syncSnd = () => {
    if (!sndBtn) return;
    const on = soundOn();
    sndBtn.setAttribute("aria-pressed", String(!on)); // lit up while the sound is off
    sndBtn.setAttribute("aria-label", on ? "Sound is on. Turn it off" : "Sound is off. Turn it on");
    sndBtn.title = on ? "Sound on" : "Sound off";
  };
  sndBtn?.addEventListener("click", () => { setSound(!soundOn()); syncSnd(); play("soundOn"); sndBtn.blur(); });
  syncSnd();
  document.querySelectorAll(".bar .back, #fsBtn").forEach(b => b.addEventListener("pointerdown", () => play("press")));

  // ---------- 3D kitchen: Auto, On or Off (remembered on this device) ----------
  const d3Btn = document.getElementById("d3Btn") as HTMLButtonElement | null;
  const syncD3 = () => {
    if (!d3Btn) return;
    const m = depthMode(), now = depthOn(game) ? "3D is showing" : "the flat kitchen is showing";
    d3Btn.hidden = !canDepth(game);   // nothing to switch on a device that can't draw 3D
    d3Btn.dataset.mode = m;
    (d3Btn.querySelector(".state") as HTMLElement).textContent = m.toUpperCase();
    d3Btn.setAttribute("aria-label", `3D kitchen: ${m}. Right now ${now}. Tap to change`);
    d3Btn.title = `3D kitchen: ${m}`;
  };
  d3Btn?.addEventListener("click", () => {
    nextDepth(); play("press");
    const level = game.scene.getScene("level") as unknown as { dressKitchen(): void } | null;
    if (level && (game.scene.isActive("level") || game.scene.isPaused("level"))) level.dressKitchen();
    syncD3(); d3Btn.blur();
  });
  game.events.on("depth", syncD3);    // Auto changed its mind
  if (game.isBooted) syncD3(); else game.events.once("ready", syncD3);

  // ---------- Full screen ----------
  // The button is only shown where the browser can do it (not on iPhones, for example).
  const fsBtn = document.getElementById("fsBtn") as HTMLButtonElement | null;
  const syncFs = () => {
    const on = isFullscreen();
    document.body.classList.toggle("is-fullscreen", on);
    if (fsBtn) {
      fsBtn.setAttribute("aria-pressed", String(on));
      fsBtn.setAttribute("aria-label", on ? "Leave full screen" : "Full screen");
      fsBtn.title = on ? "Leave full screen" : "Full screen";
    }
  };
  document.addEventListener("fullscreenchange", syncFs);
  document.addEventListener("fullscreenerror", syncFs);
  if (canFullscreen()) {
    document.body.classList.add("can-fs");
    if (fsBtn) {
      fsBtn.hidden = false;
      fsBtn.addEventListener("click", () => { void toggleFullscreen(); fsBtn.blur(); });
    }
  }
  syncFs();
}
