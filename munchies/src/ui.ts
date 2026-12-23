// Shared look for text and buttons, so every screen matches.
// Look: the Munchies team's site: yellow arcade lettering with a dark outline, red buttons with yellow text.

import Phaser from "phaser";

export const W = 640, H = 360; // the game's own drawing size; it is stretched to fit the screen

export const ARCADE_FONT = "'Press Start 2P', monospace"; // pixel arcade letters (SIL Open Font License 1.1)
const PLAIN_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const YELLOW = "#ffd23f", RED = "#d2322a", INK = "#14121a", CREAM = "#f4efe6", DIM = "#b9b2d0";

/**
 * Plain readable text, for sentences (the Chef's lines, instructions).
 * Pass arcade = true for short arcade-style labels instead.
 */
export function text(scene: Phaser.Scene, x: number, y: number, s: string, size = 14, color = CREAM, align: "left" | "center" | "right" = "left", arcade = false) {
  const t = scene.add.text(x, y, s, {
    fontFamily: arcade ? ARCADE_FONT : PLAIN_FONT,
    fontSize: size + "px", fontStyle: arcade ? "normal" : "bold", color, align,
    stroke: INK, strokeThickness: arcade ? Math.max(3, Math.round(size / 3)) : Math.max(2, Math.round(size / 5)),
    lineSpacing: arcade ? Math.round(size * 0.5) : 0,
    resolution: 3, // sharper letters when the game is stretched on a big phone screen
  });
  if (align === "center") t.setOrigin(0.5, 0);
  if (align === "right") t.setOrigin(1, 0);
  return t;
}

/** Short arcade-style label: titles, the HUD, scores. The font is wide, so keep sizes about 8 to 16. */
export function arcade(scene: Phaser.Scene, x: number, y: number, s: string, size = 12, color = YELLOW, align: "left" | "center" | "right" = "left") {
  return text(scene, x, y, s, size, color, align, true);
}

/** Red arcade button with yellow letters. Tap or click it. Pass another colour for a quieter button (letters turn dark). */
export function button(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onPress: () => void, color = 0xd2322a) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const red = color === 0xd2322a;
  const t = text(scene, 0, 0, label.toUpperCase(), Math.min(14, Math.floor(h / 3.2)), red ? YELLOW : INK, "center", true);
  if (!red) t.setStroke(INK, 0);
  const draw = (down: boolean) => {
    g.clear();
    const o = down ? 3 : 0;
    g.fillStyle(0x000000, 0.4); g.fillRect(-w / 2 + 4, -h / 2 + 5, w, h);
    g.fillStyle(0x14121a, 1); g.fillRect(-w / 2 - 3 + o, -h / 2 - 3 + o, w + 6, h + 6);
    g.fillStyle(color, 1); g.fillRect(-w / 2 + o, -h / 2 + o, w, h);
    g.fillStyle(0xffffff, 0.18); g.fillRect(-w / 2 + o, -h / 2 + o, w, 4);
    g.fillStyle(0x000000, 0.22); g.fillRect(-w / 2 + o, h / 2 - 4 + o, w, 4);
    t.setPosition(o, -t.height / 2 + o);
  };
  c.add([g, t]);
  draw(false);
  c.setSize(w + 6, h + 6);
  c.setInteractive({ useHandCursor: true });
  c.on("pointerdown", () => draw(true));
  c.on("pointerout", () => draw(false));
  c.on("pointerup", () => { draw(false); onPress(); });
  return c;
}
