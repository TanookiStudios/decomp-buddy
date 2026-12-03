// Add-ons: the Add-Ons screen, each add-on's own screen and game-page panel, and the bridge that answers what an
// add-on asks through window.DecompBuddy (renderer/addon-sdk.js). An add-on lives in a sandboxed frame with its own
// web origin (dbaddon://<id>), so it can't reach this page, window.buddy or the computer: everything goes through
// answer() below, which only knows the questions listed there. Shares app.js globals ($, esc, catalog, showView,
// showDetail, detailGame, toast, catalogOf, loadLists, addonLists).
let addonList = [];
// Every add-on frame on the page. A message is matched to its frame at the moment it arrives (an add-on may ask
// before its page has finished loading), and the main process makes sure a frame can only ever hold its own add-on.
const frameEls = new Set(), frameInfo = new WeakMap();
const liveFrames = () => [...frameEls].filter((el) => el.isConnected || !frameEls.delete(el));
const frameOf = (win) => { for (const el of liveFrames()) if (el.contentWindow === win) return frameInfo.get(el); return null; };
const broadcast = (m, place) => { for (const el of liveFrames()) if (!place || frameInfo.get(el).place === place) post(el.contentWindow, m); };
const ADDON_SANDBOX = "allow-scripts allow-forms";

let officialList = [], githubLatest = {};
async function loadAddons() {
  addonList = await window.buddy.addonsList().catch(() => []);
  renderAddonsScreen(); addonScreens(); addonPanelsReset(); addonBackgrounds(); setupMade = null; addonsSetup();
  // Their Browse lists come back at start-up, without waiting for the add-on itself to load.
  for (const k of [...addonLists.keys()]) if (k.startsWith("addon-")) addonLists.delete(k);
  for (const a of addonList.filter((x) => x.on && !x.error)) { const l = await window.buddy.addonsStorageGet(a.id, LIST_KEY).catch(() => null); if (l?.ids) addonLists.set(`addon-${a.id}`, { title: l.title, ids: new Set(l.ids) }); }
  loadLists();
}
const LIST_KEY = "__db_list"; // where browse.setList is kept (an add-on can't read or write keys starting __db)

