// What Fries Guy can own: the rules, the prices, and what each thing does. No drawing in this file.
//
// These numbers are first choices made while building (the owner said: decide now, finalise later).
// To change a price, a level or what a bag holds, change it here; every screen reads from this file.

import { type Save, type BagKey, levelOf, APRONS } from "./save";

/** The owner's rule (2026-12-23): "3 hearts is one life. There are 5 lives per game." */
export const HEARTS_PER_LIFE = 3;
export const LIVES = 5;

/** Potato Chef hands over the toothpick spear at this level. It is free, and the only free item in the game. */
export const SPEAR_LEVEL = 3;
/** From this level a fridge magnet is hidden in the kitchen. It is found, never bought, and can be missed. */
export const MAGNET_LEVEL = 4;
/** Munchies (the game money) start at this level, so this is also when the shop becomes useful. */
export const MUNCHIES_LEVEL = 5;

/** Gear sold in the shop for Munchies. Once bought it is always on. */
export type ShopKey = "foil" | "hook" | "flame";
export const GEAR: { key: ShopKey; name: string; price: number; does: string }[] = [
  { key: "foil", name: "Tin-foil armour", price: 30, does: "One extra heart on every life." },
  { key: "hook", name: "Rubber-band hook", price: 60, does: "Tap Jump in the air to fling yourself up once more." },
  { key: "flame", name: "Matchstick flamethrower", price: 100, does: "While you shoot, it burns whatever is right in front of you." },
];

/** What each apron costs, in the same order as APRONS in save.ts. Aprons only change how Fries Guy looks. */
export const APRON_PRICE: number[] = [0, 10, 15, 30, 50, 70, 100, 150];

/** Munchies inside each kind of bag. Bags only hold Munchies once Munchies have started (MUNCHIES_LEVEL). */
export const BAG_MUNCHIES: Record<BagKey, number> = { common: 2, rare: 5, epic: 10, legendary: 25 };

/** Everything the mission needs to know about what Fries Guy has with him. */
export interface Kit { spear: boolean; magnet: boolean; foil: boolean; hook: boolean; flame: boolean; apron: number }
export function kitOf(s: Save): Kit {
  return {
    spear: levelOf(s.xp) >= SPEAR_LEVEL,
    magnet: s.gear.magnet, foil: s.gear.foil, hook: s.gear.hook, flame: s.gear.flame,
    apron: s.aprons[s.apron] ? s.apron : 0,
  };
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

export function canBuyApron(s: Save, i: number): Buy {
  const a = APRONS[i];
  if (!a) return "level";
  if (s.aprons[i]) return "owned";
  if (levelOf(s.xp) < a.level) return "level";
  return s.munchies >= APRON_PRICE[i] ? "ok" : "poor";
}
/** Buys the apron if allowed and puts it on. The caller saves. */
export function buyApron(s: Save, i: number): Buy {
  const r = canBuyApron(s, i);
  if (r === "ok") { s.munchies -= APRON_PRICE[i]; s.aprons[i] = true; s.apron = i; }
  return r;
}
/** Puts on an apron you own. True if it worked. The caller saves. */
export function wearApron(s: Save, i: number): boolean {
  if (!s.aprons[i]) return false;
  s.apron = i;
  return true;
}
