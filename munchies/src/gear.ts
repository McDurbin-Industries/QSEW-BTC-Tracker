// What Fries Guy can own: the rules, the prices, and what each thing does. No drawing in this file.
//
// These numbers are first choices made while building (the owner said: decide now, finalise later).
// To change a price, a level or what a bag holds, change it here; every screen reads from this file.

import { type Save, type BagKey, levelOf } from "./save";

/**
 * Hearts. The owner's rule, in his words (2026-12-23): "3 hearts is one life. There are 5 lives per game", and then:
 * "When i said 5 lives per game i meant in total i have 15 hearts." So: one pool of 15 hearts for the whole shift,
 * shown as five groups of three. Nothing in the game adds to it.
 */
export const HEARTS_PER_LIFE = 3;
export const LIVES = 5;
export const HEARTS = HEARTS_PER_LIFE * LIVES;

/** Potato Chef hands over the hot sauce at this level. It is free, and the only free item in the game. */
export const SAUCE_LEVEL = 3;
/** From this level a pair of tongs is hidden in the kitchen. It is found, never bought, and can be missed. */
export const TONGS_LEVEL = 4;
/** Munchies (the game money) start at this level, so this is also when the shop becomes useful. */
export const MUNCHIES_LEVEL = 5;

/** Gear sold in the shop for Munchies. Once bought it is always on. */
export type ShopKey = "mitts" | "drink" | "torch";
export const GEAR: { key: ShopKey; name: string; price: number; does: string }[] = [
  { key: "mitts", name: "Oven mitts", price: 30, does: "Hot grease dripping from above can't burn you." },
  { key: "drink", name: "Energy drink", price: 60, does: "Tap Jump in the air to jump once more." },
  { key: "torch", name: "Blowtorch", price: 100, does: "While you shoot, it burns whatever is right in front of you." },
];

/** Munchies inside each kind of bag. Bags only hold Munchies once Munchies have started (MUNCHIES_LEVEL). */
export const BAG_MUNCHIES: Record<BagKey, number> = { common: 2, rare: 5, epic: 10, legendary: 25 };

/** Everything the shift needs to know about what Fries Guy has with him. */
export interface Kit { sauce: boolean; tongs: boolean; mitts: boolean; drink: boolean; torch: boolean }
export function kitOf(s: Save): Kit {
  return { sauce: levelOf(s.xp) >= SAUCE_LEVEL, tongs: s.gear.tongs, mitts: s.gear.mitts, drink: s.gear.drink, torch: s.gear.torch };
}

/** The answer to "can I buy this?": yes ("ok"), already yours, your level is too low, or not enough Munchies. */
export type Buy = "ok" | "owned" | "level" | "poor";

export function canBuyGear(s: Save, key: ShopKey): Buy {
  const item = GEAR.find(g => g.key === key);
  if (!item) return "level";
  if (s.gear[key]) return "owned";
  if (levelOf(s.xp) < MUNCHIES_LEVEL) return "level";
  return s.munchies >= item.price ? "ok" : "poor";
}
/** Buys the gear if allowed (takes the Munchies and marks it yours). The caller saves. */
export function buyGear(s: Save, key: ShopKey): Buy {
  const r = canBuyGear(s, key);
  if (r === "ok") { s.munchies -= GEAR.find(g => g.key === key)!.price; s.gear[key] = true; }
  return r;
}