// ---- the Add-Ons screen ----
function renderAddonsScreen() {
  $("addonsList").innerHTML = addonList.length ? addonList.map((a) => a.error
    ? `<div class="addonRow bad"><div><b translate="no">${esc(a.name)}</b><span class="sub">Can't load: ${esc(a.error)}</span></div><div class="actions"><button type="button" class="small" data-addon-rm="${esc(a.id)}">Remove</button></div></div>`
    : `<div class="addonRow"><div><b translate="no">${esc(a.name)}</b> <span class="sub" translate="no">${esc(a.version)} · ${esc(a.author)}</span>${a.dev ? ` <span class="chip">Developer Folder</span>` : ""}
        <p class="sub" translate="no">${esc(a.description)}</p>
        <p class="sub">${esc(addonWhere(a))} · ${a.hosts.length ? `Uses: <span translate="no">${a.hosts.map(esc).join(", ")}</span>` : "Doesn't use the internet"}</p></div>
      <div class="actions">${addonUpdate(a) ? `<button type="button" class="small primary" data-addon-update="${esc(a.id)}">Update To ${esc(addonUpdate(a).version)}</button>` : ""}<label class="check"><input type="checkbox" data-addon-on="${esc(a.id)}"${a.on ? " checked" : ""}> On</label>${a.dev ? `<button type="button" class="small" data-addon-reload="${esc(a.id)}">Reload</button>` : ""}<button type="button" class="small" data-addon-rm="${esc(a.id)}">${a.dev ? "Forget" : "Remove"}</button></div></div>`).join("")
    : `<p class="sub">No add-ons yet. Install one from a file or a GitHub link, or make your own.</p>`;
}
// Add-On Updates: a newer version on the official list (for anything with that id), or in the newest release of the
// GitHub project it was installed from. { version, source } or null.
function addonUpdate(a) {
  if (a.dev || a.error) return null;
  const o = officialList.find((x) => x.id === a.id);
  if (o && newerVersionJs(a.version, o.version)) return { version: o.version, source: { url: o.zipUrl, sha256: o.sha256 } };
  const g = githubLatest[a.id];
  if (g && a.source && a.source !== "list" && newerVersionJs(a.version, g)) return { version: g, source: a.source };
  return null;
}
function newerVersionJs(a, b) { const p = (v) => (/^\d+(\.\d+){0,3}$/.test(String(v || "")) ? String(v).split(".").map(Number) : null), x = p(a), y = p(b); if (!x || !y) return false; for (let i = 0; i < 4; i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d > 0; } return false; } // same as src/addons.js newerVersion
// The official list: install in one press (the same look-first window as any add-on).
function renderOfficial() {
  $("addonsOfficial").innerHTML = officialList.length ? officialList.map((o) => { const have = addonList.find((a) => a.id === o.id);
    return `<div class="addonRow"><div><b translate="no">${esc(o.name)}</b> <span class="sub" translate="no">${esc(o.version)} · ${esc(o.author)}</span>
      <p class="sub" translate="no">${esc(o.description)}</p><p class="sub">${esc(addonWhere(o))} · ${o.hosts?.length ? `Uses: <span translate="no">${o.hosts.map(esc).join(", ")}</span>` : "Doesn't use the internet"}</p></div>
      <div class="actions">${have ? (addonUpdate(have) ? "" : `<span class="badge inst">Installed</span>`) : `<button type="button" class="small primary" data-official="${esc(o.id)}">Install</button>`}</div></div>`; }).join("")
    : `<p class="sub">No add-ons on the official list yet. Developers can send theirs in at decompbuddy.com/developers/addons.</p>`;
}
async function loadOfficial() {
  [officialList, githubLatest] = await Promise.all([window.buddy.addonsOfficial().catch(() => []), window.buddy.addonsGithubLatest().catch(() => ({}))]);
  renderOfficial(); renderAddonsScreen();
}
// From the website's Official Add-On List (decompbuddy://addon?id=...): show that add-on and open its look-first window.
async function showOfficialAddon(id) {
  await loadOfficial(); const b = $("addonsOfficial").querySelector(`[data-official="${CSS.escape(id)}"]`);
  if (b) { b.scrollIntoView({ block: "center" }); b.click(); } else status(addonList.some((a) => a.id === id) ? "That add-on is already installed." : "That add-on isn't on the official list right now.", "warn");
}
$("addonsOfficial").addEventListener("click", (e) => { const b = e.target.closest("[data-official]"); if (!b) return; const o = officialList.find((x) => x.id === b.dataset.official); if (o) addonInspect({ url: o.zipUrl, sha256: o.sha256 }); });
const addonWhere = (a) => [a.screen && `Adds a screen: ${a.screen.title}`, a.gamePanel && `Adds a panel to game pages: ${a.gamePanel.title}`, a.setupPanel && `Adds a panel to Game Setup: ${a.setupPanel.title}`, a.background && "Runs in the background while Decomp Buddy is open"].filter(Boolean).join(" · ");

$("addonsList").addEventListener("change", async (e) => {
  const id = e.target.dataset.addonOn; if (!id) return;
  try { await window.buddy.addonsToggle(id, e.target.checked); } catch (err) { toast(err.message.replace(/^.*Error: /, "")); }
  loadAddons();
});
$("addonsList").addEventListener("click", async (e) => {
  const up = e.target.closest("[data-addon-update]"); if (up) { const a = addonList.find((x) => x.id === up.dataset.addonUpdate), u = a && addonUpdate(a); if (u) addonInspect(u.source); return; }
  const rm = e.target.closest("[data-addon-rm]"), rl = e.target.closest("[data-addon-reload]");
  if (rl) return addonReload(rl.dataset.addonReload);
  if (!rm) return;
  const a = addonList.find((x) => x.id === rm.dataset.addonRm);
  if (!a || !confirm(a.dev ? `Stop loading ${a.name} from its folder? The folder isn't touched.` : `Remove ${a.name}? It goes to the Trash, with anything it saved.`)) return;
  try { await window.buddy.addonsRemove(a.id); } catch (err) { toast(err.message.replace(/^.*Error: /, "")); }
  loadAddons();
});

