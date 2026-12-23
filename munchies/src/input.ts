// One shared set of "is this button held?" flags, fed by the keyboard and by the on-screen phone buttons.

export type Key = "left" | "right" | "up" | "down" | "jump" | "shoot";

const held: Record<Key, boolean> = { left: false, right: false, up: false, down: false, jump: false, shoot: false };
// Presses that happened since the game last asked, so a very quick tap is never missed.
const tapped: Record<Key, boolean> = { left: false, right: false, up: false, down: false, jump: false, shoot: false };

const KEYS: Record<string, Key> = {
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  KeyZ: "jump", Space: "jump", KeyK: "jump",
  KeyX: "shoot", KeyJ: "shoot", Enter: "shoot",
};

function press(k: Key, on: boolean) {
  if (on && !held[k]) tapped[k] = true;
  held[k] = on;
}

export function isDown(k: Key): boolean { return held[k]; }

/** True once per press: reading it clears it. */
export function wasTapped(k: Key): boolean {
  const t = tapped[k];
  tapped[k] = false;
  return t;
}

export function clearAll() {
  (Object.keys(held) as Key[]).forEach(k => { held[k] = false; tapped[k] = false; });
  document.querySelectorAll("#pad button.on").forEach(b => b.classList.remove("on"));
}

export function setupInput() {
  window.addEventListener("keydown", e => {
    const k = KEYS[e.code];
    if (!k) return;
    e.preventDefault();                 // stop the page scrolling on arrows or Space
    if (!e.repeat) press(k, true);
  });
  window.addEventListener("keyup", e => { const k = KEYS[e.code]; if (k) press(k, false); });
  window.addEventListener("blur", clearAll); // switching apps must not leave a button stuck down

  // Phone buttons. Each finger is tracked on its own, so you can run, aim and shoot at the same time.
  document.querySelectorAll<HTMLButtonElement>("#pad button[data-key]").forEach(btn => {
    const k = btn.dataset.key as Key;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch { /* older phones: fine without it */ }
      btn.classList.add("on");
      press(k, true);
    };
    const up = (e: PointerEvent) => {
      e.preventDefault();
      btn.classList.remove("on");
      press(k, false);
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("lostpointercapture", up);
    btn.addEventListener("contextmenu", e => e.preventDefault()); // long-press must not open a menu
  });
}
