// suits-list: lists every NFT in the owner's wallets for the private suits picker page.
//
// Who can use it: only someone holding a valid picker session token (from logging in with the owner's code).
// The token is checked by the database function suits_check before any wallet is read.
//
// Secrets (set in Supabase > Edge Functions > Secrets, never in the code):
//   SUITS_SOL_WALLETS  Solana wallet addresses, separated by commas
//   SUITS_EVM_WALLETS  0x wallet addresses, separated by commas (not read yet: needs a data key, see README)
//
// The reply never contains a wallet address. Each NFT comes back as {key, chain, name, collection, image}.

import { dedupe, fromMagicEden, parseEvmWallets, parseSolWallets, type Item } from "./lib.ts";

const ALLOWED_ORIGIN = "https://mcdurbin-industries.github.io";
// The same public address and key the site's high score tables use (public by design; they can only call the checked functions).
const DB_URL = "https://dkvvbdijmhjkdlnoubwg.supabase.co";
const PUBLIC_KEY = "sb_publishable_ggRQMmR9Mxbi1BGGwx6Ulw_V9lHolxM";
const ME = "https://api-mainnet.magiceden.dev/v2/wallets/";
const PAGE = 100, MAX_PAGES = 30;          // up to 3,000 NFTs per wallet
const FETCH_TIMEOUT_MS = 15000;

const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Max-Age": "600",
  "Vary": "Origin",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function getJSON(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return await res.json();
}

async function sessionOk(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  const ok = await getJSON(DB_URL + "/rest/v1/rpc/suits_check", {
    method: "POST",
    headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  return ok === true;
}

// Reads one Solana wallet page by page. Magic Eden's free API is rate limited, so it waits a little between pages
// and retries a page once after a pause if it is told to slow down.
async function solanaWallet(wallet: string, n: number): Promise<{ items: Item[]; error?: string }> {
  const items: Item[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    let rows: any;
    for (let attempt = 0; ; attempt++) {
      try {
        rows = await getJSON(ME + encodeURIComponent(wallet) + "/tokens?offset=" + page * PAGE + "&limit=" + PAGE);
        break;
      } catch (e) {
        if (attempt === 0 && String(e).includes("429")) { await sleep(2000); continue; }
        return { items, error: "Solana wallet " + n + ": stopped after " + items.length + " NFTs (" + String((e as Error).message ?? e) + ")" };
      }
    }
    if (!Array.isArray(rows)) return { items, error: "Solana wallet " + n + ": unexpected reply" };
    for (const t of rows) { const i = fromMagicEden(t); if (i) items.push(i); }
    if (rows.length < PAGE) return { items };
    await sleep(400);
  }
  return { items, error: "Solana wallet " + n + ": stopped at " + MAX_PAGES * PAGE + " NFTs (limit)" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  let body: any;
  try { body = await req.json(); } catch { return reply(400, { error: "bad request" }); }

  try {
    if (!(await sessionOk(body?.token))) return reply(401, { error: "session" });
  } catch {
    return reply(503, { error: "could not check the session" });
  }

  const sol = parseSolWallets(Deno.env.get("SUITS_SOL_WALLETS"));
  const evm = parseEvmWallets(Deno.env.get("SUITS_EVM_WALLETS"));
  const items: Item[] = [], notes: string[] = [];

  if (!sol.length) notes.push("No Solana wallets are set up on the server yet.");
  for (let i = 0; i < sol.length; i++) {
    const r = await solanaWallet(sol[i], i + 1);
    items.push(...r.items);
    if (r.error) notes.push(r.error);
  }
  if (evm.length) notes.push(evm.length + " 0x wallet(s) are saved but not read yet. They need a data key from OpenSea first.");

  return reply(200, { items: dedupe(items), notes, read_at: new Date().toISOString() });
});