// Installing: look at it first. The player sees its name, who made it, where it shows up and which websites it uses.
let addonToken = null;
async function addonInspect(source) {
  if (!source) return;
  $("addonsStatus").textContent = typeof source === "object" ? "Downloading and checking the add-on…" : "Checking the add-on…";
  try {
    const r = await window.buddy.addonsInspect(source); addonToken = r.token; const m = r.manifest;
    $("addonAskName").textContent = `${m.name} ${m.version}`;
    $("addonAskBy").textContent = `By ${m.author}`;
    $("addonAskDesc").textContent = m.description;
    $("addonAskWhere").textContent = addonWhere(m);
    $("addonAskNet").innerHTML = m.hosts.length ? `It will talk to these websites: <b translate="no">${m.hosts.map(esc).join(", ")}</b>` : "It doesn't use the internet.";
    $("addonAskReplaces").textContent = r.replaces ? `This replaces version ${r.replaces.version} you already have.` : "";
    $("addonsStatus").textContent = "";
    $("addonAsk").showModal();
  } catch (err) { $("addonsStatus").textContent = `Couldn't use that add-on: ${err.message.replace(/^.*Error: /, "")}`; }
}
$("addonFromFile").onclick = async () => addonInspect(await window.buddy.addonsPick(false));
$("addonFromFolder").onclick = async () => addonInspect(await window.buddy.addonsPick(true));
$("addonFromGitHub").onclick = () => addonInspect($("addonGitHub").value.trim());
$("addonAskYes").onclick = async () => {
  $("addonAsk").close();
  try { const m = await window.buddy.addonsInstall(addonToken); toast(`${m.name} is installed.`); $("addonGitHub").value = ""; setTimeout(renderOfficial, 300); }
  catch (err) { $("addonsStatus").textContent = err.message.replace(/^.*Error: /, ""); }
  addonToken = null; loadAddons();
};
$("addonAskNo").onclick = () => { $("addonAsk").close(); window.buddy.addonsCancel(); addonToken = null; };
$("addonDev").onclick = async () => {
  const folder = await window.buddy.addonsPick(true); if (!folder) return;
  try { await window.buddy.addonsDevAdd(folder); $("addonsStatus").textContent = "Loaded. It reloads by itself when you save a file in that folder."; }
  catch (err) { $("addonsStatus").textContent = `Couldn't load that folder: ${err.message.replace(/^.*Error: /, "")}`; }
  loadAddons();
};
// Drag an add-on's .zip (or its folder) onto the Add-Ons screen: same as Install From A Zip File.
$("addons").addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) { e.preventDefault(); $("addons").classList.add("drop"); } });
$("addons").addEventListener("dragleave", () => $("addons").classList.remove("drop"));
$("addons").addEventListener("drop", (e) => { e.preventDefault(); $("addons").classList.remove("drop"); const f = e.dataTransfer.files?.[0]; const p = f && window.buddy.pathForFile(f); if (p) addonInspect(p); });
$("addonGuide").onclick = (e) => { e.preventDefault(); window.buddy.openExternal("https://decompbuddy.com/developers/addons"); };

