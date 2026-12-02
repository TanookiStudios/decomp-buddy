// Big Picture Mode: the Library full screen, big tiles, driven by a controller (or the arrow keys).
// A plays, Y shows details, B goes back, LB/RB jump between rows, Start (or Escape) leaves.
// Works with any pad the browser maps as "standard" (Xbox, PlayStation, Switch Pro, Steam Deck).
// Shares app.js/more.js globals ($, esc, library, renderLibrary, fmtDate, playButton, TARGET_LABEL).

let couchOn = false, couchRaf = null, couchPrev = [], couchRepeat = { dir: null, next: 0 }, couchReturn = null, couchQ = "";

// Controller Hints Everywhere: the button names on the pad in your hands - PlayStation shapes on a Sony pad, letters on
// Xbox, Steam Deck and Nintendo pads (with the Nintendo layout the letters still match what's printed on the buttons).
function padIsSony() { const p = [...(navigator.getGamepads?.() || [])].find(Boolean); return !!p && /054c|sony|dualsense|dualshock|wireless controller/i.test(p.id); }
function padHint(a) {
  const sony = padIsSony();
  return ({ a: sony ? "✕" : "A", b: sony ? "○" : "B", x: sony ? "□" : "X", y: sony ? "△" : "Y", lb: sony ? "L1" : "LB", rb: sony ? "R1" : "RB", start: sony ? "Options" : "Start" })[a] || a;
}
const hints = (pairs) => pairs.filter(Boolean).map(([a, what]) => `${a.split("/").map(padHint).join("/")} ${what}`).join(" · ");
function couchHints() {
  $("couchHints").textContent = hints([["a", "Play"], ["y", "Details"], ["x", "Search"], ["b", couchQ ? "Clear Search" : "Back"], ["lb/rb", "Rows"], ["start", "Exit"]]);
}

async function openCouch() {
  if (couchOn) return;
  couchOn = true; couchReturn = document.activeElement;
  if (!library.length) library = await window.buddy.libraryList();
  $("couch").hidden = false;
  for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = true;
  window.buddy.fullscreen(true);
  drawCouch();
  couchPrev = []; couchRaf = requestAnimationFrame(pollPad);
}
function closeCouch() {
  if (!couchOn) return;
  if (kioskLocked) return askKioskPin(); // Kiosk Mode (kiosk.js): only the PIN leaves
  couchOn = false; cancelAnimationFrame(couchRaf);
  $("couch").hidden = true; $("couchDetail").hidden = true; $("couchKeys").hidden = true; closeTrailer(); couchQ = "";
  for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = false;
  window.buddy.fullscreen(false);
  couchReturn?.focus?.();
}

