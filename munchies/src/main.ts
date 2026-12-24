// Munchies (prototype). Starts the game inside the page's #game box and keeps the picture fitted to the screen.

import Phaser from "phaser";
import "@fontsource/press-start-2p/latin-400.css"; // the arcade letters (latin characters only, to keep the download small)
import "./style.css";
import { H, MIN_W, MAX_W } from "./view";
import { setupInput } from "./input";
import { wirePage } from "./shell";
import { setupSound } from "./sound/engine";
import { Boot } from "./scenes/Boot";
import { Menu } from "./scenes/Menu";
import { Shop } from "./scenes/Shop";
import { Level } from "./scenes/Level";
import { Hud } from "./scenes/Hud";
import { Cook } from "./scenes/Cook";
import { Verdict } from "./scenes/Verdict";
import { Pickup } from "./scenes/Pickup";

setupInput();
setupSound();

// Wait for the arcade font before drawing, or the first screen's letters come out in a fallback font.
// If the font is slow or blocked, start anyway after 2.5 seconds.
async function fontReady() {
  try {
    await Promise.race([
      document.fonts.load('16px "Press Start 2P"'),
      new Promise(r => setTimeout(r, 2500)),
    ]);
  } catch { /* start anyway */ }
}

// ---------- Fitting the picture to the screen ----------
// The page's stylesheet decides how big the #game box is (the whole screen when the phone is sideways).
// The canvas fills that box, as long as its shape stays between 3:2 and 3:1, and is drawn at the screen's
// real pixels (no stretching), up to a sensible limit so weak phones are not overloaded.
const MAX_REAL_H = 1440, MAX_REAL_W = 4096;

function canvasCssSize(box: HTMLElement) {
  const r = box.getBoundingClientRect();
  const bw = Math.max(r.width, 90), bh = Math.max(r.height, 60);
  const shape = Math.min(MAX_W / H, Math.max(MIN_W / H, bw / bh));
  const cssH = Math.min(bh, bw / shape);
  return { cssW: cssH * shape, cssH };
}

function realSize(w: number, h: number) {
  const k = Math.min(1, MAX_REAL_H / h, MAX_REAL_W / w);
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
}

function startGame() {
  const box = document.getElementById("game") as HTMLElement;
  const dpr = () => window.devicePixelRatio || 1;
  const first = canvasCssSize(box), firstReal = realSize(first.cssW * dpr(), first.cssH * dpr());

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: firstReal.w,
    height: firstReal.h,
    backgroundColor: "#0b0916",
    smoothPixelArt: true, // blocky pixels stay crisp at any zoom, without shimmering when the view scrolls
    // smoothPixelArt also asks the graphics chip to smooth every edge a second time (4x the work per pixel).
    // At a phone's full resolution that costs speed and battery for nothing we can see, so it is switched back off.
    callbacks: { preBoot: g => { (g.config as unknown as { antialiasGL: boolean }).antialiasGL = false; } },
    banner: false,
    input: { activePointers: 3 },
    audio: { noAudio: true }, // the game has its own small sound player (sound/engine.ts); Phaser's is not needed
    scale: { mode: Phaser.Scale.NONE, autoRound: false, expandParent: false },
    // 120 physics steps a second: smooth on 120 Hz phone screens, and the same game on 60 Hz ones.
    physics: { default: "arcade", arcade: { gravity: { x: 0, y: 1000 }, fps: 120, debug: false } },
    scene: [Boot, Menu, Shop, Level, Hud, Cook, Verdict, Pickup],
  });

  // The exact number of real screen pixels the canvas covers, when the browser can tell us (Chrome can).
  let exact: { cssW: number; cssH: number; w: number; h: number } | null = null;

  function fit() {
    const canvas = game.canvas;
    if (!canvas) return;
    const { cssW, cssH } = canvasCssSize(box);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    const known = exact && Math.abs(exact.cssW - cssW) < 0.02 && Math.abs(exact.cssH - cssH) < 0.02;
    const real = known && exact ? realSize(exact.w, exact.h) : realSize(cssW * dpr(), cssH * dpr());
    if (real.w !== game.scale.width || real.h !== game.scale.height) game.scale.resize(real.w, real.h);
    else game.scale.refresh(); // same size, but the canvas may have moved: keeps taps landing in the right place
  }

  const watch = () => {
    fit();
    new ResizeObserver(fit).observe(box);
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    document.addEventListener("fullscreenchange", () => setTimeout(fit, 80));
    try {
      new ResizeObserver(entries => {
        const e = entries[entries.length - 1];
        const d = e.devicePixelContentBoxSize?.[0], c = e.contentBoxSize?.[0];
        if (!d || !c) return;
        // Only trust it when it agrees (within a pixel or two) with size x pixel-ratio; some browsers and test tools report it wrongly.
        const ok = Math.abs(d.inlineSize - c.inlineSize * dpr()) < 2 && Math.abs(d.blockSize - c.blockSize * dpr()) < 2;
        exact = ok ? { cssW: c.inlineSize, cssH: c.blockSize, w: d.inlineSize, h: d.blockSize } : null;
        fit();
      }).observe(game.canvas, { box: "device-pixel-content-box" });
    } catch { /* older browsers: the rounded size is used instead */ }
  };
  // Phaser sets itself up at once when the page is already loaded, so "boot" may have happened before we could listen for it.
  if (game.isBooted) watch(); else game.events.once("boot", watch);

  wirePage(game);

  // For the automated screenshot checks only: ?debug exposes the game object. Players never need it.
  if (new URLSearchParams(location.search).has("debug")) (window as unknown as { __munchies: Phaser.Game }).__munchies = game;
}

fontReady().then(startGame);