// ---- frames ----
function addonFrame(a, place) {
  const f = document.createElement("iframe");
  f.className = place === "screen" ? "addonScreen" : "addonPanelFrame";
  f.setAttribute("sandbox", ADDON_SANDBOX);
  f.setAttribute("title", place === "screen" ? a.screen.title : place === "gamePanel" ? a.gamePanel.title : place === "setupPanel" ? a.setupPanel.title : `${a.name} (background)`);
  f.setAttribute("referrerpolicy", "no-referrer");
  f.src = `dbaddon://${a.id}/${a.entry}`;
  frameEls.add(f); frameInfo.set(f, { addon: a, place, el: f });
  f.addEventListener("load", () => post(f.contentWindow, { event: "theme", data: themeNow() }));
  return f;
}
// Its own screen: a button in the sidebar under Add-Ons, and a view of its own.
function addonScreens() {
  document.querySelectorAll("[data-addon-nav], section[data-addon-view]").forEach((x) => x.remove());
  const after = document.querySelector('nav.side button[data-nav="addons"]');
  for (const a of addonList.filter((x) => x.on && x.screen && !x.error).reverse()) {
    const view = `addon-${a.id}`, b = document.createElement("button");
    b.type = "button"; b.dataset.nav = view; b.dataset.addonNav = a.id; b.className = "addonNav"; b.setAttribute("translate", "no"); b.textContent = a.screen.title;
    b.onclick = () => { showView(view); const s = document.querySelector(`section[data-view="${view}"]`); if (s && !s.querySelector("iframe")) s.append(addonFrame(a, "screen")); };
    after.after(b);
    const s = document.createElement("section");
    s.className = "view addonView"; s.dataset.view = view; s.dataset.addonView = a.id; s.setAttribute("aria-label", a.screen.title);
    document.querySelector("main").append(s);
  }
}
// Background add-ons: a hidden frame each, from start-up, so they hear about games being played. They can't open
// windows or start games (those need the player looking at the add-on: its screen or its panel).
// One that's already running keeps running when the list reloads (installing or switching another add-on, Update All):
// only a removed, switched-off or updated one stops, and a new one starts. Rebuilding them all cut work off midway.
function addonBackgrounds() {
  const box = $("addonBackground"), want = addonList.filter((x) => x.on && x.background && !x.error), keyOf = (a) => `${a.id}@${a.version}`;
  const keys = new Set(want.map(keyOf)); // a frame taken out of the page, even to put it back, starts over: never move one
  for (const f of [...box.children]) if (!keys.has(f.dataset.bgKey)) f.remove();
  const have = new Set([...box.children].map((f) => f.dataset.bgKey));
  for (const a of want) if (!have.has(keyOf(a))) { const f = addonFrame(a, "background"); f.dataset.bgKey = keyOf(a); box.append(f); }
}
// Its sidebar button's badge (ui.setBadge), e.g. a count.
function addonBadge(id, text) {
  const b = document.querySelector(`[data-addon-nav="${CSS.escape(id)}"]`); if (!b) throw new Error("This add-on has no screen to put a badge on.");
  let s = b.querySelector(".badge"); if (!text) { s?.remove(); return; }
  if (!s) { s = document.createElement("span"); s.className = "badge upd"; b.append(" ", s); }
  s.textContent = String(text).slice(0, 4);
}
// Panels on a game page: made once, then told which game is showing.
let panelsMade = false;
function addonPanelsReset() { panelsMade = false; $("detailAddons").innerHTML = ""; }
function addonsDetail(g) {
  const list = addonList.filter((x) => x.on && x.gamePanel && !x.error);
  if (!panelsMade) {
    panelsMade = true;
    for (const a of list) {
      const box = document.createElement("section"); box.className = "addonPanel";
      box.innerHTML = `<h3><span translate="no">${esc(a.gamePanel.title)}</span> <span class="sub">· Add-on: <span translate="no">${esc(a.name)}</span></span></h3>`;
      box.append(addonFrame(a, "gamePanel")); $("detailAddons").append(box);
    }
  }
  broadcast({ event: "gameShown", data: { id: g.id } }, "gamePanel");
}
// Panels on Game Setup (setupPanel): one per add-on, above the required-file rows, while there are games to set up.
// Made again only when the add-ons or "anything to set up" change (re-making a frame restarts it); told of every change.
let setupMade = "";
const setupRows = () => games.filter((g) => g.ok && !skipped.has(g.id)).map((g) => ({ id: g.id, title: g.game_title, console: g.console,
  rows: g.game_files.map((f, i) => { const v = verifications.get(`${g.id}:${i}`); return { row: i, label: f.label, kind: f.kind, formats: f.accepted_formats || [],
    expectedFilename: f.expected_filename || null, region: f.expected_region || null, filled: !!picks.get(g.id)?.[i], check: v ? (v.pending ? "checking" : v.status) : null, summary: v && !v.pending ? v.summary : null }; }) }));
