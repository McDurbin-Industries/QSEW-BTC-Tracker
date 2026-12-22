// Pure helpers for the suits-list server program. No network, no secrets, so they can be tested on their own.

export type Item = { key: string; chain: string; name: string; collection: string; image: string };

// Turns ipfs:// and ar:// picture addresses into normal web addresses. Anything that is not https afterwards is dropped.
export function toHttps(url: unknown): string | null {
  if (typeof url !== "string") return null;
  let u = url.trim();
  if (u.startsWith("ipfs://")) u = "https://ipfs.io/ipfs/" + u.slice(7).replace(/^ipfs\//, "");
  else if (u.startsWith("ar://")) u = "https://arweave.net/" + u.slice(5);
  if (!/^https:\/\/[^\s]+$/.test(u) || u.length > 2000) return null;
  return u;
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");

// One Magic Eden token record -> one picker item. The owner (wallet address) is deliberately not copied.
export function fromMagicEden(t: any): Item | null {
  if (!t || typeof t.mintAddress !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t.mintAddress)) return null;
  return {
    key: "solana:" + t.mintAddress,
    chain: "solana",
    name: clip(t.name, 200) || "Untitled",
    collection: clip(t.collectionName, 200) || clip(t.collection, 200),
    image: toHttps(t.image) ?? "",
  };
}

// Comma or space separated list of Solana wallet addresses from a secret. Bad entries are ignored.
export function parseSolWallets(raw: string | undefined): string[] {
  return [...new Set(String(raw ?? "").split(/[\s,]+/).filter(w => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)))];
}
export function parseEvmWallets(raw: string | undefined): string[] {
  return [...new Set(String(raw ?? "").split(/[\s,]+/).filter(w => /^0x[0-9a-fA-F]{40}$/.test(w)).map(w => w.toLowerCase()))];
}

// Same NFT seen twice (two wallets cannot both hold it, but a retry could repeat a page): keep the first.
export function dedupe(items: Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter(i => (seen.has(i.key) ? false : (seen.add(i.key), true)));
}
