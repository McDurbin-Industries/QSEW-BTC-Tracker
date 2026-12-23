// The mission's on-screen display (hearts, crumbs, messages). It is its own scene, drawn on top of the mission,
// so it stays put in the corners of the screen while the mission's camera moves and zooms.

import Phaser from "phaser";
import { uiCamera } from "../view";

export class Hud extends Phaser.Scene {
  constructor() { super("hud"); }
  create() {
    uiCamera(this, false); // x = 0 is the left edge of the screen, viewW(this) is the right edge
  }
}