function addonsSetup() {
  const list = addonList.filter((x) => x.on && x.setupPanel && !x.error), any = games.some((g) => g.ok && g.game_files?.length);
  const key = any ? list.map((a) => `${a.id}@${a.version}`).join() : "";
  if (key !== setupMade) {
    setupMade = key;
    $("setupAddons").replaceChildren(...(any ? list : []).map((a) => {
      const box = document.createElement("section"); box.className = "addonPanel";
      box.innerHTML = `<h3><span translate="no">${esc(a.setupPanel.title)}</span> <span class="sub">· Add-on: <span translate="no">${esc(a.name)}</span></span></h3>`;
      box.append(addonFrame(a, "setupPanel")); return box;
    }));
  }
  broadcast({ event: "setupChanged", data: setupRows() }, "setupPanel");
}
// The player says yes (or no) to a file an add-on offers for a row.
function askAttach(a, g, f, file) {
  const d = $("addonAttach"), mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
  $("addonAttachWhat").textContent = `${a.name} wants to use ${file.name} (${mb(file.size)}) for “${f.label}” in ${g.game_title}.`;
  return new Promise((resolve) => {
    const done = (yes) => { $("addonAttachYes").onclick = $("addonAttachNo").onclick = d.oncancel = null; d.close(); resolve(yes); };
    $("addonAttachYes").onclick = () => done(true); $("addonAttachNo").onclick = () => done(false); d.oncancel = (e) => { e.preventDefault(); done(false); };
    d.showModal(); $("addonAttachNo").focus();
  });
}
function addonReload(id) { for (const el of liveFrames()) if (frameInfo.get(el).addon.id === id) el.src = el.src; }
window.buddy.onAddonsChanged(({ id }) => { toast(`Reloaded ${id}.`); addonReload(id); });

// ---- the bridge ----
const post = (w, m) => { try { w.postMessage({ db: 1, ...m }, "*"); } catch {} };
function themeNow() {
  const cs = getComputedStyle(document.documentElement), v = (k) => cs.getPropertyValue(`--${k}`).trim();
  return { bg: v("bg"), fg: v("fg"), card: v("card"), line: v("line"), muted: v("muted"), accent: v("accent"), accentfg: v("accentfg"), dark: cs.colorScheme.includes("dark") };
}
new MutationObserver(() => broadcast({ event: "theme", data: themeNow() })).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-season", "style", "class"] });
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => broadcast({ event: "theme", data: themeNow() }));

const gameOut = (g) => ({ id: g.id, slug: g.slug || null, title: g.title, console: g.console, platforms: g.platforms || [], completeness: g.facts?.completeness || "unknown",
  features: Object.keys(g.facts?.features || {}), genres: g.genres || [], repo: g.owner ? `${g.owner}/${g.repo}` : null, url: g.slug ? `https://decompbuddy.com/games/${g.slug}` : null });
