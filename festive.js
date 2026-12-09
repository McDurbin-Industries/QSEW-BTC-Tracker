// Seasonal extras only: snow, lights and a countdown. Deleting this file (and its script tag) removes them
// without touching any prices. Nothing here reads or sends data.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("snow"), btn = $("snowToggle"), lights = $("lights");
  if (!canvas || !btn) return;
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const KEY = "qsew-snow";

  // Remember the choice on this device. Storage can be blocked, so never let it break the page.
  function saved() { try { return localStorage.getItem(KEY); } catch { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch { /* ignore */ } }

  let on = saved() === null ? !reduceMotion : saved() === "on"; // people who ask for less motion start with snow off
  let flakes = [], w = 0, h = 0, raf = 0, last = 0;
  const BASE = () => Math.min(90, Math.round(w / 9)); // fewer flakes on a phone to save battery
  const MAX = 260;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const flake = (x, y, burst) => ({
    x, y, r: 1 + Math.random() * 2.2,
    vx: burst ? (Math.random() - 0.5) * 220 : (Math.random() - 0.5) * 16,
    vy: burst ? -Math.random() * 160 : 18 + Math.random() * 38,
    sway: Math.random() * Math.PI * 2, extra: burst
  });
  function fill() { while (flakes.filter(f => !f.extra).length < BASE()) flakes.push(flake(Math.random() * w, Math.random() * h, false)); }

  function frame(t) {
    const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,.85)";
    for (const f of flakes) {
      f.sway += dt;
      if (f.extra) { f.vy += 260 * dt; f.vx *= 0.985; } // burst flakes arc up, then fall
      f.x += (f.vx + Math.sin(f.sway) * 12) * dt; f.y += f.vy * dt;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    flakes = flakes.filter(f => !(f.extra && f.y > h + 5));
    for (const f of flakes) if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
    raf = requestAnimationFrame(frame);
  }
  function start() { if (raf || document.hidden) return; fill(); last = 0; raf = requestAnimationFrame(frame); }
  function stop() { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, w, h); }

  function apply() {
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = "❄ Snow: " + (on ? "on" : "off");
    if (on) start(); else { stop(); flakes = []; }
  }
  btn.addEventListener("click", () => { on = !on; save(on ? "on" : "off"); apply(); });

  // Tap or click anywhere for a puff of snow (not on buttons, so controls stay predictable).
  document.addEventListener("pointerdown", e => {
    if (!on || (e.target.closest && e.target.closest("button, select, summary, a, input, .lights, canvas, svg"))) return;
    const room = MAX - flakes.length;
    for (let i = 0; i < Math.min(14, room); i++) flakes.push(flake(e.clientX, e.clientY, true));
  }, { passive: true });

  // Tap the string of lights to change its pattern: twinkle, fast, steady.
  if (lights) {
    const modes = ["", "chase", "steady"]; let m = 0;
    lights.addEventListener("click", () => { lights.classList.remove("chase", "steady"); m = (m + 1) % modes.length; if (modes[m]) lights.classList.add(modes[m]); });
  }

  // Countdown, in the visitor's own time zone.
  const cd = $("countdown");
  if (cd) {
    const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let xmas = new Date(now.getFullYear(), 11, 25);
    if (today > xmas) xmas = new Date(now.getFullYear() + 1, 11, 25);
    const days = Math.round((xmas - today) / 86_400_000);
    cd.textContent = days === 0 ? "Merry Christmas!" : days === 1 ? "1 day until Christmas" : days + " days until Christmas";
  }

  window.addEventListener("resize", () => { resize(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (on) start(); }); // no work while the tab is in the background
  resize(); apply();
})();
