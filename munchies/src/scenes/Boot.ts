// Loads the logo and draws all the pixel art once, then opens the menu.

import Phaser from "phaser";
import { makeArt } from "../art";

export class Boot extends Phaser.Scene {
  constructor() { super("boot"); }
  preload() { this.load.image("logo", "./munchies-logo.png"); } // the owner's logo, used exactly as supplied
  create() {
    makeArt(this);
    this.textures.get("logo").setFilter(Phaser.Textures.FilterMode.NEAREST); // keep the logo's pixels crisp
    this.scene.start("menu");
  }
}
