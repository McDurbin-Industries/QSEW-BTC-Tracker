// The one place that knows how the game picture is fitted to the screen.
//
// The game always shows 360 "logical" pixels from top to bottom. How much it shows from left to right
// depends on the shape of the screen: 540 on an upright phone, up to 1080 on a very wide phone held sideways
// (a Galaxy Z Flip 6 in full screen shows 880). The picture itself is drawn at the screen's real resolution,
// and each screen's camera is zoomed to match, so the art and the letters stay sharp.
//
// Rules for the scenes:
//   - Never assume the view is 640 wide. Ask viewW(scene).
//   - Menu-like screens call uiCamera(scene) and lay things out inside a 540 x 360 area (x 0..540, y 0..360).
//     That area is kept centred; wider screens just show more background left and right.
//   - The shift (Level.ts) moves its own camera with setLeft(scene, cam, left) (or calls worldCamera(scene));
//     its on-screen display (hearts and so on) lives in its own scene, "hud".
//   - Do not use setScrollFactor(0) with these cameras: the zoom is centred, so it would land in the wrong place.

import Phaser from "phaser";

export const H = 360;        // logical height of the view, always
export const SAFE_W = 540;   // menus are laid out inside 540 x 360, which fits every screen shape
export const MIN_W = 540;    // narrowest view (3:2), used on an upright phone
export const MAX_W = 1080;   // widest view (3:1)

/** How many real canvas pixels one logical pixel covers right now (exactly 3 on a Galaxy Z Flip 6 in full screen). */
export function zoomOf(scene: Phaser.Scene): number { return scene.scale.height / H; }

/** How many logical pixels are visible from left to right, right now (540 to 1080). */
export function viewW(scene: Phaser.Scene): number { return scene.scale.width / zoomOf(scene); }

/** Calls cb every time the screen changes size or shape (turning the phone, full screen), until the scene shuts down. */
export function onResize(scene: Phaser.Scene, cb: () => void) {
  scene.scale.on("resize", cb);
  scene.events.once("shutdown", () => scene.scale.off("resize", cb));
}

/**
 * Zooms the camera to fit and moves it so that logical point (left, 0) is the top-left corner of the screen.
 * (Phaser zooms a camera around its middle, so the scroll has to make up for that.)
 * The shift uses this every frame to move its own camera: left = how far along the kitchen the view starts.
 */
export function setLeft(scene: Phaser.Scene, cam: Phaser.Cameras.Scene2D.Camera, left: number) {
  const z = zoomOf(scene);
  cam.setZoom(z);
  cam.setScroll(left - (scene.scale.width / 2) * (1 - 1 / z), -(scene.scale.height / 2) * (1 - 1 / z));
}

/**
 * Camera for menu-like screens. Lay things out with x from 0 to 540 and y from 0 to 360.
 * With centred = true (the default) that 540-wide area sits in the middle of the screen, and on wider screens
 * more background shows on both sides, so draw backgrounds from x = -270 to x = 810.
 * With centred = false, x = 0 is the left edge of the screen and viewW(scene) is the right edge
 * (used by the shift's on-screen display, which hugs the corners).
 */
export function uiCamera(scene: Phaser.Scene, centred = true): Phaser.Cameras.Scene2D.Camera {
  const cam = scene.cameras.main;
  const apply = () => setLeft(scene, cam, centred ? -(viewW(scene) - SAFE_W) / 2 : 0);
  apply();
  onResize(scene, apply);
  return cam;
}

/** Camera for the shift: zoomed to fit, free to follow the player. Set bounds and following as usual, in logical pixels. */
export function worldCamera(scene: Phaser.Scene): Phaser.Cameras.Scene2D.Camera {
  const cam = scene.cameras.main;
  const apply = () => cam.setZoom(zoomOf(scene));
  apply();
  onResize(scene, apply);
  return cam;
}

/**
 * Parts of the picture that may sit under a camera hole or a rounded screen corner, in logical pixels.
 * Keep hearts, counters and buttons inside these margins. Usually all zero; non-zero mostly in full screen.
 */
export function safeInsets(scene: Phaser.Scene): { l: number; r: number; t: number; b: number } {
  const probe = document.getElementById("safeProbe");
  const canvas = scene.game.canvas;
  if (!probe || !canvas) return { l: 0, r: 0, t: 0, b: 0 };
  const s = getComputedStyle(probe), c = canvas.getBoundingClientRect();
  if (c.height < 1) return { l: 0, r: 0, t: 0, b: 0 };
  const perLogical = c.height / H; // CSS pixels per logical pixel
  const px = (v: string) => parseFloat(v) || 0;
  return {
    l: Math.max(0, px(s.paddingLeft) - c.left) / perLogical,
    r: Math.max(0, px(s.paddingRight) - (window.innerWidth - c.right)) / perLogical,
    t: Math.max(0, px(s.paddingTop) - c.top) / perLogical,
    b: Math.max(0, px(s.paddingBottom) - (window.innerHeight - c.bottom)) / perLogical,
  };
}