const couchPlayable = (g) => (g.runsHere && g.exe) || (g.canWine && g.wineReady && g.exe);
function couchTile(g) {
  const why = couchPlayable(g) ? (g.runsHere ? "Ready to play" : g.compatName === "Proton" ? "Plays through Proton" : "Plays through Wine (experimental)") : g.canWine ? (settings.platform === "linux" ? "Windows version - install Proton in Steam to play it" : "Windows version - set up Wine in Settings to try it") : `Built for ${TARGET_LABEL[g.target] || g.target}`;
  return `<button class="ctile${couchPlayable(g) ? "" : " dim"}" type="button" data-couch="${esc(g.key)}" aria-label="${esc(g.title)}. ${esc(why)}">
    ${g.art ? `<img src="${g.art}" alt="">` : `<span class="cnocover" translate="no">${esc(g.title)}</span>`}
    <span class="ctitle" translate="no">${esc(g.title)}</span></button>`;
}
function drawCouch() {
  const recent = library.filter((g) => g.lastPlayed).slice(0, 8);
  const words = couchQ.toLowerCase().split(/\s+/).filter(Boolean), hit = (g) => words.every((w) => `${g.title} ${g.console || ""}`.toLowerCase().includes(w));
  const all = library.filter((g) => !g.onConsole && hit(g)).sort((a, b) => a.title.localeCompare(b.title));
  const rows = couchQ ? [[`Search: “${couchQ}” (${all.length})`, all]] : [recent.length && ["Continue Playing", recent], ["All Games", all]].filter(Boolean);
  couchHints();
  // Always a way to more games: Big Picture Mode is where Steam's shortcut lands, and a new library would otherwise be a dead end.
  const more = `<button class="ctile" type="button" data-couchbrowse="1" aria-label="Get More Games: browse the catalog and set games up"><span class="cnocover">+</span><span class="ctitle">Get More Games</span></button>`;
  $("couchRows").innerHTML = (library.length ? "" : `<p class="chint">Nothing set up yet. Choose Get More Games to pick some - the controller works everywhere.</p>`)
    + rows.map(([t, list], r) => `<section class="crow" data-row="${r}" aria-label="${esc(t)}"><h2>${esc(t)}</h2><div class="ctiles">${list.map(couchTile).join("")}${t === "All Games" ? more : ""}</div></section>`).join("")
    + (couchQ && !rows[0][1].length ? `<p class="chint">No games match. ${esc(hints([["b", "clears the search"]]))}.</p>` : "")
    + (typeof romCouchRow === "function" ? romCouchRow(rows.length) : ""); // Ready With Your Files (romscan.js)
  $("couchRows").querySelector(".ctile")?.focus();
  $("couchStatus").textContent = "";
}

// Spatial move between tiles (pad.js moveFocus: the nearest tile in that direction, same row / column first).
function couchMove(dir) {
  const tiles = [...$("couchRows").querySelectorAll(".ctile")];
  if (tiles.length && !document.activeElement?.classList?.contains("ctile")) return tiles[0].focus();
  moveFocus(tiles, dir);
}
function couchJumpRow(step) {
  const rows = [...$("couchRows").querySelectorAll(".crow")]; if (!rows.length) return;
  const i = rows.findIndex((s) => s.contains(document.activeElement));
  rows[Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + step))].querySelector(".ctile")?.focus();
}
const couchGame = () => library.find((g) => g.key === document.activeElement?.dataset?.couch);
async function couchPlay() {
  if (document.activeElement?.dataset?.couchsetup) { const id = document.activeElement.dataset.couchsetup; closeCouch(); return romSetUp(id); }
  if (document.activeElement?.dataset?.couchbrowse) { closeCouch(); showView("browse"); setTimeout(() => padTargets()[0]?.focus(), 300); return; }
  const g = couchGame(); if (!g) return;
  if (!couchPlayable(g)) { $("couchStatus").textContent = g.canWine ? (settings.platform === "linux" ? `${g.title} is the Windows version - install Proton from your Steam Library to play it here.` : `${g.title} is the Windows version - set up Wine in Settings to try it on this Mac.`) : `${g.title} is built for ${TARGET_LABEL[g.target] || g.target}.`; return; }
  try { $("couchStatus").textContent = `Starting ${g.title}…`; await window.buddy.gamePlay(g.folder); $("couchStatus").textContent = `${g.title} is starting.`; }
  catch (err) { $("couchStatus").textContent = err.message.replace(/^.*Error: /, ""); }
}
function couchDetails() {
  const g = couchGame(); if (!g) return;
  const d = $("couchDetail"); d.hidden = false;
  const notes = typeof padNotes === "function" ? padNotes(g) : "";
  d.innerHTML = `<h2 translate="no">${esc(g.title)}</h2>
    <p>${esc([g.console, g.tag, TARGET_LABEL[g.target] || g.target].filter(Boolean).join(" · "))}</p>
    ${g.lastPlayed ? `<p>Last played ${esc(fmtDate(g.lastPlayed))}</p>` : ""}
    ${notes ? `<p>Controller notes: ${esc(notes)}</p>` : ""}
    <p class="chint">${esc(hints([["a", "Play"], couchVideoId(g) && ["x", "Watch Trailer"], ["b", "Back"]]))}</p>`;
  d.dataset.key = g.key;
}

