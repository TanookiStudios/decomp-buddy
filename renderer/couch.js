// Big Picture Mode: the Library full screen, big tiles, driven by a controller (or the arrow keys).
// A plays, Y shows details, B goes back, LB/RB jump between rows, Start (or Escape) leaves.
// Works with any pad the browser maps as "standard" (Xbox, PlayStation, Switch Pro, Steam Deck).
// Shares app.js/more.js globals ($, esc, library, renderLibrary, fmtDate, playButton, TARGET_LABEL).

let couchOn = false, couchRaf = null, couchPrev = [], couchRepeat = { dir: null, next: 0 }, couchReturn = null;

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
  $("couch").hidden = true; $("couchDetail").hidden = true;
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
  const rows = [recent.length && ["Continue Playing", recent], ["All Games", library.filter((g) => !g.onConsole).sort((a, b) => a.title.localeCompare(b.title))]].filter(Boolean);
  // Always a way to more games: Big Picture Mode is where Steam's shortcut lands, and a new library would otherwise be a dead end.
  const more = `<button class="ctile" type="button" data-couchbrowse="1" aria-label="Get More Games: browse the catalog and set games up"><span class="cnocover">+</span><span class="ctitle">Get More Games</span></button>`;
  $("couchRows").innerHTML = (library.length ? "" : `<p class="chint">Nothing set up yet. Choose Get More Games to pick some - the controller works everywhere.</p>`)
    + rows.map(([t, list], r) => `<section class="crow" data-row="${r}" aria-label="${esc(t)}"><h2>${esc(t)}</h2><div class="ctiles">${list.map(couchTile).join("")}${t === "All Games" ? more : ""}</div></section>`).join("")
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
    <p class="chint">A Play · B Back</p>`;
  d.dataset.key = g.key;
}
function couchBack() { if (!$("couchDetail").hidden) { $("couchDetail").hidden = true; document.querySelector(`[data-couch="${CSS.escape($("couchDetail").dataset.key || "")}"]`)?.focus(); } else closeCouch(); }
function couchAction(a) {
  if (!$("kioskPad").hidden) return kioskAction(a);
  if (!$("padPicker").hidden) return padAction(a === "y" ? "a" : a); // the file browser sits above Big Picture Mode: the controller drives it
  if (a === "up" || a === "down" || a === "left" || a === "right") { if ($("couchDetail").hidden) couchMove(a); }
  else if (a === "a") { if (!$("couchDetail").hidden) { $("couchDetail").hidden = true; document.querySelector(`[data-couch="${CSS.escape($("couchDetail").dataset.key)}"]`)?.focus(); } couchPlay(); }
  else if (a === "y") couchDetails();
  else if (a === "b") couchBack();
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
    for (const [n, a] of [["A", "a"], ["B", "b"], ["Y", "y"], ["LB", "lb"], ["RB", "rb"], ["START", "start"]]) if (pressed(padIndex(n))) couchAction(a);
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
  const k = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "a", " ": "a", Escape: "b", i: "y", PageUp: "lb", PageDown: "rb" }[e.key];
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
