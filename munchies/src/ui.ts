// Shared look for text and buttons, so every screen matches.

import Phaser from "phaser";

export const W = 640, H = 360; // the game's own drawing size; it is stretched to fit the screen

export function text(scene: Phaser.Scene, x: number, y: number, s: string, size = 14, color = "#f4efe6", align: "left" | "center" | "right" = "left") {
  const t = scene.add.text(x, y, s, {
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    fontSize: size + "px", fontStyle: "bold", color, align,
    stroke: "#1d1a22", strokeThickness: Math.max(2, Math.round(size / 5)),
    resolution: 3, // sharper letters when the game is stretched on a big phone screen
  });
  if (align === "center") t.setOrigin(0.5, 0);
  if (align === "right") t.setOrigin(1, 0);
  return t;
}

/** A paper-cut-out button. Tap or click it. */
export function button(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onPress: () => void, color = 0xffb21e) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const draw = (down: boolean) => {
    g.clear();
    const o = down ? 2 : 0;
    g.fillStyle(0x000000, 0.25); g.fillRect(-w / 2 + 4, -h / 2 + 5, w, h);
    g.fillStyle(0xfbf7ee, 1); g.fillRect(-w / 2 - 3 + o, -h / 2 - 3 + o, w + 6, h + 6);
    g.fillStyle(0x1d1a22, 1); g.fillRect(-w / 2 - 1 + o, -h / 2 - 1 + o, w + 2, h + 2);
    g.fillStyle(color, 1); g.fillRect(-w / 2 + o, -h / 2 + o, w, h);
    g.fillStyle(0xffffff, 0.2); g.fillRect(-w / 2 + o, -h / 2 + o, w, 5);
    t.setPosition(o, -9 + o);
  };
  const t = text(scene, 0, 0, label, 16, "#1d1a22", "center").setStroke("#1d1a22", 0);
  c.add([g, t]);
  draw(false);
  c.setSize(w + 6, h + 6);
  c.setInteractive({ useHandCursor: true });
  c.on("pointerdown", () => draw(true));
  c.on("pointerout", () => draw(false));
  c.on("pointerup", () => { draw(false); onPress(); });
  return c;
}
