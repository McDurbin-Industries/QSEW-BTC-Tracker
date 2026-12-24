// Progress is kept on this device only (no login in this version). Clearing the browser's site data wipes it.

// A tester's save. Open the game with ?tester at the end of its address and it uses a separate save that starts at
// level 6 with 200 Munchies, so the hot sauce, the hidden item and the shop can be tried at once. (Played normally the
// hot sauce takes at least 4 shifts, the hidden item 8 and the shop 14, because one shift gives 30 XP at the very most.)
// The real save is not touched. ?tester=new starts the tester's save over.
const asked = new URLSearchParams(location.search);
export const TESTER = asked.has("tester");
const KEY = TESTER ? "munchies.save.tester" : "munchies.save.v1";
if (TESTER && asked.get("tester") === "new") {
  try {
    localStorage.removeItem(KEY);
    asked.set("tester", "");                                       // then turn "?tester=new" into plain "?tester",
    history.replaceState(null, "", location.pathname + "?" + asked.toString().replace(/=(?=&|$)/g, "") + location.hash); // so reloading the page does not start it over again
  } catch { /* storage blocked: nothing to clear */ }
}

export interface Save {
  xp: number;        // total experience ever earned
  munchies: number;  // the in-game money, earned from level 5 on
  missions: number;  // shifts played
  best: number;      // best order score, 0 to 100
  bags: Bags;        // paper bags handed over by Potato Chef, by rarity
  gear: Gear;        // things you found or bought (the hot sauce is not here: it simply comes with level 3)
}

export type BagKey = "common" | "rare" | "epic" | "legendary";
export type Bags = Record<BagKey, number>;
export const BAG_KEYS: BagKey[] = ["common", "rare", "epic", "legendary"];

// tongs: found in the kitchen. mitts, drink, torch: bought in the shop. (What they do and cost is in gear.ts.)
export type GearKey = "tongs" | "mitts" | "drink" | "torch";
export type Gear = Record<GearKey, boolean>;
export const GEAR_KEYS: GearKey[] = ["tongs", "mitts", "drink", "torch"];

// Saves made before the game became a real restaurant kitchen (2026-12-23) used toy names for the same four things,
// and had aprons. The old gear carries over under its new name. Aprons are gone: whatever was paid for them is given back.
const OLD_GEAR: Record<GearKey, string> = { tongs: "magnet", mitts: "foil", drink: "hook", torch: "flame" };
const OLD_APRON_PRICE = [0, 10, 15, 30, 50, 70, 100, 150];

function emptyBags(): Bags { return { common: 0, rare: 0, epic: 0, legendary: 0 }; }
function emptyGear(): Gear { return { tongs: false, mitts: false, drink: false, torch: false }; }
function fresh(): Save {
  return { xp: 0, munchies: 0, missions: 0, best: 0, bags: emptyBags(), gear: emptyGear() };
}

function testerStart(): Save {
  const s = fresh();
  s.xp = xpForLevel(6);   // level 6: the hot sauce is yours, the tongs can be found, the shop is open
  s.munchies = 200;       // enough for all three things in the shop
  return s;
}
const blank = () => (TESTER ? testerStart() : fresh());

function whole(n: unknown, max: number): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0;
}

export function load(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const d = JSON.parse(raw) as Partial<Save> & { aprons?: unknown; apron?: unknown };
    const b = (d.bags && typeof d.bags === "object" ? d.bags : {}) as Partial<Bags>; // older saves have no bags
    const bags = emptyBags();
    BAG_KEYS.forEach(k => { bags[k] = whole(b[k], 1e7); });
    const gr = (d.gear && typeof d.gear === "object" ? d.gear : {}) as Record<string, unknown>; // older saves have no gear
    const gear = emptyGear();
    GEAR_KEYS.forEach(k => { gear[k] = gr[k] === true || gr[OLD_GEAR[k]] === true; });
    const save: Save = {
      xp: whole(d.xp, 1e7), munchies: whole(d.munchies, 1e7), missions: whole(d.missions, 1e7), best: whole(d.best, 100), bags, gear,
    };
    if (Array.isArray(d.aprons)) {
      // An old save with aprons: pay back what was spent on them, and write the save in its new shape at once,
      // so the money is given back exactly one time.
      d.aprons.forEach((own, i) => { if (own === true) save.munchies = Math.min(1e7, save.munchies + (OLD_APRON_PRICE[i] ?? 0)); });
      store(save);
    }
    return save;
  } catch {
    return blank(); // private browsing or a damaged save: start fresh rather than crash
  }
}

export function store(s: Save) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: the game still plays */ }
}

// ---------- Levels ----------
// XP needed to REACH each level. Level 1 starts at 0. Gaps grow so each level takes a little longer.
export const MAX_LEVEL = 20;
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, level));
  return 20 * (l - 1) * l; // 2: 40, 3: 120, 4: 240, 5: 400 ...
}
export function levelOf(xp: number): number {
  let l = 1;
  while (l < MAX_LEVEL && xp >= xpForLevel(l + 1)) l++;
  return l;
}
