// Scan My Game Files (For You): point the app at the folder where you keep your own game files, watch it look
// through them, then see the games you can set up right now (Ready With Your Files, one-click Set Up) and the ones
// a file short (Almost Ready). Only reads files already on this computer; nothing about them is sent anywhere.
// Matching is src/romindex.js (playableFromLibrary / almostFromLibrary); scanning is the Settings library's own.
// Shares app.js's globals ($, esc, settings, catalog, coverArt, iconCache, addToLinks, status, showView).

let romReady = [], romAlmostList = [], romFolderCount = 0, romFileCount = 0, romScanning = false, romShelfHtml = "";
const romGame = (id) => catalog.games.find((g) => g.id === id);
// Only games that are in the catalog count (a plan can outlive its listing).
const romReadyGames = () => romReady.map((r) => romGame(r.id)).filter(Boolean);

async function loadRomShelves() {
  const st = await window.buddy.romStatus().catch(() => null);
  romFolderCount = st?.folders.length || 0; romFileCount = st?.files || 0; romScanning = !!st?.scanning;
  const target = settings.hostTarget; // Set Up here builds for this computer (Download Selected Games' own choice)
  [romReady, romAlmostList] = romFolderCount && st.files ? await Promise.all([window.buddy.romPlayable(target).catch(() => []), window.buddy.romAlmost(target).catch(() => [])]) : [[], []];
  renderRomScan();
}

function renderRomScan() {
  $("romScanGo").textContent = romFolderCount ? "Scan Again" : "Scan My Game Files";
  $("romScanGo").disabled = romScanning; $("romScanMore").hidden = !romFolderCount || romScanning; $("romScanStop").hidden = !romScanning;
  if (!romScanning) { $("romScanBar").hidden = true; $("romScanCount").textContent = ""; }
  const ready = romReadyGames(), almost = romAlmostList.filter((a) => romGame(a.id));
  if (!romScanning && romFolderCount) $("romScanResult").textContent = !romFileCount ? "No game files found in your folders yet." : catalog.games.length ? romResultLine(ready.length) : "";
  const tile = (g, lines, act) => `<div class="gtile" tabindex="0" data-card="${esc(g.id)}" aria-label="${esc(g.title)} - ${esc(g.console)}">
    <div class="cover" data-cat="detail" data-id="${esc(g.id)}"><div data-icon="${esc(g.id)}">${coverArt(g)}</div></div>
    <div class="t"><h4 translate="no"><a href="#" data-cat="detail" data-id="${esc(g.id)}">${esc(g.title)}</a></h4><div class="line">${esc(g.console)}</div>${lines}</div>
    <div class="acts">${act}</div></div>`;
  const files = (list) => list.map((f) => `<div class="line good" title="${esc(f.why)}">Uses Your File: <span translate="no">${esc(f.file)}</span></div>`).join("");
  const readyHtml = ready.map((g) => tile(g, files(romReady.find((r) => r.id === g.id).files), `<button class="small primary" type="button" data-rs="setup" data-id="${esc(g.id)}" aria-label="Set Up ${esc(g.title)}">Set Up</button>`)).join("");
  const almostHtml = almost.map((a) => { const g = romGame(a.id); return tile(g, files(a.files) + `<div class="line">Still Missing: ${esc(a.missing.join(", "))}</div>`, ""); }).join("");
  const html = (ready.length ? `<h2 class="group-head">Ready With Your Files<span class="n">${ready.length}</span></h2><div class="tiles">${readyHtml}</div>` : "")
    + (almost.length ? `<h2 class="group-head">Almost Ready<span class="n">${almost.length}</span></h2><p class="sub">You have some of the files these games need. Add the missing ones to a scanned folder and scan again.</p><div class="tiles">${almostHtml}</div>` : "");
  if (html !== romShelfHtml) { romShelfHtml = html; $("romShelves").innerHTML = html; } // unchanged: keep focus where it is
}
const romResultLine = (n) => n ? `You can set up ${n} ${n === 1 ? "game" : "games"} right now with your files.` : "None of the catalog's games match these files yet. Games that need a file you have show up here as soon as one is added.";

