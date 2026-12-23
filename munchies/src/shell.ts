// Things about the page around the game (not the game itself):
// which screen is showing, full screen, pause, and the phone's buzz.

import type Phaser from "phaser";

/** Tells the page which game screen is showing ("menu", "level", "cook", "verdict"), so the page can show or hide the thumb controls. */
export function markScene(name: string) { document.body.dataset.scene = name; }

/** True on phones and tablets (finger input), false with a mouse. */
export function isTouch(): boolean { return matchMedia("(hover: none), (pointer: coarse)").matches; }

/** A short buzz on phones that support it (Android). Does nothing elsewhere. */
export function vibrate(pattern: number | number[]) {
  try { if ("vibrate" in navigator) navigator.vibrate(pattern); } catch { /* not allowed right now: fine */ }
}

export function canFullscreen(): boolean { return document.fullscreenEnabled === true; }
export function isFullscreen(): boolean { return document.fullscreenElement != null; }

/**
 * Full screen on or off. Going full screen also turns the picture sideways (landscape), because the game is
 * made for that, unless the phone is half-folded (Flex mode), where it stays as it is.
 */
export async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) { await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    const posture = (navigator as unknown as { devicePosture?: { type?: string } }).devicePosture?.type;
    const lock = (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock;
    if (posture !== "folded" && lock) await lock.call(screen.orientation, "landscape").catch(() => { /* not supported here: stays as held */ });
  } catch { /* the browser said no (some phones, some settings): the game still plays in the page */ }
}

/** Wires the page's own buttons (pause, full screen) to the game. */
export function wirePage(game: Phaser.Game) {
  // Pause: freezes the mission or the cooking. Leaving the page (switching apps) also pauses; Phaser does that on its own.
  const pauseBtn = document.getElementById("pauseBtn") as HTMLButtonElement | null;
  const pausedBox = document.getElementById("paused");
  const PAUSABLE = ["level", "cook"];
  const showPaused = (on: boolean) => {
    document.body.classList.toggle("is-paused", on);
    if (pauseBtn) { pauseBtn.setAttribute("aria-pressed", String(on)); pauseBtn.setAttribute("aria-label", on ? "Resume" : "Pause"); }
    if (pausedBox) pausedBox.hidden = !on;
  };
  const togglePause = () => {
    const paused = PAUSABLE.find(k => game.scene.isPaused(k));
    if (paused) { game.scene.resume(paused); showPaused(false); return; }
    const running = PAUSABLE.find(k => game.scene.isActive(k));
    if (running) { game.scene.pause(running); showPaused(true); }
  };
  pauseBtn?.addEventListener("click", togglePause);
  pausedBox?.addEventListener("click", togglePause);
  // Menu and results screens have nothing to pause, so the paused look is cleared there.
  game.events.on("step", () => { if (document.body.classList.contains("is-paused") && !PAUSABLE.some(k => game.scene.isPaused(k))) showPaused(false); });

  // Full screen button: only shown where the browser can do it.
  const fsBtn = document.getElementById("fsBtn") as HTMLButtonElement | null;
  if (fsBtn && canFullscreen()) {
    fsBtn.hidden = false;
    fsBtn.addEventListener("click", () => { void toggleFullscreen(); });
    document.addEventListener("fullscreenchange", () => {
      fsBtn.setAttribute("aria-pressed", String(isFullscreen()));
      document.body.classList.toggle("is-fullscreen", isFullscreen());
    });
  }
}