// Big Picture Trailers: the game's own gameplay video (the first YouTube link in its README), full screen, loaded only
// when you ask for it, from YouTube's privacy-enhanced player - the same rules as on the game's page.
const couchVideoId = (g) => { const c = typeof catalogOf === "function" ? catalogOf(g) : null, v = c?.facts?.video; return /^[A-Za-z0-9_-]{11}$/.test(v || "") ? v : null; };
function couchTrailer() {
  const g = library.find((x) => x.key === $("couchDetail").dataset.key) || couchGame(), id = g && couchVideoId(g);
  if (!id) { $("couchStatus").textContent = "This game has no gameplay video."; return; }
  $("couchVideoFrame").innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${esc(g.title)} gameplay video" allow="autoplay; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  $("couchVideoHint").textContent = hints([["b", "Close"]]);
  $("couchVideo").hidden = false;
}
function closeTrailer() { $("couchVideoFrame").innerHTML = ""; $("couchVideo").hidden = true; $("couchDetail").hidden ? document.querySelector(".ctile")?.focus() : null; }

// On-Screen Keyboard: search your games with the controller alone (Steam's own keyboard isn't needed).
const CK_KEYS = [..."1234567890QWERTYUIOPASDFGHJKL'ZXCVBNM-.:"];
function openKeys() {
  $("couchKeyGrid").innerHTML = CK_KEYS.map((k) => `<button type="button" data-ck="${esc(k)}">${esc(k)}</button>`).join("")
    + `<button type="button" class="wide" data-ck=" ">Space</button><button type="button" class="wide" data-ck="del">Delete</button><button type="button" class="wide" data-ck="done">Done</button>`;
  $("couchKeysHint").textContent = hints([["a", "Type"], ["x", "Delete"], ["y", "Space"], ["start", "Done"], ["b", "Close"]]);
  $("couchQuery").textContent = couchQ; $("couchKeys").hidden = false; $("couchKeyGrid").querySelector("button").focus();
}
function closeKeys() { $("couchKeys").hidden = true; drawCouch(); }
function keyPress(k) {
  if (k === "done") return closeKeys();
  couchQ = k === "del" ? couchQ.slice(0, -1) : (couchQ + k).slice(0, 40);
  $("couchQuery").textContent = couchQ;
}
$("couchKeyGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-ck]"); if (b) { keyPress(b.dataset.ck); b.focus(); } });
function keysAction(a) {
  if (["up", "down", "left", "right"].includes(a)) return moveFocus([...$("couchKeyGrid").querySelectorAll("button")], a);
  if (a === "a") { const k = document.activeElement?.dataset?.ck; if (k) keyPress(k); }
  else if (a === "x") keyPress("del");
  else if (a === "y") keyPress(" ");
  else if (a === "start" || a === "b") closeKeys();
}
function couchBack() { if (!$("couchDetail").hidden) { $("couchDetail").hidden = true; document.querySelector(`[data-couch="${CSS.escape($("couchDetail").dataset.key || "")}"]`)?.focus(); } else closeCouch(); }
function couchAction(a) {
  if (!$("kioskPad").hidden) return kioskAction(a);
  if (!$("couchKeys").hidden) return keysAction(a);
  if (!$("couchVideo").hidden) { if (a === "b" || a === "start") closeTrailer(); return; }
  if (!$("padPicker").hidden) return padAction(a === "y" ? "a" : a); // the file browser sits above Big Picture Mode: the controller drives it
  if (a === "up" || a === "down" || a === "left" || a === "right") { if ($("couchDetail").hidden) couchMove(a); }
  else if (a === "a") { if (!$("couchDetail").hidden) { $("couchDetail").hidden = true; document.querySelector(`[data-couch="${CSS.escape($("couchDetail").dataset.key)}"]`)?.focus(); } couchPlay(); }
  else if (a === "y") couchDetails();
  else if (a === "x") { if (!$("couchDetail").hidden) couchTrailer(); else openKeys(); }
  else if (a === "b") { if ($("couchDetail").hidden && couchQ) { couchQ = ""; drawCouch(); } else couchBack(); }
  else if (a === "lb") couchJumpRow(-1);
  else if (a === "rb") couchJumpRow(1);
  else if (a === "start") closeCouch();
}