// Things that open a window or start something only work while the player is looking at the add-on.
const seen = (fr) => { if (fr.place === "background" || document.hidden || !fr.el.getClientRects().length) throw new Error("Only from the add-on's screen or panel, while it's showing."); };
const ownKey = (k) => { k = String(k); if (k.startsWith("__db")) throw new Error("Keys starting __db are Decomp Buddy's."); return k; };
const ANSWER = {
  "info": (fr) => ({ app: "Decomp Buddy", version: $("appVersion").textContent.replace(/[^\d.]/g, ""), place: fr.place }),
  "games.list": async () => { if (!catalog.games.length) await loadCatalog({ refresh: false }); return catalog.games.map(gameOut); },
  "games.current": (fr) => (fr.place === "gamePanel" && detailGame ? gameOut(detailGame) : null),
  "library.list": async () => (await window.buddy.libraryList()).map((x) => ({ id: catalogOf(x)?.id || null, title: x.title, console: x.console, minutesPlayed: x.playMinutes || 0, lastPlayed: x.lastPlayed || null })),
  "storage.get": (fr, key) => window.buddy.addonsStorageGet(fr.addon.id, ownKey(key)),
  "storage.set": (fr, key, value) => window.buddy.addonsStorageSet(fr.addon.id, ownKey(key), value),
  "net.fetch": (fr, url, opts) => window.buddy.addonsFetch(fr.addon.id, url, opts || {}),
  "files.open": (fr, opts) => { seen(fr); return window.buddy.addonsFileOpen(fr.addon.id, opts || {}); },
  "files.save": (fr, name, data, opts) => { seen(fr); return window.buddy.addonsFileSave(fr.addon.id, String(name || ""), data, opts?.encoding, !!opts?.ref); },
  "setup.current": (fr) => (fr.place === "setupPanel" ? setupRows() : null),
  // A file this add-on opened or saved (its ref), for one row: only after the player says yes, and checked exactly like
  // Choose… (usePick). Resolves to { check, summary }, or null if the player said no.
  "setup.attach": async (fr, gameId, row, ref) => {
    seen(fr); if (fr.place !== "setupPanel") throw new Error("Only from a Game Setup panel.");
    const g = games.find((x) => x.ok && x.id === String(gameId)), i = Number(row), f = g?.game_files[i];
    if (!g || skipped.has(g.id)) throw new Error("That game isn't being set up."); if (!Number.isInteger(i) || !f) throw new Error("That game has no such row.");
    const file = await window.buddy.addonsFileRef(fr.addon.id, String(ref?.ref ?? ref ?? ""));
    if (!file) throw new Error("That isn't a file this add-on opened or saved.");
    if (!(await askAttach(fr.addon, g, f, file))) return null;
    autoFrom.delete(`${g.id}:${i}`); await usePick(g, i, file.path);
    const v = verifications.get(`${g.id}:${i}`) || {}; return { check: v.status || null, summary: v.summary || null };
  },
  // Companion Files: where to get one Companion File row's file. Decomp Buddy shows its own button on the row and does
  // the transfer, the folder and the checks; the add-on never sees a path. Only https addresses this add-on may use
  // (its hosts) and magnet links count. An empty list takes the offer back. Resolves { sources, dropped }.
  "setup.offer": async (fr, gameId, row, sources) => {
    seen(fr); if (fr.place !== "setupPanel") throw new Error("Only from a Game Setup panel.");
    const g = games.find((x) => x.ok && x.id === String(gameId)), i = Number(row), f = g?.game_files[i];
    if (!g || skipped.has(g.id)) throw new Error("That game isn't being set up."); if (!Number.isInteger(i) || !f) throw new Error("That game has no such row.");
    if (f.kind !== "companion") throw new Error("Sources can only be offered for a Companion File row.");
    const key = `${g.id}:${i}`, cur = companion.get(key);
    if (cur?.busy) throw new Error("That row's file is on its way already.");
    const list = Array.isArray(sources) ? sources.slice(0, 10).map((s) => ({ url: String(s?.url ?? s ?? ""), name: s?.name ? String(s.name) : null, size: Number(s?.size) || null, sha256: s?.sha256 ? String(s.sha256) : null })) : [];
    if (!list.length) { companion.delete(key); renderGames(); return { sources: 0, dropped: [] }; }
    const r = await window.buddy.companionCheck({ addonId: fr.addon.id, sources: list });
    if (!r.count) throw new Error(`None of those sources can be used: ${r.dropped.join("; ")}`);
    companion.set(key, { addon: { id: fr.addon.id, name: fr.addon.name }, sources: list, next: 0, busy: false, progress: null, error: null });
    renderGames(); return { sources: r.count, dropped: r.dropped };
  },
  "ui.notify": (fr, title, body) => window.buddy.addonsNotify(fr.addon.id, title, body),
  "ui.setBadge": (fr, text) => { addonBadge(fr.addon.id, text); return true; },
  "clipboard.copy": (_fr, text) => window.buddy.copyText(String(text ?? "").slice(0, 100000)).then(() => true),
  "library.play": async (fr, id) => {
    seen(fr);
    const lib = (await window.buddy.libraryList()).find((x) => catalogOf(x)?.id === id); if (!lib) throw new Error("That game isn't installed.");
    const r = await window.buddy.gamePlay(lib.folder); toast(`${fr.addon.name} started ${lib.title}.`); return { started: !r?.howTo };
  },
  "games.install": (fr, id) => { seen(fr); if (!catalog.games.some((x) => x.id === id)) throw new Error("No game with that id."); addToLinks([id], { simple: true }); return true; },
  "ui.openGame": (_fr, id) => { const g = catalog.games.find((x) => x.id === id); if (!g) throw new Error("No game with that id."); showDetail(g); return true; },
  "ui.openLink": (_fr, url) => { if (!/^https:\/\//i.test(String(url))) throw new Error("Only https:// links."); window.buddy.openExternal(String(url)); return true; },
  "ui.toast": (fr, text) => { toast(`${fr.addon.name}: ${String(text).slice(0, 140)}`); return true; },
  "ui.setHeight": (fr, px) => { if (fr.place === "gamePanel" || fr.place === "setupPanel") fr.el.style.height = `${Math.max(40, Math.min(4000, Number(px) || 0))}px`; return true; },
  "browse.setList": (fr, list) => {
    const key = `addon-${fr.addon.id}`, clean = list ? { title: String(list.title || fr.addon.name).slice(0, 40), ids: (Array.isArray(list.ids) ? list.ids : []).slice(0, 20000).map(String) } : null;
    if (!clean) addonLists.delete(key); else addonLists.set(key, { title: clean.title, ids: new Set(clean.ids) });
    loadLists(); return window.buddy.addonsStorageSet(fr.addon.id, LIST_KEY, clean);
  },
};
window.addEventListener("message", async (e) => {
  const m = e.data, fr = m && m.db === 1 ? frameOf(e.source) : null;
  if (!fr || !m || m.db !== 1 || !Number.isInteger(m.call)) return; // only our add-on frames, only SDK calls
  const fn = Object.hasOwn(ANSWER, m.method) ? ANSWER[m.method] : null;
  try { if (!fn) throw new Error(`Unknown: ${m.method}`); post(e.source, { reply: m.call, result: await fn(fr, ...(Array.isArray(m.args) ? m.args : [])) }); }
  catch (err) { post(e.source, { reply: m.call, error: String(err?.message || err).replace(/^.*Error: /, "") }); }
});
// Played a game: every add-on hears which and for how long.
window.buddy.onGamePlayed(async ({ folder, minutes }) => {
  if (!liveFrames().length) return;
  const lib = (await window.buddy.libraryList().catch(() => [])).find((x) => x.folder === folder); if (!lib) return;
  const data = { id: catalogOf(lib)?.id || null, title: lib.title, minutes };
  broadcast({ event: "gamePlayed", data });
});

loadAddons().then(() => { window.buddy.addonsDevWatch(); loadOfficial(); });
document.querySelector('nav.side button[data-nav="addons"]')?.addEventListener("click", () => loadOfficial());
