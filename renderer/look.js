// Make It Yours (Settings): accent color, background picture and music, Installed Games layout.
// Saved as one `look` setting; the picture and music are copies the main process keeps and hands back.
// Shares app.js globals ($, settings, refresh).

const lookShown = { bgImage: null, music: null };
// Black or white text on the accent, whichever reads better (WCAG relative luminance).
// ---- Falling Snow (with the Snowy look): flakes drift down over the whole window on a canvas nothing can click
// (pointer-events: none). About 30 frames a second, fewer flakes on a small window, paused while the window is hidden,
// and never under reduced motion. White on the dark look, soft blue on the light one.
// What falls with which look: snow with Snowy, hearts with Valentine's Day.
const FALLING = { snowy: "snow", valentine: "hearts", spring: "petals", summer: "fireflies" };
const FALL_NAME = { snow: "Falling Snow", hearts: "Falling Hearts", petals: "Falling Blossoms", fireflies: "Fireflies" };
let snowKind = "snow";
let snowOn = false, snowRaf = 0, snowLast = 0, flakes = [];
const snowFit = () => { const c = $("snowfall"), r = window.devicePixelRatio || 1; c.width = window.innerWidth * r; c.height = window.innerHeight * r; c.getContext("2d").setTransform(r, 0, 0, r, 0, 0); };
window.addEventListener("resize", () => snowOn && snowFit());
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function snowfall(want) {
  if (want) snowKind = want;
  snowOn = !!want && !reducedMotion.matches;
  const c = $("snowfall"); c.hidden = !snowOn;
  cancelAnimationFrame(snowRaf); snowRaf = 0;
  if (!snowOn) { flakes = []; return; }
  snowFit();
  const flake = (top) => ({ x: Math.random() * window.innerWidth, y: top ? -10 : Math.random() * window.innerHeight, r: 0.8 + Math.random() * 2.4, v: 18 + Math.random() * 42, sway: Math.random() * Math.PI * 2, a: 0.45 + Math.random() * 0.5 });
  flakes = []; snowNew = flake;
  const tick = (t) => {
    if (!snowOn) return;
    snowRaf = requestAnimationFrame(tick);
    if (document.hidden || t - snowLast < 33) return;
    const dt = Math.min(0.1, (t - (snowLast || t)) / 1000); snowLast = t;
    snowDraw(dt);
  };
  snowRaf = requestAnimationFrame(tick);
}
let snowNew = null;
// A heart about s pixels wide, centred on x,y, tilted a little as it drifts.
function heart(ctx, x, y, s, tilt) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(s / 20, s / 20);
  ctx.beginPath(); ctx.moveTo(0, 6); ctx.bezierCurveTo(-10, -2, -8, -12, 0, -6); ctx.bezierCurveTo(8, -12, 10, -2, 0, 6); ctx.fill(); ctx.restore();
}
// One frame: move every flake on by dt seconds and draw them.
function snowDraw(dt) {
  const c = $("snowfall"), r = window.devicePixelRatio || 1;
  if (c.width !== Math.round(window.innerWidth * r) || c.height !== Math.round(window.innerHeight * r)) snowFit(); // started hidden or tiny: fit now
  // As many flakes as the window has room for (a window that started hidden had none to begin with).
  const want = Math.round(Math.min(140, (window.innerWidth * window.innerHeight) / 9000) * ({ hearts: 0.45, petals: 0.5, fireflies: 0.3 }[snowKind] || 1)); // bigger things: fewer of them
  while (flakes.length < want) flakes.push(snowNew(false));
  flakes.length = Math.min(flakes.length, want);
  const ctx = c.getContext("2d"), dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (const f of flakes) {
    if (snowKind === "fireflies") { f.y -= f.v * 0.25 * dt; f.sway += dt * 0.7; f.x += Math.sin(f.sway * 1.3) * 18 * dt; if (f.y < -5) Object.assign(f, snowNew(false), { y: window.innerHeight + 5 }); } // they wander up, slowly
    else { f.y += f.v * dt; f.sway += dt; f.x += Math.sin(f.sway) * 12 * dt; }
    if (f.y > window.innerHeight + 5) Object.assign(f, snowNew(true));
    ctx.globalAlpha = f.a;
    if (snowKind === "petals") { ctx.fillStyle = f.r > 2 ? (dark ? "#f7a8c8" : "#e07aa6") : (dark ? "#ffd6e8" : "#f2a7c3"); ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.sway); ctx.beginPath(); ctx.ellipse(0, 0, 2.5 + f.r * 1.6, 1.4 + f.r * 0.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    else if (snowKind === "fireflies") { const glow = 0.35 + 0.65 * Math.abs(Math.sin(f.sway * 2 + f.r)); ctx.globalAlpha = f.a * glow; ctx.fillStyle = dark ? "#fff3a0" : "#b38f00"; ctx.shadowColor = dark ? "#ffe066" : "#d9b400"; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(f.x, f.y, 1 + f.r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
    else if (snowKind === "hearts") { ctx.fillStyle = f.r > 2 ? (dark ? "#ff5c8a" : "#c2185b") : (dark ? "#ffb3c8" : "#e0456f"); heart(ctx, f.x, f.y, 5 + f.r * 2.6, Math.sin(f.sway) * 0.35); }
    else { ctx.fillStyle = dark ? "#ffffff" : "#7fa9cf"; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); }
  }
}
reducedMotion.addEventListener("change", () => snowfall(settings.look?.snow !== false && FALLING[settings.look?.season]));

function accentFg(hex) {
  const lin = (c) => { c = parseInt(c, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}
async function applyLook() {
  const l = settings.look || {}, root = document.documentElement.style, main = document.querySelector("body > main"), audio = $("lookMusic");
  // Every other button is a pale tint of the house pink (--pastel): a chosen accent gets its own pale tint, or most
  // buttons stay pink and only the main one changes (a player's report, 27 Nov 2026).
  const tint = l.accent && `#${[1, 3, 5].map((i) => Math.round(parseInt(l.accent.slice(i, i + 2), 16) * 0.4 + 255 * 0.6).toString(16).padStart(2, "0")).join("")}`;
  for (const [k, v] of [["--accent", l.accent], ["--accentfg", l.accent && accentFg(l.accent)], ["--pastel", tint], ["--pastelfg", tint && accentFg(tint)]]) v ? root.setProperty(k, v) : root.removeProperty(k);
  for (const [k, v] of [["font", l.font], ["season", l.season]]) if (v) document.documentElement.dataset[k] = v; else delete document.documentElement.dataset[k];
  $("shelves").className = `shelf-wrap layout-${l.layout || "grid"}`; $("shelves").style.setProperty("--cardsize", `${l.cardSize || 150}px`);
  main.style.setProperty("--bgdim", `${Math.round((l.bgDim ?? 0.6) * 100)}%`);
  audio.volume = l.musicVolume ?? 0.5;
  lookControls(l);
  if (l.bgImage !== lookShown.bgImage) {
    lookShown.bgImage = l.bgImage;
    const url = l.bgImage ? await window.buddy.lookMedia("image").catch(() => null) : null;
    main.style.setProperty("--lookimg", url ? `url("${url}")` : "none"); main.classList.toggle("lookbg", !!url);
  }
  if (l.music !== lookShown.music) {
    lookShown.music = l.music;
    if (audio.src) { URL.revokeObjectURL(audio.src); audio.removeAttribute("src"); audio.load(); }
    const m = l.music ? await window.buddy.lookMedia("music").catch(() => null) : null;
    if (m) audio.src = URL.createObjectURL(new Blob([m.bytes], { type: m.type }));
  }
  lookMusic();
  // Once per start: the startup jingle (if switched on, and only with the window showing) and the seasonal card.
  if (!lookStarted) { lookStarted = true; if (l.startSound && !document.hidden) playJingle(); setTimeout(offerSeason, 4000); }
}
let lookStarted = false;
// Plays only while switched on and the window is showing: never on first run (it starts off).
function lookMusic() {
  const audio = $("lookMusic");
  if (settings.look?.musicOn && audio.src && !document.hidden) audio.play().catch(() => {}); else audio.pause();
}
document.addEventListener("visibilitychange", lookMusic);

function lookControls(l) {
  for (const b of $("accentSwatches").querySelectorAll("[data-accent]")) b.setAttribute("aria-pressed", String(b.dataset.accent === (l.accent || "")));
  if (l.accent) $("accentCustom").value = l.accent;
  $("bgState").textContent = l.bgImage ? "A picture is set." : "No picture.";
  $("bgRemove").hidden = !l.bgImage;
  $("bgDim").value = Math.round((l.bgDim ?? 0.6) * 100); $("bgDimVal").textContent = `${$("bgDim").value}%`;
  $("musicState").textContent = l.music ? "Music is set." : "No music.";
  $("musicRemove").hidden = !l.music;
  $("musicOn").checked = !!l.musicOn;
  $("musicVolume").value = Math.round((l.musicVolume ?? 0.5) * 100); $("musicVolumeVal").textContent = `${$("musicVolume").value}%`;
  $("lookLayout").value = l.layout || "grid";
  $("cardSize").value = l.cardSize || 150; $("cardSizeVal").textContent = `${$("cardSize").value} px`;
  $("lookSeason").value = l.season || ""; $("lookSnowRow").hidden = !FALLING[l.season]; $("lookSnowName").textContent = FALL_NAME[FALLING[l.season]] || "Falling Snow"; $("lookSnow").checked = l.snow !== false; snowfall(l.snow !== false && FALLING[l.season]); $("lookFont").checked = l.font === "dyslexic"; $("lookMascot").checked = l.mascot !== false; $("lookStartSound").checked = !!l.startSound;
}

const lookSay = (m, cls = "") => { $("lookState").textContent = m; $("lookState").className = `sub ${cls}`; };
async function setLook(patch) {
  try { await window.buddy.setSettings({ look: patch }); settings = await window.buddy.getSettings(); await applyLook(); lookSay(""); }
  catch (err) { lookSay(err.message.replace(/^.*Error: /, ""), "bad"); }
}
async function chooseLook(kind) {
  try { const look = await window.buddy.lookChoose(kind); if (!look) return; settings.look = look; await applyLook(); lookSay(kind === "image" ? "Picture set." : "Music set - switch on Play Music to hear it.", "ok"); }
  catch (err) { lookSay(err.message.replace(/^.*Error: /, ""), "bad"); }
}
$("accentSwatches").addEventListener("click", (e) => { const b = e.target.closest("[data-accent]"); if (b) setLook({ accent: b.dataset.accent }); });
$("accentCustom").onchange = () => setLook({ accent: $("accentCustom").value });
$("bgChoose").onclick = () => chooseLook("image");
$("bgRemove").onclick = () => setLook({ bgImage: "" });
$("bgDim").oninput = () => { $("bgDimVal").textContent = `${$("bgDim").value}%`; document.querySelector("body > main").style.setProperty("--bgdim", `${$("bgDim").value}%`); };
$("bgDim").onchange = () => setLook({ bgDim: Number($("bgDim").value) / 100 });
$("musicChoose").onclick = () => chooseLook("music");
$("musicRemove").onclick = () => setLook({ music: "", musicOn: false });
$("musicOn").onchange = () => setLook({ musicOn: $("musicOn").checked });
$("musicVolume").oninput = () => { $("musicVolumeVal").textContent = `${$("musicVolume").value}%`; $("lookMusic").volume = Number($("musicVolume").value) / 100; };
$("musicVolume").onchange = () => setLook({ musicVolume: Number($("musicVolume").value) / 100 });
$("lookLayout").onchange = () => setLook({ layout: $("lookLayout").value });
$("cardSize").oninput = () => { $("cardSizeVal").textContent = `${$("cardSize").value} px`; $("shelves").style.setProperty("--cardsize", `${$("cardSize").value}px`); };
$("cardSize").onchange = () => setLook({ cardSize: Number($("cardSize").value) });
$("lookSeason").onchange = () => setLook({ season: $("lookSeason").value });
$("lookSnow").onchange = () => setLook({ snow: $("lookSnow").checked });
$("lookFont").onchange = () => setLook({ font: $("lookFont").checked ? "dyslexic" : "" });
$("lookMascot").onchange = () => setLook({ mascot: $("lookMascot").checked });
$("lookStartSound").onchange = () => { setLook({ startSound: $("lookStartSound").checked }); if ($("lookStartSound").checked) playJingle(); }; // a taste of it
$("lookReset").onclick = async () => { await setLook(null); lookSay("Back to the standard look.", "ok"); };
// ---- Retro Startup Sound: four square-wave notes made by Web Audio on the spot (no audio file to license), about
// two thirds of a second, at the Background Music volume. Schedules onto any audio context (the smoke renders it offline).
function retroJingle(ctx, volume = 0.5) {
  const out = ctx.createGain(); out.gain.value = 0.12 * volume; out.connect(ctx.destination);
  const t0 = ctx.currentTime + 0.05;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + i * 0.11, len = i === 3 ? 0.35 : 0.1;
    o.type = "square"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
  });
  return t0 + 0.33 + 0.37; // when it's over
}
function playJingle() {
  try { const ctx = new window.AudioContext(), end = retroJingle(ctx, settings.look?.musicVolume ?? 0.5); setTimeout(() => ctx.close(), (end + 0.3) * 1000); } catch {}
}

// ---- Mascot Moments: the mascot hops in (CSS only) when a set-up finishes; the 10-games note gets a hop too (app.js).
// Off with the switch, and never under reduced motion.
const mascotOn = () => settings.look?.mascot !== false && !matchMedia("(prefers-reduced-motion: reduce)").matches;
function mascotMoment() {
  if (!mascotOn()) return false;
  const img = document.createElement("img"); img.src = "mascot.png"; img.alt = ""; img.className = "mascotPop"; img.setAttribute("aria-hidden", "true");
  const done = () => img.remove(); img.addEventListener("animationend", done); setTimeout(done, 2500);
  document.body.append(img);
  return true;
}

// ---- Seasonal looks: in season (October, and December to mid-January) a card offers it once. Never switched on by itself.
const SEASON_CARD = {
  spooky: ["Spooky Season Is Here", "Want Decomp Buddy in Halloween colors for October? You can switch back any time in Settings → Make It Yours → Season.", "Try Spooky"],
  spring: ["Spring Is Here", "Want Decomp Buddy in spring colors, with cherry blossoms drifting down? You can switch back any time in Settings → Look And Language → Season.", "Try Spring"],
  summer: ["Summer Is Here", "Want Decomp Buddy in summer colors, with fireflies at the edges of the night? You can switch back any time in Settings → Look And Language → Season.", "Try Summer"],
  valentine: ["Valentine's Day Is Coming", "Want Decomp Buddy in red and pink, with hearts drifting down, for Valentine's Day? You can switch back any time in Settings → Make It Yours → Season.", "Try Valentine's Day"],
  snowy: ["Snowy Season Is Here", "Want Decomp Buddy in winter colors for the holidays? You can switch back any time in Settings → Make It Yours → Season.", "Try Snowy"],
};
function offerSeason() {
  const now = settings.season; if (!now || (settings.seasonAsked || []).includes(now.key) || settings.look?.season === now.id || !$("ranAsk").hidden) return;
  const [title, body, yes] = SEASON_CARD[now.id];
  $("seasonTitle").textContent = title; $("seasonBody").textContent = body; $("seasonYes").textContent = yes;
  const answered = (on) => { $("seasonCard").hidden = true; settings.seasonAsked = [...(settings.seasonAsked || []), now.key]; window.buddy.setSettings({ seasonAsked: settings.seasonAsked }).then(() => on && setLook({ season: now.id })); };
  $("seasonYes").onclick = () => answered(true); $("seasonNo").onclick = () => answered(false);
  $("seasonCard").hidden = false; // no focus grab: it came up by itself
}

// refresh() (app.js) may have finished before this script ran; it calls applyLook itself after that.
if (settings.look) applyLook();
