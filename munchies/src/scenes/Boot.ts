// Loads the logo and draws all the pixel art once, then opens the menu.

import Phaser from "phaser";
import { makeArt, brickTile } from "../art";

export class Boot extends Phaser.Scene {
  constructor() { super("boot"); }
  preload() { this.load.image("logo", "./munchies-logo.png"); } // the owner's logo, used exactly as supplied
  create() {
    makeArt(this);
    brickTile(this); // the purple wall, used by every screen
    this.scene.start("menu");
  }
}
