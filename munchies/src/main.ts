// Munchies (prototype). Starts the game inside the page's #game box.

import Phaser from "phaser";
import "@fontsource/press-start-2p/latin-400.css"; // the arcade letters (latin characters only, to keep the download small)
import "./style.css";
import { W, H } from "./ui";
import { setupInput } from "./input";
import { Boot } from "./scenes/Boot";
import { Menu } from "./scenes/Menu";
import { Level } from "./scenes/Level";
import { Cook } from "./scenes/Cook";
import { Verdict } from "./scenes/Verdict";

setupInput();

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

function startGame() {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: W,
    height: H,
    backgroundColor: "#0b0916",
    pixelArt: true,
    banner: false,
    input: { activePointers: 3 },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: "arcade", arcade: { gravity: { x: 0, y: 1000 }, debug: false } },
    scene: [Boot, Menu, Level, Cook, Verdict],
  });

  // Pause button: freezes the mission or the cooking. Leaving the page (switching apps) also pauses; Phaser does that on its own.
  const pauseBtn = document.getElementById("pauseBtn") as HTMLButtonElement;
  const PAUSABLE = ["level", "cook"];
  function showPaused(on: boolean) {
    pauseBtn.setAttribute("aria-pressed", String(on));
    pauseBtn.textContent = on ? "Resume" : "Pause";
  }
  pauseBtn.addEventListener("click", () => {
    const paused = PAUSABLE.find(k => game.scene.isPaused(k));
    if (paused) { game.scene.resume(paused); showPaused(false); return; }
    const running = PAUSABLE.find(k => game.scene.isActive(k));
    if (running) { game.scene.pause(running); showPaused(true); }
  });
  // Menu and results screens have nothing to pause, so the button always reads "Pause" there.
  game.events.on("step", () => { if (pauseBtn.getAttribute("aria-pressed") === "true" && !PAUSABLE.some(k => game.scene.isPaused(k))) showPaused(false); });

  // For the automated screenshot checks only: ?debug exposes the game object. Players never need it.
  if (new URLSearchParams(location.search).has("debug")) (window as unknown as { __munchies: Phaser.Game }).__munchies = game;
}

fontReady().then(startGame);