// quiet: the scan at start - no announcements, and nothing asked if there's no folder.
async function runRomScan({ quiet = false } = {}) {
  if (romScanning) return;
  if (!quiet && !romFolderCount) { romFolderCount = (await window.buddy.romFolders({ add: true })).length; if (!romFolderCount) return; }
  romScanning = true; renderRomScan();
  $("romScanBar").hidden = false; $("romScanBar").value = 0; $("romScanBar").max = 1;
  if (!quiet) { $("romScanResult").textContent = ""; $("romScanSay").textContent = "Scanning your game files…"; }
  let said = "";
  try { const r = await window.buddy.romScan(); if (r.cancelled) said = "Stopped. The files looked at so far still count."; }
  catch (err) { said = err.message.replace(/^.*Error: /, ""); }
  romScanning = false;
  await loadRomShelves();
  if (!quiet) $("romScanSay").textContent = said || $("romScanResult").textContent;
}

window.buddy.onRomProgress((p) => {
  if (!romScanning) return;
  $("romScanBar").max = p.total || 1; $("romScanBar").value = p.done;
  $("romScanCount").textContent = `Looked at ${p.done} of ${p.total} files (${p.file})`;
});
$("romScanGo").onclick = () => runRomScan();
$("romScanMore").onclick = async () => { const before = romFolderCount; romFolderCount = (await window.buddy.romFolders({ add: true })).length; if (romFolderCount > before) runRomScan(); };
$("romScanStop").onclick = () => window.buddy.romCancel();
// One click from a Ready tile to the set-up screen: the published plan is read and the matching file is filled in.
async function romSetUp(id) {
  const g = romGame(id); if (!g) return;
  await addToLinks([g.id], { simple: true });
  status(`Getting ${g.title} ready with your file.`, "ok");
}
$("romShelves").onclick = (e) => {
  const b = e.target.closest('[data-rs="setup"]');
  if (b) return romSetUp(b.dataset.id);
  $("catalogList").onclick(e); // the cover and the title open the game's page, as everywhere else
};

// First run: offered once, after the where-games-go and count-my-set-ups questions.
async function scanAskDone() { await window.buddy.setSettings({ romScanAsked: true }); settings.romScanAsked = true; $("scanAsk").hidden = true; }
$("scanAskGo").onclick = async () => { await scanAskDone(); showView("foryou"); runRomScan(); };
$("scanAskNo").onclick = scanAskDone;
$("romRescan").onchange = () => window.buddy.setSettings({ romRescan: $("romRescan").checked });

// At start: folders already set -> a quiet incremental rescan (only new or changed files are read), then the shelves.
async function romAutoScan() {
  await loadRomShelves();
  if (romFolderCount && settings.romRescan !== false) await runRomScan({ quiet: true });
}

// Big Picture Mode (couch.js): Ready With Your Files as a row; A sets the game up.
function romCouchRow(r) {
  const ready = romReadyGames(); if (!ready.length || kioskLocked) return ""; // Kiosk Mode: play only, nothing new set up
  const tile = (g) => { const art = iconCache.get(g.id); return `<button class="ctile" type="button" data-couchsetup="${esc(g.id)}" aria-label="${esc(`Set Up ${g.title}. Ready with your files`)}">${typeof art === "string" && art !== "pending" ? `<img src="${art}" alt="">` : `<span class="cnocover" translate="no">${esc(g.title)}</span>`}<span class="ctitle" translate="no">${esc(g.title)}</span></button>`; };
  return `<section class="crow" data-row="${r}" aria-label="Ready With Your Files"><h2>Ready With Your Files</h2><div class="ctiles">${ready.map(tile).join("")}</div></section>`;
}
