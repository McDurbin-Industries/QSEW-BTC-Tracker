// Progress is kept on this device only (no login in this version). Clearing the browser's site data wipes it.

// A tester's save. Open the game with ?tester at the end of its address and it uses a separate save that starts at
// level 6 with 200 Munchies, so the spear, the hidden item and the shop can be tried at once. (Played normally the
// spear takes at least 4 missions, the magnet 8 and the shop 14, because one mission gives 30 XP at the very most.)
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
  missions: number;  // missions played
  best: number;      // best dish score, 0 to 100
  bags: Bags;        // paper bags won from Potato Chef, by rarity
  gear: Gear;        // things you found or bought (the toothpick spear is not here: it simply comes with level 3)
  aprons: boolean[]; // which aprons you own, in the order of APRONS below (the first, brown, is always yours)
  apron: number;     // which apron you are wearing (a place in APRONS)
}

export type BagKey = "common" | "rare" | "epic" | "legendary";
export type Bags = Record<BagKey, number>;
export const BAG_KEYS: BagKey[] = ["common", "rare", "epic", "legendary"];

// magnet: found in the kitchen. foil, hook, flame: bought in the shop. (What they do and cost is in gear.ts.)
export type GearKey = "magnet" | "foil" | "hook" | "flame";
export type Gear = Record<GearKey, boolean>;
export const GEAR_KEYS: GearKey[] = ["magnet", "foil", "hook", "flame"];

function emptyBags(): Bags { return { common: 0, rare: 0, epic: 0, legendary: 0 }; }
function emptyGear(): Gear { return { magnet: false, foil: false, hook: false, flame: false }; }
function fresh(): Save {
  return { xp: 0, munchies: 0, missions: 0, best: 0, bags: emptyBags(), gear: emptyGear(), aprons: APRONS.map((_, i) => i === 0), apron: 0 };
}

function testerStart(): Save {
  const s = fresh();
  s.xp = xpForLevel(6);   // level 6: the spear is yours, the magnet can be found, the shop is open
  s.munchies = 200;       // enough for all three pieces of gear and the first apron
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
    const d = JSON.parse(raw) as Partial<Save>;
    const b = (d.bags && typeof d.bags === "object" ? d.bags : {}) as Partial<Bags>; // older saves have no bags
    const bags = emptyBags();
    BAG_KEYS.forEach(k => { bags[k] = whole(b[k], 1e7); });
    // Older saves have no gear or aprons: they start with none, and the brown apron on.
    const gr = (d.gear && typeof d.gear === "object" ? d.gear : {}) as Partial<Gear>;
    const gear = emptyGear();
    GEAR_KEYS.forEach(k => { gear[k] = gr[k] === true; });
    const own: unknown[] = Array.isArray(d.aprons) ? d.aprons : [];
    const aprons = APRONS.map((_, i) => i === 0 || own[i] === true);
    const worn = whole(d.apron, APRONS.length - 1);
    return {
      xp: whole(d.xp, 1e7), munchies: whole(d.munchies, 1e7), missions: whole(d.missions, 1e7), best: whole(d.best, 100),
      bags, gear, aprons, apron: aprons[worn] ? worn : 0,
    };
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

// ---------- Aprons (from the owner's list). To get one you must reach its level AND then buy it with Munchies (prices are in gear.ts). ----------
export const APRONS: { name: string; level: number; color: number }[] = [
  { name: "Brown", level: 1, color: 0x7a4a26 },   // everyone starts with this one
  { name: "Tan", level: 2, color: 0xc9a46b },
  { name: "Green", level: 5, color: 0x3f8a3a },
  { name: "Red", level: 10, color: 0xc0392b },
  { name: "Blue", level: 15, color: 0x2f62b8 },
  { name: "Black", level: 17, color: 0x24222a },
  { name: "Gold", level: 18, color: 0xd9a514 },
  { name: "Classic white", level: 20, color: 0xf2f2ee },
];