// Controller: edges for buttons, held directions repeat (400 ms, then every 120 ms).
function pollPad(t) {
  if (!couchOn) return;
  const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (pad) {
    const btn = (i) => !!pad.buttons[i]?.pressed;
    const pressed = (i) => btn(i) && !couchPrev[i];
    for (const [n, a] of [["A", "a"], ["B", "b"], ["X", "x"], ["Y", "y"], ["LB", "lb"], ["RB", "rb"], ["START", "start"]]) if (pressed(padIndex(n))) couchAction(a);
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    const dir = btn(padIndex("UP")) || ay < -0.5 ? "up" : btn(padIndex("DOWN")) || ay > 0.5 ? "down" : btn(padIndex("LEFT")) || ax < -0.5 ? "left" : btn(padIndex("RIGHT")) || ax > 0.5 ? "right" : null;
    if (dir && (dir !== couchRepeat.dir || t >= couchRepeat.next)) { couchAction(dir); couchRepeat = { dir, next: t + (dir !== couchRepeat.dir ? 400 : 120) }; }
    if (!dir) couchRepeat = { dir: null, next: 0 };
    couchPrev = pad.buttons.map((b) => b.pressed);
  }
  couchRaf = requestAnimationFrame(pollPad);
}
// Keyboard works the same way (and Tab still walks the tiles).
$("couch").addEventListener("keydown", (e) => {
  // On the on-screen keyboard, a real keyboard types too.
  if (!$("couchKeys").hidden && e.key.length === 1 && /[\w '.:-]/.test(e.key) && e.key !== " ") { e.preventDefault(); keyPress(e.key.toUpperCase()); return; }
  if (!$("couchKeys").hidden && e.key === "Backspace") { e.preventDefault(); keyPress("del"); return; }
  const k = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "a", " ": "a", Escape: "b", i: "y", s: "x", "/": "x", PageUp: "lb", PageDown: "rb" }[e.key];
  if (!k) return; e.preventDefault(); couchAction(k);
});
$("couchRows").addEventListener("click", (e) => { const t = e.target.closest(".ctile"); if (t) { t.focus(); couchPlay(); } });
$("couchExit").onclick = closeCouch;
$("libCouch").onclick = openCouch;
$("bigPicture").onclick = openCouch; // the same mode from any screen: one button pinned to the top right
// A controller turning up while the Library is open: offer Big Picture Mode, once per session.
let couchOffered = false;
window.addEventListener("gamepadconnected", () => { if (!couchOn && !couchOffered && document.querySelector("main > section.view.active")?.dataset.view === "library") { couchOffered = true; toast("Controller connected - Big Picture Mode is in the Installed Games header"); } });
$("startCouch").onchange = () => window.buddy.setSettings({ startCouch: $("startCouch").checked });
window.buddy.couchAtStart().then((on) => { if (on) setTimeout(openCouch, 600); }).catch(() => {});
$("steamSelf").onclick = async () => {
  try { const r = await window.buddy.steamAddSelf(); $("steamSelfState").textContent = `${r.updated ? "Updated" : "Added"} - start Steam and Decomp Buddy is in your library (it opens in Big Picture Mode).`; }
  catch (err) { $("steamSelfState").textContent = err.message.replace(/^.*Error: /, ""); }
};
