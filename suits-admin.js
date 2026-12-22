// Private suits picker (suits-admin.html).
// 1. The owner logs in with his code. The code is checked by the database (suits_login), never by this page.
//    The first time, he sets the code with a one-time setup key (suits_setup).
// 2. The server program suits-list returns every NFT in his wallets (no wallet addresses).
// 3. He taps the ones that count as suits and presses Save (suits_save). The public slideshow shows them after the
//    next publish of the site.
// The session token is kept only in this browser tab (sessionStorage) and lasts 12 hours at most.
(() => {
  "use strict";
  const DB = "https://dkvvbdijmhjkdlnoubwg.supabase.co";
  const KEY = "sb_publishable_ggRQMmR9Mxbi1BGGwx6Ulw_V9lHolxM"; // public by design: it can only call the checked functions
  const TOKEN_KEY = "suitsPickerToken";
  const CODE_RE = /^[A-Za-z0-9]{12,64}$/;
  const $ = id => document.getElementById(id);

  let token = null, items = [], picked = [], dirty = false;

  // ---------- talking to the database ----------
  async function post(path, body) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
    try {
      const res = await fetch(DB + path, {
        method: "POST", signal: ctl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      return { status: res.status, data };
    } finally { clearTimeout(timer); }
  }
  const rpc = (name, args) => post("/rest/v1/rpc/" + name, args);

  // ---------- screens ----------
  function show(view) {
    for (const v of ["loginView", "setupView", "pickView"]) $(v).hidden = v !== view;
    $("loading").hidden = true;
  }
  function msg(id, text, ok) { const el = $(id); el.textContent = text; el.classList.toggle("ok", !!ok); }
  const lockText = until => {
    const t = new Date(until);
    return "Too many wrong tries. The picker is locked until " + (isNaN(t) ? "later" : t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })) + ".";
  };
  function reasonText(r) {
    switch (r && r.reason) {
      case "wrong": return "That didn't match. Check it and try again.";
      case "locked": return lockText(r.until);
      case "not_set_up": return "No code has been set yet. Tap \"First time? Set your code\".";
      case "setup_used": return "The setup key has already been used. Log in with your code instead.";
      case "bad_code": return "Your code must be 12 to 64 letters and numbers, with no spaces or symbols.";
      default: return "Something went wrong. Try again in a minute.";
    }
  }
  function setToken(t) {
    token = t;
    try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* private mode: keep it in memory only */ }
  }

  // ---------- log in and setup ----------
  async function login(e) {
    e.preventDefault();
    const code = $("code").value;
    if (!code) { msg("loginMsg", "Type your code."); return; }
    $("loginBtn").disabled = true; msg("loginMsg", "Checking…", true);
    try {
      const { data } = await rpc("suits_login", { p_code: code });
      if (data && data.ok && typeof data.token === "string") { $("code").value = ""; msg("loginMsg", ""); setToken(data.token); await openPicker(); }
      else msg("loginMsg", reasonText(data));
    } catch { msg("loginMsg", "The database couldn't be reached. Check your connection and try again."); }
    finally { $("loginBtn").disabled = false; }
  }

  async function setup(e) {
    e.preventDefault();
    const key = $("setupKey").value.trim(), a = $("newCode").value, b = $("newCode2").value;
    if (!key) { msg("setupMsg", "Type the one-time setup key."); return; }
    if (!CODE_RE.test(a)) { msg("setupMsg", reasonText({ reason: "bad_code" })); return; }
    if (a !== b) { msg("setupMsg", "The two codes don't match."); return; }
    $("setupBtn").disabled = true; msg("setupMsg", "Saving…", true);
    try {
      const { data } = await rpc("suits_setup", { p_key: key, p_code: a });
      if (data && data.ok && typeof data.token === "string") {
        for (const id of ["setupKey", "newCode", "newCode2"]) $(id).value = "";
        msg("setupMsg", ""); setToken(data.token); await openPicker();
      } else msg("setupMsg", reasonText(data));
    } catch { msg("setupMsg", "The database couldn't be reached. Check your connection and try again."); }
    finally { $("setupBtn").disabled = false; }
  }

  function sessionEnded() {
    setToken(null); items = []; picked = []; dirty = false;
    show("loginView");
    msg("loginMsg", "Your session ended. Log in again.");
  }

  // ---------- picking ----------
  const validItem = i => i && typeof i.key === "string" && i.key.length >= 3 && i.key.length <= 200 && typeof i.chain === "string" &&
    typeof i.name === "string" && typeof i.collection === "string" && typeof i.image === "string" && (i.image === "" || /^https:\/\//.test(i.image));

  async function openPicker() {
    show("pickView");
    $("grid").textContent = ""; $("notes").textContent = "";
    msg("pickMsg", "Reading your wallets… this can take up to a minute.", true);
    let list, mine;
    try {
      [list, mine] = await Promise.all([post("/functions/v1/suits-list", { token }), rpc("suits_my_picks", { p_token: token })]);
    } catch { msg("pickMsg", "The wallets couldn't be read. Check your connection, then log out and in again."); return; }
    if (list.status === 401 || mine.data === null) { sessionEnded(); return; }
    if (list.status !== 200 || !list.data || !Array.isArray(list.data.items)) { msg("pickMsg", "The wallets couldn't be read right now (error " + list.status + "). Try again in a few minutes."); return; }

    items = list.data.items.filter(validItem);
    const byKey = new Map(items.map(i => [i.key, i]));
    const saved = Array.isArray(mine.data) ? mine.data.filter(k => typeof k === "string") : [];
    picked = saved.filter(k => byKey.has(k));
    const gone = saved.length - picked.length;

    const notes = (Array.isArray(list.data.notes) ? list.data.notes.filter(n => typeof n === "string") : []).slice(0, 10);
    if (gone > 0) notes.push(gone + " earlier pick(s) are no longer in your wallets. They will be removed when you save.");
    for (const n of notes) { const li = document.createElement("li"); li.textContent = n; $("notes").appendChild(li); }

    dirty = gone > 0;
    msg("pickMsg", items.length + " NFTs found. Tap each one that counts as a suit, then press Save.", true);
    render();
  }

  function card(i) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button"; b.className = "sp-card"; b.dataset.key = i.key;
    b.setAttribute("aria-pressed", String(picked.includes(i.key)));
    if (i.image) {
      const img = document.createElement("img");
      img.src = i.image; img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
      img.width = 300; img.height = 300;
      b.appendChild(img);
    } else {
      const n = document.createElement("span"); n.className = "sp-noimg"; n.textContent = "No picture";
      b.appendChild(n);
      b.disabled = true; // the slideshow needs a picture
    }
    const name = document.createElement("span"); name.className = "sp-name"; name.textContent = i.name;
    const coll = document.createElement("span"); coll.className = "sp-coll"; coll.textContent = i.collection || " ";
    b.append(name, coll);
    b.setAttribute("aria-label", i.name + (i.collection ? ", " + i.collection : ""));
    li.appendChild(b);
    return li;
  }

  function render() {
    const q = $("search").value.trim().toLowerCase(), only = $("onlyPicked").checked;
    const shown = items.filter(i => (!only || picked.includes(i.key)) && (!q || i.name.toLowerCase().includes(q) || i.collection.toLowerCase().includes(q)));
    const frag = document.createDocumentFragment();
    shown.forEach(i => frag.appendChild(card(i)));
    $("grid").textContent = ""; $("grid").appendChild(frag);
    $("shown").textContent = "Showing " + shown.length + " of " + items.length + ".";
    counts();
  }
  function counts() {
    $("pickCount").textContent = picked.length + " picked" + (dirty ? " · not saved" : "");
    $("saveBtn").disabled = !dirty;
  }

  function toggle(e) {
    const b = e.target.closest(".sp-card");
    if (!b || b.disabled) return;
    const k = b.dataset.key, at = picked.indexOf(k);
    if (at >= 0) picked.splice(at, 1); else if (picked.length < 500) picked.push(k); else { msg("pickMsg", "500 is the most the slideshow can hold."); return; }
    b.setAttribute("aria-pressed", String(at < 0));
    dirty = true; counts();
  }

  async function save() {
    const byKey = new Map(items.map(i => [i.key, i]));
    const KNOWN = ["solana", "ethereum", "base", "polygon", "arbitrum", "optimism", "ape_chain", "avalanche"];
    const picks = picked.map(k => byKey.get(k)).filter(i => i && i.image).map(i => ({
      key: i.key, chain: KNOWN.includes(i.chain) ? i.chain : "other", name: i.name || "Untitled", collection: i.collection, image: i.image,
    }));
    $("saveBtn").disabled = true; msg("pickMsg", "Saving…", true);
    try {
      const { status, data } = await rpc("suits_save", { p_token: token, p_picks: picks });
      if (status === 200 && data === null) { sessionEnded(); return; }
      if (status !== 200 || typeof data !== "number") throw new Error("HTTP " + status);
      dirty = false; counts();
      msg("pickMsg", "Saved " + data + " suit(s). The public slideshow updates the next time the site is published: once a day at about 4:17 PM New York time, or when a change is merged.", true);
    } catch {
      $("saveBtn").disabled = false;
      msg("pickMsg", "Saving didn't work. Your picks are still here; try Save again.");
    }
  }

  async function logout() {
    if (dirty && !confirmLeave()) return;
    const t = token; setToken(null); items = []; picked = []; dirty = false;
    $("grid").textContent = "";
    show("loginView"); msg("loginMsg", "Logged out.", true);
    try { await rpc("suits_logout", { p_token: t }); } catch { /* the session also ends by itself after 12 hours */ }
  }
  // A simple in-page check instead of a pop-up: the first tap on Log out with unsaved picks only warns.
  let warned = false;
  function confirmLeave() {
    if (warned) { warned = false; return true; }
    warned = true; msg("pickMsg", "You have picks that aren't saved. Press Save, or press Log out again to leave without saving.");
    return false;
  }

  // ---------- start ----------
  $("loginForm").addEventListener("submit", login);
  $("setupForm").addEventListener("submit", setup);
  $("toSetup").addEventListener("click", () => { msg("setupMsg", ""); show("setupView"); $("setupKey").focus(); });
  $("toLogin").addEventListener("click", () => { msg("loginMsg", ""); show("loginView"); $("code").focus(); });
  $("grid").addEventListener("click", toggle);
  $("search").addEventListener("input", render);
  $("onlyPicked").addEventListener("change", render);
  $("saveBtn").addEventListener("click", save);
  $("logoutBtn").addEventListener("click", logout);
  window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  let saved = null;
  try { saved = sessionStorage.getItem(TOKEN_KEY); } catch { /* ignore */ }
  if (saved && /^[0-9a-f]{64}$/.test(saved)) { token = saved; openPicker(); }
  else show("loginView");
})();
