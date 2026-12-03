// Startup logo (#splash in index.html): its own CSS animation fades it after about a second and a half, however long the
// page takes to load (a cold first launch after an update used to leave it covering the app). It never takes clicks;
// once the page is built and the fade is over, it is removed.
window.addEventListener("load", () => setTimeout(() => document.getElementById("splash")?.remove(), 1800));
const $ = (id) => document.getElementById(id);
const log = (m) => { $("log").textContent += m + "\n"; $("log").scrollTop = $("log").scrollHeight; };
const status = (m, cls = "") => { $("status").textContent = m; $("status").className = `status ${cls}`; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let hasKey = false;
// Download Selected Games (from Browse) uses the Set Up screen without the links box, Build For or the folder:
// this computer, its Install Folder, read straight away from the stored install steps. The sidebar's
// Install From GitHub shows the full page again.
let simpleFlow = false;
function setSimple(on) {
  simpleFlow = on;
  for (const id of ["setup-view", "results"]) $(id).classList.toggle("simple", on);
  $("outDir").value = on ? settings.installDir || "" : settings.outDir || "";
  $("logBox").open = !on;
  renderLibFolders();
}

// Settings tabs: click, or the arrow keys / Home / End on the tab row. The last one picked stays picked next time.
function settingsTab(key, focus = false) {
  const btn = document.querySelector(`#settings .setTabs [data-settab="${key}"]`); if (!btn) return;
  document.querySelectorAll("#settings .setTabs [data-settab]").forEach((b) => { const on = b === btn; b.setAttribute("aria-selected", on); });
  document.querySelectorAll("#settings .setTab").forEach((p) => (p.hidden = p.dataset.settab !== key));
  if (focus) btn.focus();
  try { localStorage.setItem("settingsTab", key); } catch {}
}
// "#settings": Browse's tab rows share the .setTabs look and come first in the page (0.37.0-0.37.1 hooked these up to them).
document.querySelector("#settings .setTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-settab]"); if (b) settingsTab(b.dataset.settab); });
document.querySelector("#settings .setTabs").addEventListener("keydown", (e) => {
  const tabs = [...document.querySelectorAll("#settings .setTabs [data-settab]")], i = tabs.indexOf(document.activeElement); if (i < 0) return;
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (to === undefined) return;
  e.preventDefault(); settingsTab(tabs[(to + tabs.length) % tabs.length].dataset.settab, true);
});
try { const t = localStorage.getItem("settingsTab"); if (t) settingsTab(t); } catch {}
document.addEventListener("click", (e) => { const b = e.target.closest(".browseTabs [data-btab]"); if (b) { showView(b.dataset.btab); if (b.dataset.btab === "new" && typeof renderNewGames === "function") renderNewGames(); if (b.dataset.btab === "foryou" && typeof renderForYou === "function") renderForYou(); } });
function showView(name) {
  document.querySelectorAll("main > section.view").forEach((v) => v.classList.toggle("active", v.dataset.view === name));
  // New Games and Games You May Like are tabs of Browse: Browse Games stays lit in the sidebar for all three.
  const navName = ["new", "foryou"].includes(name) ? "browse" : name;
  document.querySelectorAll("nav.side button[data-nav]").forEach((b) => b.classList.toggle("active", b.dataset.nav === navName));
  document.querySelectorAll(".browseTabs [data-btab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.btab === name));
  if (["browse", "new", "foryou"].includes(name) && !catalog.games.length) loadCatalog();
  if (name === "admin") { renderPublished(); renderDead(); renderStats(); renderSuggestions(); if (catalog.games.length) plansStatus(); else loadCatalog({ refresh: false }).then(plansStatus); }
  if (name === "library") { renderLibrary(); renderPad(); }
  if (name === "settings") { renderRomLibrary(); renderLocal(); }
  if (typeof devicesView === "function") devicesView(name === "devices"); // devices.js loads after this file
}
document.querySelectorAll("nav.side button[data-nav]").forEach((b) => (b.onclick = () => { if (b.dataset.nav === "setup") setSimple(false); showView(b.dataset.nav); }));
let games = [];          // from analyze: [{ id, url, ok, game_title, console, method, game_files, error }]
const picks = new Map(); // id -> { [fileIndex]: path }
const verifications = new Map(); // `${id}:${i}` -> result | { pending: true }
const skipped = new Set();       // game ids the user chose to skip

let presets = {};
let settings = {};

function providerUI() {
  const id = $("provider").value;
  const p = presets[id] || {};
  $("keyRow").hidden = !!p.noKey;
  $("baseUrlRow").hidden = !p.custom;
  if (!p.custom) $("baseUrl").value = p.baseUrl || "";
}

let refreshedOnce = false;
$("startView").onchange = () => window.buddy.setSettings({ startView: $("startView").value });
$("keepVersions").onchange = () => window.buddy.setSettings({ keepVersions: Number($("keepVersions").value) });
async function refresh() {
  settings = await window.buddy.getSettings();
  presets = settings.presets;
  hasKey = settings.hasKey || !!presets[settings.provider]?.noKey;
  $("outDir").value = simpleFlow ? settings.installDir : settings.outDir;
  $("romKeepDir").value = settings.romKeepDir || ""; $("whereRomDir").textContent = settings.romKeepDir || "";
  $("outDirWhy").textContent = settings.targetKind === "device" ? "For a phone or headset - it waits in the Install Folder, then goes over USB." : settings.targetIsHost ? "Runs on this computer - Install Folder." : "For another OS - Transfer Folder.";
  $("installDir").value = settings.installDir; $("transferDir").value = settings.transferDir; $("shortcutDir").value = settings.shortcutDir || ""; $("resetShortcutDir").hidden = !settings.shortcutDir;
  $("moveFiles").checked = settings.moveFiles;
  $("provider").innerHTML = Object.entries(presets).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("");
  $("provider").value = settings.provider;
  $("baseUrl").value = settings.baseUrl;
  $("model").value = settings.model;
  $("modelSelect").hidden = true; $("model").hidden = false;
  $("keyState").textContent = settings.hasKey ? "Key saved." : "No key saved yet - paste one and hit Save.";
  const gr = settings.githubRate;
  $("ghRate").textContent = gr ? `GitHub lookups left this hour: ${gr.left.toLocaleString()} of ${gr.limit.toLocaleString()}${gr.left < gr.limit ? ` - back to full at ${new Date(gr.resetAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}.` : "";
  $("ghToken").placeholder = settings.hasGithubToken ? "Token saved - paste a new one to replace it" : "Optional - paste a token"; $("clearGhToken").hidden = !settings.hasGithubToken;
  $("modelState").textContent = settings.model ? `Using ${settings.model}` : "No model chosen yet.";
  $("appVersion").textContent = settings.version ? `Version ${settings.version}` : "";
  $("theme").value = settings.theme || "system";
  $("updSchedule").value = settings.updateSchedule || "off"; $("updAuto").checked = !!settings.autoUpdateAll; $("updBackground").checked = !!settings.runInBackground; $("updLogin").checked = !!settings.startAtLogin;
  $("updLogin").disabled = !$("updBackground").checked; $("updLogin").title = $("updBackground").checked ? "" : "Turn on Keep Running In The Background first";
  $("uiScale").value = Math.round((settings.uiScale || 1) * 100); $("uiScaleVal").textContent = `${$("uiScale").value}%`;
  $("preferBoxart").checked = !!settings.preferBoxart;
  $("showAdultMods").checked = !!settings.showAdultMods;
  $("startView").value = settings.startView === "library" ? "library" : "browse"; $("keepVersions").value = String(settings.keepVersions ?? 2);
  if (!refreshedOnce && settings.startView === "library") showView("library"); // opened on your own games, not the shop window
  refreshedOnce = true;
  // ROG Ally And Legion Go Mode (src/handheld.js): why it started in Big Picture Mode, and how to stop it.
  $("handheldNote").hidden = !settings.handheld; $("handheldNote").textContent = settings.handheld ? `This computer is a ${settings.handheld}, so Decomp Buddy started in Big Picture Mode with bigger text the first time. Turn off Start In Big Picture Mode to stop that; the text size is Interface Size above.` : "";
  $("startCouch").checked = !!settings.startCouch; $("askAfterPlay").checked = settings.askAfterPlay !== false; $("copyPhotos").checked = settings.copyPhotos !== false;
  $("lang").innerHTML = `<option value="system">Follow The System</option>` + Object.entries(settings.langs || {}).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("lang").value = settings.lang || "system";
  applyLang();
  document.documentElement.dataset.theme = settings.theme && settings.theme !== "system" ? settings.theme : "";
  if (typeof applyLook === "function") { applyLook(); kioskControls(); } // look.js / kiosk.js load after this file
  $("legal").hidden = !!settings.sawLegal;
  // First run: say where games will go, so nobody finds out by filling up C:.
  $("where").hidden = !!settings.sawWhere; $("whereDir").textContent = settings.installDir || "";
  // Asked once, after the where-games-go note: may we count set-ups? (null = not asked yet)
  $("scanAsk").hidden = !settings.sawWhere || settings.countSetups === null || settings.romScanAsked; $("romRescan").checked = settings.romRescan !== false; // Scan My Game Files (romscan.js)
  $("countAsk").hidden = !settings.sawWhere || settings.countSetups !== null; $("countSetups").checked = settings.countSetups === true; $("shareStats").checked = settings.shareStats === true;
  renderVault();
  renderLibFolders();
  renderSources();
  renderFinds();
  renderSharedAdmin();
  discoverSchedule();
  $("discSubs").value = (settings.discoverSubs || []).join(", "); $("discChannels").value = (settings.discoverChannels || []).join(", ");
  $("target").innerHTML = Object.entries(settings.targets).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("");
  $("target").value = settings.target;
  targetPlatformLabel();
  if (typeof fillSetupDevices === "function") fillSetupDevices(); // devices.js loads after this file
  $("clean").hidden = settings.platform === "win32";
  providerUI();
}

$("provider").onchange = async () => {
  await window.buddy.setSettings({ provider: $("provider").value });
  await refresh();
};
$("baseUrl").onchange = () => window.buddy.setSettings({ baseUrl: $("baseUrl").value.trim() });
$("model").onchange = async () => { await window.buddy.setSettings({ model: $("model").value.trim() }); await refresh(); };
$("modelSelect").onchange = async () => { $("model").value = $("modelSelect").value; await window.buddy.setSettings({ model: $("model").value }); await refresh(); };

$("loadModels").onclick = async () => {
  $("loadModels").disabled = true; $("modelState").textContent = "Asking the provider…";
  try {
    const ids = await window.buddy.listModels({ apiKey: $("apiKey").value.trim() || undefined, baseUrl: $("baseUrl").value.trim() || undefined });
    $("modelSelect").innerHTML = ids.map((id) => `<option value="${esc(id)}">${esc(id)}</option>`).join("");
    $("modelSelect").value = ids.includes($("model").value) ? $("model").value : ids[0];
    $("modelSelect").hidden = false; $("model").hidden = true;
    $("modelState").textContent = `Found ${ids.length} model(s) - pick one.`;
    if (!ids.includes($("model").value)) { $("model").value = ids[0]; await window.buddy.setSettings({ model: ids[0] }); }
  } catch (err) {
    $("modelState").textContent = err.message.replace(/^.*Error: /, "");
  } finally { $("loadModels").disabled = false; }
};

const METHOD = { release: "Windows build available", source: "No Windows build - must be built on the PC", web_only: "Browser-only, nothing to install", unsupported: "No Windows path found" };

const overrides = new Map(); // game id -> { asset, folder } edited in Review
const autoFrom = new Map();  // `${id}:${i}` -> "from your vault …" / "from your library …"
const reviewOpen = new Set();
const mb = (n) => (n ? `${(n / 1048576).toFixed(n > 1e8 ? 0 : 1)} MB` : "");
function reviewPanel(g) {
  const r = g.review; if (!r) return "";
  const o = overrides.get(g.id) || {};
  const asset = o.asset || r.asset, folder = o.folder ?? r.folder;
  const sep = r.outDir.includes("\\") ? "\\" : "/";
  const into = setupFolderPick() && r.outDir === settings.installDir ? setupFolderPick() : r.outDir; // Where Should This Go?
  return `<div class="review" id="review-${g.id}">
    <div class="row"><label for="rv-asset-${g.id}" style="min-width:110px;margin:0">Download</label>
      ${r.assets.length > 1 ? `<select id="rv-asset-${g.id}" data-rv="asset" data-id="${g.id}">${r.assets.map((a) => `<option value="${esc(a.name)}" ${a.name === asset ? "selected" : ""}>${esc(a.name)}${a.size ? ` (${mb(a.size)})` : ""}${a.name === r.asset ? " - the plan's pick" : ""}</option>`).join("")}</select>`
        : `<span id="rv-asset-${g.id}">${esc(asset || "nothing - this project has no download for your target")}</span>`}</div>
    <div class="row"><span style="min-width:110px">From release</span><span>${esc(r.tag || "-")}</span></div>
    <div class="row"><label for="rv-folder-${g.id}" style="min-width:110px;margin:0">Folder</label><input id="rv-folder-${g.id}" data-rv="folder" data-id="${g.id}" type="text" value="${esc(folder)}" spellcheck="false"></div>
    <div class="hint">Everything lands in ${esc(into + sep + folder)}${r.executable ? ` · the game runs from ${esc(r.executable)}` : ""}</div>
    ${g.game_files.map((f) => `<div class="hint">${esc(f.label)} → ${esc(f.drop_into || "the game folder")}${f.expected_filename ? ` as ${esc(f.expected_filename)}` : ""}</div>`).join("")}
    <div class="hint">Changes apply to this set-up only.</div>
  </div>`;
}
$("games").addEventListener("change", (e) => { const t = e.target.closest("[data-rv]"); if (!t) return; const o = overrides.get(t.dataset.id) || {}; o[t.dataset.rv] = t.value; overrides.set(t.dataset.id, o); });
$("games").addEventListener("input", (e) => { const t = e.target.closest("[data-rv=folder]"); if (!t) return; const o = overrides.get(t.dataset.id) || {}; o.folder = t.value; overrides.set(t.dataset.id, o); });
// Drag a file or archive onto a game-file row: same as Choose….
$("games").addEventListener("dragover", (e) => { const row = e.target.closest(".file[data-id]"); if (!row) return; e.preventDefault(); row.classList.add("drop"); });
$("games").addEventListener("dragleave", (e) => { e.target.closest(".file")?.classList.remove("drop"); });
$("games").addEventListener("drop", (e) => {
  const row = e.target.closest(".file[data-id]"); if (!row) return; e.preventDefault(); row.classList.remove("drop");
  const file = e.dataTransfer.files?.[0]; if (!file) return;
  const p = window.buddy.pathForFile(file); if (!p) return status("Couldn't read that file's location.", "bad");
  const g = games.find((x) => x.id === row.dataset.id); if (g) usePick(g, Number(row.dataset.i), p);
});
// Companion Files (src/companion.js, src/main/companion.js): sources an add-on offered for a Companion File row, and
// how fetching them is going. "<gameId>:<row>" -> { addon: { id, name }, sources, next, busy, progress, error }.
const companion = new Map();
window.buddy.onCompanionProgress?.((p) => {
  const c = companion.get(p.key); if (!c?.busy) return;
  if (p.stage === "source") c.progress = { index: p.index, count: p.count, type: p.type, received: 0, total: null };
  else c.progress = { ...(c.progress || {}), received: p.received, total: p.total };
  const el = document.querySelector(`.file[data-key="${CSS.escape(p.key)}"] .cfProgress`); if (el) el.textContent = companionLine(c);
});
function companionLine(c) {
  const pr = c.progress || {}, how = pr.type === "torrent" ? "BitTorrent" : "direct download";
  const amount = pr.total ? `${Math.floor((pr.received / pr.total) * 100)}% of ${mb(pr.total)}` : pr.received ? `${mb(pr.received)} so far` : "connecting…";
  return `Getting it from ${c.addon.name}: ${amount} (${how}, source ${(pr.index ?? c.next) + 1} of ${pr.count || c.sources.length})`;
}
// The row's button: this press is the go-ahead for this one row (no separate Save or Use This File question).
async function companionFetch(g, i) {
  const key = `${g.id}:${i}`, c = companion.get(key); if (!c || c.busy) return;
  const f = g.game_files[i];
  c.busy = true; c.error = null; c.progress = null; renderGames();
  try {
    const r = await window.buddy.companionGet({ addonId: c.addon.id, sources: c.sources, gameId: g.id, row: i, start: c.next, file: { expected_filename: f.expected_filename || null, accepted_formats: f.accepted_formats || [] } });
    c.busy = false; c.next = r.index + 1;
    autoFrom.set(key, `from ${c.addon.name}`);
    await usePick(g, i, r.path); // the same checks as Choose…
    const v = verifications.get(key) || {};
    if (v.status === "mismatch" || /^Couldn't use/.test(v.summary || "")) {
      // Not the file this row needs: the row stays empty, the file goes, and the next source is one press away.
      const p = picks.get(g.id) || {}; delete p[i]; picks.set(g.id, p); autoFrom.delete(key); verifications.delete(key);
      window.buddy.companionDiscard({ file: r.path });
      c.error = `That file isn't the right one for this row (${(v.summary || "it failed the checks").replace(/^Mismatch: /, "")}).`;
    }
  } catch (err) {
    c.busy = false; c.error = err.message.replace(/^.*Error: /, "");
    if (/^No source worked/.test(c.error)) c.next = c.sources.length;
  }
  renderGames();
}
async function usePick(g, i, chosen) {
  const p = picks.get(g.id) || {}, key = `${g.id}:${i}`, f = g.game_files[i];
  p[i] = chosen; picks.set(g.id, p);
  verifications.set(key, { pending: true });
  renderGames();
  try {
    const v = await window.buddy.verify({ path: chosen, gameFile: f, outDir: $("outDir").value.trim() });
    verifications.set(key, v);
    if (v.resolvedPath) { p[i] = v.resolvedPath; picks.set(g.id, p); }
  } catch (err) { verifications.set(key, { status: "unverified", summary: `Couldn't use that file: ${err.message.replace(/^.*Error: /, "")}` }); }
  renderGames();
}
// The catalog card a link came from (Download Selected Games): its title and the box art already on this computer.
const pickedGame = (url) => { const id = catalogPicks.get(url)?.catId; return id ? catalog.games.find((x) => x.id === id) : null; };
const pickedTitle = (url) => pickedGame(url)?.title || "";
const pickedArt = (url) => { const id = catalogPicks.get(url)?.catId, a = id && iconCache.get(id); return typeof a === "string" && /^data:/.test(a) ? a : ""; };
function renderGames() {
  $("games").className = "";
  $("games").innerHTML = games.map((g) => {
    if (!g.ok) return `<section class="game"><h2 translate="no">${esc(pickedTitle(g.url) || g.url)}</h2><p class="err">${esc(g.error)}</p></section>`;
    const p = picks.get(g.id) || {};
    const files = g.game_files.map((f, i) => {
      const v = verifications.get(`${g.id}:${i}`);
      const rowKey = `${g.id}:${i}`;
      const need = [f.kind === "bios" && "System file", f.kind === "companion" && "Free extra file", f.expected_region && !["any", "unknown"].includes(f.expected_region) && `${f.expected_region} version`, f.required_version, f.expected_hashes?.length && "hash published"].filter(Boolean).join(" · ");
      const badge = !v ? "" : v.pending ? `<div class="verify muted">Checking…</div>`
        : `<div class="verify ${v.status === "match" ? "ok" : v.status === "mismatch" ? "bad" : "muted"}">${v.status === "match" ? "✓ " : v.status === "mismatch" ? "⚠ " : ""}${esc(v.summary)}</div>`;
      return `
      <div class="file" data-id="${g.id}" data-i="${i}" data-key="${esc(rowKey)}" title="Drop a file here, or Choose…">
        <div class="what"><strong>${esc(f.label)}${need ? ` <span class="hint">(${esc(need)})</span>` : ""}</strong>${esc(f.description)}
          <div class="hint">${esc(f.accepted_formats.join(", ") || "any format")}${f.expected_filename ? ` · will be named ${esc(f.expected_filename)}` : ""}${f.how_provided === "in_app_picker" ? " · the game asks for it again on first run" : ""}</div>
          ${autoFrom.has(`${g.id}:${i}`) && p[i] ? `<div class="verify muted">Filled in ${esc(autoFrom.get(`${g.id}:${i}`))}</div>` : ""}
          ${badge}
          ${(() => { const c = f.kind === "companion" && companion.get(rowKey); if (!c) return "";
            if (c.busy) return `<div class="verify muted cfProgress" role="status" aria-live="polite">${esc(companionLine(c))}</div>`;
            return c.error ? `<div class="verify bad" role="alert">${esc(c.error)}</div>` : ""; })()}
        </div>
        <div class="pick"><span class="chosen" title="${esc(p[i] || "")}">${esc(p[i] ? p[i].split(/[\\/]/).pop() : "")}</span>
          <button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="pick">Choose…</button>
          ${(() => { const c = f.kind === "companion" && companion.get(rowKey); if (!c) return "";
            if (c.busy) return `<button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="cfstop">Stop</button>`;
            if (c.error && c.next < c.sources.length) return `<button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="cfget">Try Another Source</button>`;
            return p[i] || c.next >= c.sources.length ? "" : `<button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="cfget" title="Decomp Buddy downloads it into its own folder and checks it like Choose…">Get It From ${esc(c.addon.name)}</button>`; })()}
          ${drives.length && ["cd-raw", "dvd-iso"].includes(g.rip?.kind) && !["bios", "companion"].includes(f.kind) ? `<button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="rip" title="Rip it from the disc in ${esc(drives[0].drive)} (experimental)">Rip From Disc</button>` : ""}
          ${p[i] && !["bios", "companion"].includes(f.kind) ? `<button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="patch" title="Apply an IPS, BPS, UPS or xdelta patch to this file (your file isn't changed)">Patch…</button>` : ""}
          <button class="small" type="button" data-id="${g.id}" data-i="${i}" data-act="clear" ${p[i] ? "" : "hidden"} aria-label="Clear choice">×</button>
        </div>
      </div>`; }).join("");
    const isSkipped = skipped.has(g.id);
    return `<section class="game${isSkipped ? " skipped" : ""}">
      <div class="head"><div class="who">${pickedArt(g.url) ? `<img class="art" src="${pickedArt(g.url)}" alt="${esc(g.game_title)} box art">` : ""}<h2><span translate="no">${esc(g.game_title)}</span> <span class="console">· ${esc(g.console)}</span></h2></div>
        <div class="actions">${g.game_files.filter((f) => f.kind !== "bios").length > 1 ? `<button class="small" type="button" data-id="${g.id}" data-act="discs" title="Choose the folder with all the discs; each goes to the right row">Pick A Folder</button>` : ""}${g.review ? `<button class="small" type="button" data-id="${g.id}" data-act="review" aria-expanded="${reviewOpen.has(g.id)}" aria-controls="review-${g.id}">Review</button>` : ""}<button class="small" type="button" data-id="${g.id}" data-act="skip">${isSkipped ? "Unskip" : "Skip"}</button></div></div>
      ${g.rip?.kind === "impossible" && drives.length ? `<div class="hint">${esc(g.rip.why)}</div>` : ""}
      <div class="method">${esc(METHOD[g.method] || g.method)}${g.planSource === "published" ? " · plan from Maddie's catalog (no AI used)" : g.planSource === "published-stale" ? " · older published plan - the repo has a newer release" : ""}</div>
      ${reviewOpen.has(g.id) ? reviewPanel(g) : ""}
      ${g.method === "unsupported" || g.method === "web_only" ? "" : files || `<div class="hint">The docs list no game files to supply.</div>`}
    </section>`;
  }).join("");
  $("setup").disabled = !games.some((g) => g.ok && !skipped.has(g.id));
  if (typeof addonsSetup === "function") addonsSetup(); // Game Setup add-on panels (renderer/addons.js)
}

$("games").onclick = async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const g = games.find((x) => x.id === b.dataset.id);
  if (b.dataset.act === "skip") { skipped.has(g.id) ? skipped.delete(g.id) : skipped.add(g.id); return renderGames(); }
  if (b.dataset.act === "review") { reviewOpen.has(g.id) ? reviewOpen.delete(g.id) : reviewOpen.add(g.id); renderGames(); return document.querySelector(`[data-act=review][data-id="${g.id}"]`)?.focus(); }
  if (b.dataset.act === "discs") {
    const r = await window.buddy.sortDiscs(g.id).catch((err) => ({ err: err.message.replace(/^.*Error: /, "") }));
    if (!r) return; if (r.err) return status(r.err, "bad");
    const n = Object.keys(r.assignments).length;
    status(`${r.found} disc image(s) found, ${n} placed${r.unmatched.length ? `; not used: ${r.unmatched.map((p) => p.split(/[\\/]/).pop()).join(", ")}` : ""}.`, n ? "ok" : "bad");
    for (const [i, p] of Object.entries(r.assignments)) await usePick(g, Number(i), p);
    return;
  }
  const i = Number(b.dataset.i);
  const p = picks.get(g.id) || {};
  if (b.dataset.act === "cfget") return companionFetch(g, i);
  if (b.dataset.act === "cfstop") return window.buddy.companionCancel({ gameId: g.id, row: i });
  if (b.dataset.act === "patch") {
    const key = `${g.id}:${i}`;
    try {
      const v = await window.buddy.patchPick({ path: p[i], gameFile: g.game_files[i], outDir: $("outDir").value.trim() }); if (!v) return;
      verifications.set(key, v); p[i] = v.resolvedPath; picks.set(g.id, p);
    } catch (err) { status(err.message.replace(/^.*Error: /, ""), "bad"); }
    return renderGames();
  }
  const key = `${g.id}:${i}`;
  if (b.dataset.act === "clear") {
    if (p[i] && companion.has(key)) { window.buddy.companionDiscard({ file: p[i] }); companion.get(key).next = 0; companion.get(key).error = null; } // its own staged copy goes; the button comes back
    delete p[i]; verifications.delete(key); autoFrom.delete(key);
  }
  else if (b.dataset.act === "rip") {
    status("Ripping the disc - this takes a while. macOS may ask for your password to read the drive.");
    try { const out = await window.buddy.dumpRip(g.id, i); status("Disc ripped - checking it.", "ok"); return usePick(g, i, out); }
    catch (err) { return status(err.message.replace(/^.*Error: /, ""), "bad"); }
  }
  else {
    const f = g.game_files[i];
    const chosen = await window.buddy.pickFile({ label: f.label, formats: f.accepted_formats });
    if (!chosen) return;
    autoFrom.delete(key);
    return usePick(g, i, chosen);
  }
  picks.set(g.id, p);
  renderGames();
};

$("urls").oninput = () => { if (games.length) { $("games").className = "stale"; $("setup").disabled = true; } };

$("chooseInstall").onclick = async () => { const dir = await window.buddy.chooseFolder(); if (dir) { await window.buddy.setSettings({ installDir: dir }); await refresh(); } };
$("chooseShortcutDir").onclick = async () => { const dir = await window.buddy.chooseFolder(); if (dir) { await window.buddy.setSettings({ shortcutDir: dir }); await refresh(); } };
$("resetShortcutDir").onclick = async () => { await window.buddy.setSettings({ shortcutDir: null }); await refresh(); };
$("chooseTransfer").onclick = async () => { const dir = await window.buddy.chooseFolder(); if (dir) { await window.buddy.setSettings({ transferDir: dir }); await refresh(); } };

$("saveKey").onclick = async () => {
  const apiKey = $("apiKey").value.trim();
  if (!apiKey) return status("Paste a key first.", "bad");
  await window.buddy.setSettings({ apiKey });
  $("apiKey").value = "";
  await refresh();
  status("Key saved.", "ok");
};

$("saveGhToken").onclick = async () => {
  const githubToken = $("ghToken").value.trim(); if (!githubToken) return status("Paste a token first.", "bad");
  const r = await window.buddy.setSettings({ githubToken }).catch((e) => ({ err: e.message.replace(/^.*Error: /, "") }));
  $("ghToken").value = ""; await refresh(); status(r?.err || "GitHub token saved.", r?.err ? "bad" : "ok");
};
$("clearGhToken").onclick = async () => { await window.buddy.setSettings({ githubToken: "" }); await refresh(); status("GitHub token removed.", "ok"); };
$("moveFiles").onchange = () => window.buddy.setSettings({ moveFiles: $("moveFiles").checked });
$("copyPhotos").onchange = () => { settings.copyPhotos = $("copyPhotos").checked; window.buddy.setSettings({ copyPhotos: $("copyPhotos").checked }); };
// Language: the setting, or the OS language when we have that translation, else English.
let appliedLang = "en";
function wantedLang() {
  const langs = settings.langs || {}; let pick = settings.lang && settings.lang !== "system" ? settings.lang : settings.osLang || "en";
  if (/^zh(-|_|$)/i.test(pick)) pick = "zh-CN"; // any Chinese the system reports (zh, zh-Hans, zh-TW...) gets Simplified Chinese, the one we have
  return langs[pick] ? pick : Object.keys(langs).find((k) => k.split("-")[0] === pick.split("-")[0]) || "en";
}
async function applyLang() { const w = wantedLang(); if (w !== appliedLang) appliedLang = await window.I18N.use(w); }
$("lang").onchange = async () => { await window.buddy.setSettings({ lang: $("lang").value }); await refresh(); };
for (const [id, key] of [["updSchedule", "updateSchedule"], ["updAuto", "autoUpdateAll"], ["updBackground", "runInBackground"], ["updLogin", "startAtLogin"]]) {
  $(id).onchange = async () => {
    const v = $(id).type === "checkbox" ? $(id).checked : $(id).value;
    await window.buddy.setSettings({ [key]: v, ...(key === "runInBackground" && !v ? { startAtLogin: false } : {}) });
    await window.buddy.autoUpdateApply(); await refresh();
  };
}
const updSummary = (r) => !r ? "" : `Last checked ${new Date(r.at).toLocaleString()}: ${r.found ? `${r.found} update(s) found` : "everything is up to date"}${r.installed.length ? `, installed ${r.installed.join(", ")}` : ""}${r.failed.length ? `. Couldn't update: ${r.failed.join("; ")}` : ""}.`;
$("updNow").onclick = async () => { $("updNow").disabled = true; $("updState").textContent = "Checking…"; try { $("updState").textContent = updSummary(await window.buddy.autoUpdateCheck()); } catch (err) { $("updState").textContent = err.message.replace(/^.*Error: /, ""); } $("updNow").disabled = false; renderLibrary(); };
window.buddy.onAutoUpdateDone((r) => { $("updState").textContent = updSummary(r); if (r.installed.length) renderLibrary(); });
window.buddy.autoUpdateLast().then((r) => { $("updState").textContent = updSummary(r); }).catch(() => {});
$("uiScale").oninput = () => { $("uiScaleVal").textContent = `${$("uiScale").value}%`; };
$("uiScale").onchange = () => window.buddy.setSettings({ uiScale: Number($("uiScale").value) / 100 });
$("uiScaleReset").onclick = async () => { $("uiScale").value = 100; $("uiScaleVal").textContent = "100%"; await window.buddy.setSettings({ uiScale: 1 }); };
$("theme").onchange = async () => { await window.buddy.setSettings({ theme: $("theme").value }); await refresh(); };
// Cards, the detail page, Library and folder icons all ask again for the picture they should show.
$("showAdultMods").onchange = () => window.buddy.setSettings({ showAdultMods: $("showAdultMods").checked });
$("preferBoxart").onchange = async () => { await window.buddy.setSettings({ preferBoxart: $("preferBoxart").checked }); iconCache.clear(); iconPaths.clear(); await refresh(); if (catalog.games.length) renderCatalog(); };
$("legalOk").onclick = async () => { await window.buddy.setSettings({ sawLegal: true }); $("legal").hidden = true; };
$("whereOk").onclick = async () => { await window.buddy.setSettings({ sawWhere: true }); await refresh(); };
const answerCount = async (yes) => { await window.buddy.setSettings({ countSetups: yes }); await refresh(); };
$("countYes").onclick = () => answerCount(true); $("countNo").onclick = () => answerCount(false);
$("countSetups").onchange = () => answerCount($("countSetups").checked);
$("shareStats").onchange = async () => { await window.buddy.setSettings({ shareStats: $("shareStats").checked }); await refresh(); };
$("statsShow").onclick = async (e) => { e.preventDefault(); $("statsPreview").hidden = !$("statsPreview").hidden; if (!$("statsPreview").hidden) $("statsPreview").textContent = JSON.stringify(await window.buddy.statsPreview(), null, 2); };
$("chooseRomKeep").onclick = async () => { const dir = await window.buddy.chooseFolder(); if (dir) { await window.buddy.setSettings({ romKeepDir: dir }); await refresh(); } };
$("whereRomChange").onclick = $("chooseRomKeep").onclick;
$("whereChange").onclick = async () => { const dir = await window.buddy.chooseFolder(); if (!dir) return; await window.buddy.setSettings({ installDir: dir, sawWhere: true }); await refresh(); };

// ---------- Library ----------
let library = [];
// Install When Online: games set up without internet wait here, and go as soon as the connection is back.
async function renderInstallQueue() {
  const q = await window.buddy.queueList().catch(() => []);
  $("installQueue").hidden = !q.length; if (!q.length) return;
  $("installQueue").innerHTML = `<strong>Waiting For The Internet (${q.length})</strong><p class="sub">These install by themselves as soon as you're back online. Your game files stay where they are until then.</p>`
    + q.map((x) => `<div class="row"><span translate="no">${esc(x.title)} · ${esc(x.console)}</span><span class="grow"></span><button type="button" class="small" data-unqueue="${esc(x.key)}" aria-label="Don't install ${esc(x.title)}">Don't Install</button></div>`).join("");
  $("installQueue").querySelectorAll("[data-unqueue]").forEach((b) => { b.onclick = async () => { await window.buddy.queueRemove(b.dataset.unqueue); renderInstallQueue(); }; });
}
async function runInstallQueue() {
  const r = await window.buddy.queueRun().catch(() => null);
  if (r?.busy) return setTimeout(runInstallQueue, 30000);
  const failed = (r?.results || []).filter((x) => !x.ok && !/No internet/.test(x.error || ""));
  if (r?.done || failed.length) { await renderLibrary(); toast([r.done && `${r.done} waiting game(s) set up now that you're back online.`, ...failed.map((x) => `${x.title} couldn't be set up: ${x.error}`)].filter(Boolean).join(" ")); }
  if (r?.waiting && navigator.onLine) setTimeout(runInstallQueue, 120000); // the connection dropped again mid-way
  renderInstallQueue();
}
async function renderLibrary() {
  renderInstallQueue();
  library = await window.buddy.libraryList();
  const wished = catalog.games.filter(isWished);
  const shelfOf = (items, title, tile) => items.length ? `<div class="shelf"><div class="shelf-title">${esc(title)}</div><div class="books">${items.map(tile).join("")}</div></div>` : "";
  const book = (g) => {
    const upd = g.repo && libUpdate(g);
    const chips = [g.tag || (g.adopted ? "version unknown" : ""), TARGET_LABEL[g.target] || g.target, g.device?.model || "", g.filesNeeded ? `${g.filesNeeded} file(s) needed` : "", upd ? "update available" : "", g.hidden ? "hidden" : "", ...g.tags].filter(Boolean).join(" · ");
    return `<div class="book" data-key="${esc(g.key)}">
      <div class="cover">${g.art ? `<img src="${g.art}" alt="${esc(g.title)} artwork">` : `<div class="nocover" translate="no">${esc(g.title)}</div>`}
        <div class="acts" role="group" aria-label="More for ${esc(g.title)}">
          <button type="button" data-lib="extras">Close</button>
          <button type="button" data-lib="more">Manage…</button>
          ${g.sdCard ? `<button type="button" data-lib="sdcard">Copy To SD Card</button>` : ""}
          <button type="button" data-lib="steam" ${g.runsHere && g.exe && settings.steamAvailable ? "" : "disabled"} title="${!settings.steamAvailable ? "Steam isn't on this computer" : !g.runsHere ? "Do this from the PC copy after transferring" : ""}">${g.steamAppId ? "In Steam ✓" : "Install To Steam"}</button>
          ${upd ? `<button type="button" data-lib="update">Update</button>` : ""}
          ${g.canBuild ? `<button class="primary" type="button" data-lib="build">Build Here</button>` : ""}
          <button type="button" data-lib="mods">${g.modsSupported ? "Mods" : "Mods (none listed)"}</button>
          <button type="button" data-lib="saves">Saves</button>
          ${g.goBackTo ? `<button type="button" data-lib="goback" title="Put ${esc(g.goBackTo)} back. Your saves are backed up first and stay.">Go Back To ${esc(g.goBackTo)}</button>` : ""}
          <button type="button" data-lib="versions">Versions</button>
          <button type="button" data-lib="config">Settings</button>
          ${g.repo ? `<button type="button" data-lib="detail">Details</button>` : ""}
          ${g.repoUrl ? `<button type="button" data-lib="repo">Project Page</button><button type="button" data-lib="changes">What's New</button>` : ""}
          ${g.device ? "" : `<button type="button" data-lib="shortcut">Desktop Shortcut</button>`}
        </div>
      </div>
      ${g.onDevice ? "" : `<button type="button" class="fav${isFav(g) ? " on" : ""}" data-lib="fav" aria-pressed="${isFav(g)}" aria-label="Favorite: ${esc(g.title)}" title="Favorites">${isFav(g) ? "♥" : "♡"}</button>`}
      <div class="title" translate="no">${esc(g.title)}</div><div class="chips">${esc(chips)}${padNotes(g) ? ` · <a href="#" data-lib="detail" title="${esc(padNotes(g))}">Controller Notes</a>` : ""}</div>
      ${playedLine(g).length || (libSort === "size" && libSizes[g.folder]) ? `<div class="chips played">${[...(libSort === "size" && libSizes[g.folder] ? [fmtSize(libSizes[g.folder])] : []), ...playedLine(g)].map((x) => `<span>${esc(x)}</span>`).join(" · ")}</div>` : ""}
      <div class="main3">${playButton(g, `data-lib="play"`)}<button type="button" data-lib="open">Go To Folder</button><button type="button" data-lib="uninstall">Uninstall Game</button><button type="button" data-lib="extras" aria-expanded="false">More…</button></div>
    </div>`;
  };
  const wishTile = (g) => `<div class="book" data-wish="${esc(g.id)}"><div class="cover" data-icon="${esc(g.id)}">${iconCache.get(g.id) && iconCache.get(g.id) !== "pending" ? `<img src="${iconCache.get(g.id)}" alt="">` : `<div class="nocover">${esc(g.title)}</div>`}</div><div class="title">★ ${esc(g.title)}</div><div class="chips">${esc([g.console, g.version].filter(Boolean).join(" · "))}</div><div class="main3"><button class="primary" type="button" data-lib="addwish">Download</button><button type="button" data-lib="detailwish">Details</button></div></div>`;
  // Your tags and hidden games: the tag bar filters every shelf; hidden games stay out unless Show Hidden is on.
  const tags = [...new Set(library.flatMap((g) => g.tags))].sort((a, b) => a.localeCompare(b));
  if (libTag && !tags.includes(libTag)) libTag = "";
  const hiddenN = library.filter((g) => g.hidden).length;
  $("libTags").innerHTML = (tags.length ? [["", "All"], ...tags.map((t) => [t, t])].map(([t, label]) => `<button type="button" class="small" data-tag="${esc(t)}" aria-pressed="${libTag === t}">${esc(label)}</button>`).join("") : "")
    + (hiddenN ? `<label class="small"><input type="checkbox" id="libShowHidden" ${libShowHidden ? "checked" : ""}> Show Hidden (${hiddenN})</label>` : "");
  const shown = library.filter((g) => (libShowHidden || !g.hidden) && (!libTag || g.tags.includes(libTag)));
  // Sort, and Show As Shelf for the tag that's picked (Settings keeps the list: shelfTags).
  const shelfTags = (settings.shelfTags || []).filter((t) => tags.some((x) => x.toLowerCase() === t.toLowerCase()));
  $("libTags").innerHTML += `<label class="small">Sort <select id="libSort" aria-label="Sort Installed Games">${LIB_SORTS.map(([v, l]) => `<option value="${v}" ${libSort === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`
    + (libTag ? `<label class="small"><input type="checkbox" id="libShelfTag" ${(settings.shelfTags || []).some((t) => t.toLowerCase() === libTag.toLowerCase()) ? "checked" : ""}> Show As Shelf</label>` : "");
  $("libTags").hidden = !library.length;
  $("libSteamAll").hidden = !settings.steamAvailable || !library.some((g) => g.runsHere && g.exe && !g.onDevice);
  renderContinue([...shown].sort(byLastPlayed).find((g) => g.lastPlayed));
  renderThanks(shown);
  renderImport();
  renderSyncBanner();
  renderDigest();
  renderPackUpdates();
  if (libSort === "size" && shown.some((g) => libSizes[g.folder] === undefined)) { $("libStatus").textContent = "Measuring your games…"; Object.assign(libSizes, await window.buddy.librarySizes(shown.map((g) => g.folder)).catch(() => ({}))); $("libStatus").textContent = ""; }
  $("shelves").innerHTML = [...libraryShelves(shown, { tag: libTag, shelfTags, sort: libSort, sizes: libSizes }).map((x) => shelfOf(x.items, x.title, book)), shelfOf(wished, "Wishlist", wishTile)].join("") || `<p class="sub">Nothing set up yet. Browse Games → pick some → Set Up Games, and they'll appear here.</p>`;
  const upds = library.filter((g) => g.repo && libUpdate(g)).length;
  $("libUpdateAll").hidden = !upds; $("libUpdateAll").textContent = `Update All (${upds})`;
  $("libMeta").textContent = `${library.length} game(s) set up${upds ? ` · ${upds} with updates` : ""}.`;
}
// An installed game's update: the catalog's version differs from yours, and you didn't skip that version.
// The catalog card an installed game came from (collections match by title).
const catalogOf = (g) => g?.repo && catalog.games.find((x) => x.owner && `${x.owner}/${x.repo}`.toLowerCase() === g.repo.toLowerCase() && (!x.gameTitle || x.gameTitle === g.originalTitle));
function libUpdate(g) { const c = catalogOf(g); return !!c && versionFor(c, g.target || "windows") !== g.skipTag && updateAvailable(c, [{ tag: g.tag, target: g.target }]); }
// A project's releases page (the changelog), at one version when given. GitLab keeps it under /-/releases.
const releasesUrl = (repoUrl, tag) => {
  if (!repoUrl) return null;
  const lab = /gitlab\.com\//.test(repoUrl), parts = lab ? [repoUrl, "-", "releases"] : [repoUrl, "releases"];
  if (tag) parts.push(...(lab ? [] : ["tag"]), encodeURIComponent(tag));
  return parts.join("/");
};
// Where each host id lives: same as src/forges.js (test/forges.test.js checks). Full addresses, so they're not UI text.
const HOST_SITE = { github: "https://github.com", gitlab: "https://gitlab.com", codeberg: "https://codeberg.org", notrexed: "https://git.notrexed.dev", magicbean: "https://git.magicbean.dev" };
// A Forgejo/Gitea site that isn't in the list is known by its own address ("git.example.org"), like src/forges.js.
const siteFor = (host) => HOST_SITE[host] || (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host || "") ? `https://${host}` : HOST_SITE.github);
const hostOfUrl = (url) => Object.keys(HOST_SITE).find((h) => String(url || "").startsWith(`${HOST_SITE[h]}/`)) || (() => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.hostname.replace(/^www\./, "") : "github"; } catch { return "github"; } })();
const TARGET_LABEL = { windows: "Windows PC", "windows-arm64": "Windows PC (ARM)", "macos-arm64": "Mac (Apple Silicon)", "macos-x64": "Mac (Intel)", linux: "Linux", "linux-arm64": "Linux (ARM)", android: "Android Phone Or Handheld", quest: "Meta Quest", pico: "Pico Headset", xbox360: "Xbox 360", xbox: "Original Xbox", xboxseries: "Xbox Series X|S", switch: "Nintendo Switch", wiiu: "Wii U", wii: "Wii", gamecube: "GameCube", "3ds": "Nintendo 3DS", nds: "Nintendo DS", vita: "PS Vita", psp: "PSP", ps2: "PlayStation 2", ps3: "PlayStation 3", psvr: "PlayStation VR", ps4: "PlayStation 4", dreamcast: "Dreamcast", ps5: "PlayStation 5", ps1: "PlayStation", n64: "Nintendo 64", gba: "Game Boy Advance", portmaster: "Retro Handheld (PortMaster)", "3do": "3DO", atarist: "Atari ST", uefi: "UEFI (Boots From USB)", x16: "Commander X16", numworks: "NumWorks Calculator", visionpro: "Apple Vision Pro", ios: "iPhone Or iPad" };
$("libRefresh").onclick = renderLibrary;
// ---- Uninstall Game: are you sure → (when it has your game files) Delete Rom or Move Rom Out Safely → Trash.
let uninstallGame = null, uninstallReturn = null;
function openUninstall(g) {
  uninstallGame = g; uninstallReturn = document.activeElement;
  $("uninstallName").textContent = g.title; $("uninstallDevice").hidden = !g.onDevice;
  $("uninstallAsk").hidden = false; $("uninstallRom").hidden = true; $("uninstallState").textContent = "";
  $("uninstallDlg").querySelectorAll("button").forEach((b) => (b.disabled = false));
  $("uninstallDlg").hidden = false; $("uninstallNo").focus();
}
const closeUninstall = () => { $("uninstallDlg").hidden = true; uninstallGame = null; if (uninstallReturn?.isConnected) uninstallReturn.focus(); };
async function doUninstall(rom) {
  const g = uninstallGame; if (!g) return;
  $("uninstallDlg").querySelectorAll("button").forEach((b) => (b.disabled = true));
  $("uninstallState").textContent = rom === "move" ? "Moving your game files out, then uninstalling…" : "Uninstalling…"; $("uninstallState").className = "status";
  try {
    const r = await window.buddy.gameRemove(g.folder, rom);
    closeUninstall(); $("gamePanel").hidden = true;
    await renderLibrary();
    $("libStatus").textContent = `${g.title} is uninstalled${r.undo ? "" : " - its folder is in the Trash"}.${r.kept ? ` Your game files are in ${r.keptDir}.` : ""}${r.steam ? " Its Steam shortcut is still in Steam - remove it there." : ""}`;
    // Undo for a minute (the folder waits beside the others, then goes to the Trash).
    if (r.undo) {
      const b = document.createElement("button"); b.type = "button"; b.className = "small"; b.textContent = "Undo";
      b.onclick = async () => { b.disabled = true; try { await window.buddy.gameUndoRemove(r.undo); await renderLibrary(); $("libStatus").textContent = `${g.title} is back.`; } catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); } };
      $("libStatus").append(" ", b); setTimeout(() => b.isConnected && b.remove(), 60000);
    }
  } catch (err) {
    $("uninstallState").textContent = err.message.replace(/^.*Error: /, ""); $("uninstallState").className = "status bad";
    $("uninstallDlg").querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}
$("uninstallNo").onclick = closeUninstall; $("uninstallBack").onclick = closeUninstall;
$("uninstallYes").onclick = () => {
  const g = uninstallGame; if (!g) return;
  if (!g.roms?.length) return doUninstall("delete"); // nothing of yours inside: no second question
  $("uninstallFiles").textContent = g.roms.join(", "); $("uninstallKeepDir").textContent = settings.romKeepDir || "";
  $("uninstallAsk").hidden = true; $("uninstallRom").hidden = false; $("uninstallMove").focus();
};
$("uninstallMove").onclick = () => doUninstall("move");
$("uninstallDelete").onclick = () => doUninstall("delete");
$("uninstallDlg").addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("uninstallYes").disabled) closeUninstall(); });
let libTag = "", libShowHidden = false, libSort = "recent";
const libSizes = {}; // folder -> bytes (Sort By Size)
// The heart on a Library card: the tag "Favorites", which is a shelf of its own unless you turn that off.
const FAV = "Favorites";
const isFav = (g) => (g.tags || []).some((t) => t.toLowerCase() === FAV.toLowerCase());
// A game that closes within seconds of Play: say so, with the end of what it printed.
window.buddy.onGameFailed((f) => {
  const el = $("launchFail"); el.hidden = false; el.dataset.log = f.logPath;
  // Crash Helper: the third time in a row, say so, and offer the build that worked before.
  const third = f.streak >= 3;
  el.innerHTML = `<strong translate="no">${esc(f.title)}</strong> <strong>closed right away</strong> <span class="sub">(${esc(f.signal || `exit code ${f.code}`)})</span>`
    + (third ? `<p style="margin:6px 0"><strong>That's ${f.streak} times in a row.</strong> ${f.goBackTo ? `If it worked before the last update, <b>Go Back To ${esc(f.goBackTo)}</b> puts that version back. ` : ""}The Install Doctor checks its files${navigator.userAgent.includes("Linux") ? " and the Linux parts it needs" : ""}, and a bug report sends the developer exactly what it printed.</p>` : "")
    + (f.tail ? `<pre class="logTail">${esc(f.tail)}</pre>` : `<p class="sub">It didn't print anything. Check the README for what it needs - often a missing game file or a graphics driver.</p>`)
    + `<div class="row">${third && f.goBackTo ? `<button type="button" class="primary" data-lf="goback">Go Back To ${esc(f.goBackTo)}</button>` : ""}<button type="button" class="${third && f.goBackTo ? "" : "primary"}" data-lf="doctor">Install Doctor</button><button type="button" data-lf="report">Report It To The Developer</button><button type="button" data-lf="open">Open The Full Log</button><button type="button" data-lf="close">Dismiss</button></div>`;
  el.dataset.folder = f.folder; el.dataset.exit = f.signal || `exit code ${f.code}`; el.dataset.goback = f.goBackTo || "";
});
$("launchFail").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lf]"); if (!b) return;
  if (b.dataset.lf === "goback") { const el = $("launchFail"), tag = el.dataset.goback, folder = el.dataset.folder; el.hidden = true; $("libStatus").textContent = `Going back to ${tag}…`; window.buddy.versionsRollback(folder, tag).then((r) => renderLibrary().then(() => { $("libStatus").textContent = `On ${r.tag} again. Try Play.`; }), (err) => { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); }); return; }
  if (b.dataset.lf === "open") window.buddy.open($("launchFail").dataset.log);
  else if (b.dataset.lf === "report") reportBug($("launchFail").dataset.folder, $("launchFail").dataset.exit).catch((err) => status(err.message.replace(/^.*Error: /, ""), "bad"));
  else if (b.dataset.lf === "doctor") { const g = library.find((x) => x.folder === $("launchFail").dataset.folder); if (g) { $("launchFail").hidden = true; openMore(g).then(() => { $("moreDoctor").scrollIntoView({ block: "start" }); runCheck(g); }); } }
  else $("launchFail").hidden = true;
});
try { libTag = localStorage.getItem("libTag") || ""; libSort = localStorage.getItem("libSort") || "recent"; } catch {}
// Add Every Game To Steam: one at a time (each rewrites Steam's shortcuts file), stopping at the first real problem
// (Steam still open, no Steam user) with the same words the single button uses.
$("libSteamAll").onclick = async () => {
  const todo = library.filter((g) => g.runsHere && g.exe && !g.onDevice); let added = 0, updated = 0;
  $("libSteamAll").disabled = true;
  try {
    for (const [i, g] of todo.entries()) { $("libStatus").textContent = `Adding to Steam: ${g.title} (${i + 1} of ${todo.length})…`; const r = await window.buddy.gameSteam(g.folder); r.updated ? updated++ : added++; }
    $("libStatus").textContent = `${added} game(s) added to Steam${updated ? `, ${updated} already there and updated` : ""}. Restart Steam to see them.`;
  } catch (err) { $("libStatus").textContent = `${added + updated ? `${added + updated} done, then: ` : ""}${err.message.replace(/^.*Error: /, "")}`; }
  finally { $("libSteamAll").disabled = false; }
};
$("libTags").addEventListener("click", (e) => { const b = e.target.closest("[data-tag]"); if (!b) return; libTag = b.dataset.tag; try { localStorage.setItem("libTag", libTag); } catch {} renderLibrary(); });
$("libTags").addEventListener("change", async (e) => {
  if (e.target.id === "libShowHidden") { libShowHidden = e.target.checked; renderLibrary(); }
  if (e.target.id === "libSort") { libSort = e.target.value; try { localStorage.setItem("libSort", libSort); } catch {} renderLibrary(); }
  if (e.target.id === "libShelfTag") {
    const rest = (settings.shelfTags || []).filter((t) => t.toLowerCase() !== libTag.toLowerCase());
    settings.shelfTags = e.target.checked ? [...rest, libTag] : rest;
    await window.buddy.setSettings({ shelfTags: settings.shelfTags });
  }
});
// ---- Build from source
async function startBuild(g) {
  $("buildPanel").hidden = false; $("buildTitle").textContent = `Build From Source - ${g.title}`; $("buildLog").textContent = ""; $("buildState").textContent = "";
  $("buildSteps").innerHTML = (g.buildSteps || []).map((x) => `<li>${esc(x)}</li>`).join("") || "<li>None given.</li>";
  const tools = await window.buddy.buildTools();
  $("buildTools").innerHTML = tools.map((t) => `<span class="${t.ok ? "ok" : t.optional || t.auto ? "muted" : "bad"}">${t.ok ? "✓" : t.auto ? "↓" : "✗"} ${esc(t.name)}${t.ok ? "" : t.auto ? ` (Decomp Buddy gets this for you)` : ` <code>${esc(t.install)}</code>`}</span>`).join(" · ");
  if (tools.some((t) => !t.ok && !t.optional && !t.auto)) { $("buildState").textContent = "Install the missing tools first (commands above), then Build Here again."; $("buildState").className = "status bad"; return; }
  const onLog = (l) => { $("buildLog").textContent += l + "\n"; $("buildLog").scrollTop = $("buildLog").scrollHeight; };
  window.buddy.onLog(onLog);
  $("buildState").textContent = "Building… this can take a while."; $("buildState").className = "status";
  try { const r = await window.buddy.buildRun(g.folder); $("buildState").textContent = `Built: ${r.executable}. Play is ready.`; $("buildState").className = "status ok"; renderLibrary(); }
  catch (err) { $("buildState").textContent = err.message.replace(/^.*Error: /, ""); $("buildState").className = "status bad"; }
}
$("buildCancel").onclick = () => window.buddy.buildCancel();
// ---- Mods panel
let modsGame = null;
const METHOD_TEXT = { folder: (m) => `This port reads mods from its <code>${esc(m.folder || "mods")}</code> folder. Enable/disable below copies files in and out of it.`, in_app: () => "This port installs mods from inside the game (an Install Mods button or mod menu). Files you add here sit in <code>Decomp Buddy Mods</code> - point the game's installer at them.", drag_onto_window: () => "This port takes mods by dragging the files onto the game window. Files you add here sit in <code>Decomp Buddy Mods</code> - drag them from there.", unknown: () => "The project's docs don't say how mods are installed; files you add are kept in <code>Decomp Buddy Mods</code> for you to place by hand." };
// ---- Versions (roll back) + CI builds, and per-game settings: one shared panel
let panelGame = null;
const panelState = (m, cls = "") => { $("gamePanelState").textContent = m; $("gamePanelState").className = `status ${cls}`; };
$("gamePanelClose").onclick = () => { $("gamePanel").hidden = true; };
async function openVersions(g) {
  panelGame = g; $("gamePanel").hidden = false; $("gamePanelTitle").textContent = `Versions - ${g.title}`; panelState("");
  const v = await window.buddy.versionsList(g.folder);
  $("gamePanelBody").innerHTML = `<p class="sub">You have ${esc(v.current || "an untracked version")}${v.channel === "nightly" ? " (a CI build)" : ""}. The builds you replaced are kept here (two at most) - your game files, saves and mods are never part of the swap, and saves are backed up first.</p>
    <div class="srcList">${v.versions.length ? v.versions.map((x) => `<div class="srcRow"><span></span><div><div class="lab">${esc(x.tag)}</div><div class="u">kept ${esc(fmtDate(x.keptAt))}</div></div><button class="small" type="button" data-rollback="${esc(x.tag)}">Roll Back</button></div>`).join("") : `<p class="sub">Nothing kept yet - the next update keeps this version.</p>`}</div>
    <h4 style="margin:14px 0 6px">Latest CI Build</h4><div id="ciList"><p class="sub">Looking for CI builds…</p></div>`;
  $("gamePanelTitle").focus?.();
  try {
    const r = await window.buddy.nightlyList(g.folder);
    $("ciList").innerHTML = r.artifacts.length ? `${r.hasToken ? "" : `<p class="sub">Installing a CI build needs a GitHub token (Settings → GitHub Token) - GitHub doesn't hand them out anonymously.</p>`}<p class="sub">Built by the project's own CI from the latest code - newer than any release, and less tested.</p>` + r.artifacts.map((a) => `<div class="srcRow"><span></span><div><div class="lab">${esc(a.name)}</div><div class="u">${esc([a.branch && `branch ${a.branch}`, fmtDate(a.createdAt), mb(a.size), a.debug && "debug build", a.flatpak && "Flatpak - install with flatpak, not here"].filter(Boolean).join(" · "))}</div></div><button class="small" type="button" data-ci="${a.id}" data-ciname="${esc(a.name)}" data-cirun="${a.runId || ""}" ${r.hasToken && !a.flatpak ? "" : "disabled"} title="${r.hasToken ? (a.flatpak ? "Flatpaks install through flatpak" : "") : "Needs a GitHub token (Settings)"}">Install</button></div>`).join("")
      : `<p class="sub">This project publishes no CI builds for this platform.</p>`;
  } catch (err) { $("ciList").innerHTML = `<p class="sub">${esc(err.message.replace(/^.*Error: /, ""))}</p>`; }
}
$("gamePanelBody").addEventListener("click", async (e) => {
  const rb = e.target.closest("[data-rollback]"), ci = e.target.closest("[data-ci]"), save = e.target.closest("#cfgSave"), pre = e.target.closest("[data-preset]");
  try {
    if (pre) {
      const r = await window.buddy.configPreset(panelGame.folder, pre.dataset.preset);
      for (const [k, v] of Object.entries(r.values)) { const el = $("gamePanelBody").querySelector(`[data-cfg="${k}"]`); if (!el) continue; if (el.type === "checkbox") el.checked = /^(true|1|yes|on)$/i.test(String(v)); else el.value = Array.isArray(v) ? v.join(",") : v; }
      panelState(`${pre.textContent} filled in${r.skipped.length ? ` (left alone: ${r.skipped.map((k) => CFG_LABEL[k] || k).join(", ")})` : ""} - check it, then Save Settings.`, "ok");
      return;
    }
    if (rb) { if (!confirm(`Roll back ${panelGame.title} to ${rb.dataset.rollback}?`)) return; panelState("Rolling back…"); const r = await window.buddy.versionsRollback(panelGame.folder, rb.dataset.rollback); panelState(`Now on ${r.tag}.`, "ok"); await openVersions(panelGame); }
    if (ci) { ci.disabled = true; panelState(`Downloading ${ci.dataset.ciname}…`); const r = await window.buddy.nightlyInstall({ folder: panelGame.folder, id: Number(ci.dataset.ci), name: ci.dataset.ciname, runId: ci.dataset.cirun }); await openVersions(panelGame); panelState(`Installed ${r.tag}. Roll Back is here if it misbehaves.`, "ok"); }
    if (save) {
      const values = {}; for (const el of $("gamePanelBody").querySelectorAll("[data-cfg]")) values[el.dataset.cfg] = el.type === "checkbox" ? el.checked : el.value;
      await window.buddy.configSet(panelGame.folder, values); panelState("Saved. The previous file is kept beside it (.before-decomp-buddy).", "ok");
    }
  } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
});
const CFG_LABEL = { fullscreen: "Fullscreen", resolution: "Resolution", ultrawide: "Widescreen / Aspect", vsync: "V-Sync" };
const isBool = (v) => typeof v === "boolean" || /^(true|false|yes|no|on|off|0|1)$/i.test(String(v));
async function openConfig(g) {
  panelGame = g; $("gamePanel").hidden = false; $("gamePanelTitle").textContent = `Settings - ${g.title}`; panelState("");
  const c = await window.buddy.configGet(g.folder);
  $("gamePanelBody").innerHTML = !c.known ? `<p class="sub">This project's README doesn't name its settings file, so Decomp Buddy can't edit it. Use the game's own options menu.</p>`
    : !c.exists ? `<p class="sub">The README says settings live in ${esc(c.name)}, but it isn't there yet - most ports write it the first time they run. Play once, then come back.</p>`
    : !c.editable ? `<p class="sub">Settings are in ${esc(c.file)}${c.format === "unknown" ? " (a format Decomp Buddy doesn't edit)" : ""}. </p><button id="cfgOpen" type="button">Open Settings File</button>`
    : `<p class="sub">Written into ${esc(c.file)} in its own format; everything else in the file is left alone.</p>${(c.presets || []).length ? `<div class="row" role="group" aria-label="Presets"><span class="sub">Presets:</span>${c.presets.map((p) => `<button class="small" type="button" data-preset="${p.id}">${esc(p.label)}</button>`).join("")}</div>` : ""}${Object.keys(c.keys).map((k) => { const v = c.values[k]; const id = `cfg-${k}`;
        return `<div class="cfgrow"><label for="${id}">${CFG_LABEL[k] || k}</label>${v === undefined ? `<span class="sub">${esc(c.keys[k])} isn't in the file yet</span>` : isBool(v) && k !== "resolution" ? `<input id="${id}" type="checkbox" data-cfg="${k}" ${/^(true|yes|on|1)$/i.test(String(v)) ? "checked" : ""}>` : `<input id="${id}" type="text" data-cfg="${k}" value="${esc(v)}">`}</div>`; }).join("")}<button id="cfgSave" class="primary" type="button">Save Settings</button>`;
  $("cfgOpen")?.addEventListener("click", () => window.buddy.open(c.file));
}

// ---- "Install With Decomp Buddy" from the website or a project's README. A catalog game goes straight to picking
// your game file: its published, scanned plan is read (no AI key, nothing downloaded until you press Set Up).
// Anything else only fills in the links box - reading it could spend your own AI key.
window.buddy.onDeepLink(async (link) => {
  if (link.addon) { document.querySelector('nav.side button[data-nav="addons"]')?.click(); await showOfficialAddon(link.addon); return; }
  if (!catalog.games.length) await loadCatalog({ refresh: false }).catch(() => {});
  const g = catalog.games.find((x) => x.owner && `${x.owner}/${x.repo}`.toLowerCase() === link.repo.toLowerCase() && (!link.game || !x.gameTitle || normTitle(x.gameTitle) === normTitle(link.game)));
  if (g) { await addToLinks([g.id], { simple: true }); status(`Getting ${g.title} ready - pick your game file when it asks.`, "ok"); return; }
  setSimple(false);
  const lines = $("urls").value.split("\n").map((l) => l.trim()).filter(Boolean); if (!lines.includes(link.repoUrl)) lines.push(link.repoUrl); $("urls").value = lines.join("\n"); showView("setup");
  status(`Added ${link.game || link.repo} from the website - press Read Repos when you're ready.`, "ok"); $("analyze").focus();
});

// ---- Apple Intelligence (Macs with Apple silicon, macOS 26+, Apple Intelligence on)
async function renderApple() {
  const st = await window.buddy.appleStatus().catch(() => ({ available: false }));
  $("appleBox").hidden = !st.available;
  $("appleState").textContent = st.enabled ? "Available on this Mac and switched on." : "Available on this Mac, switched off.";
  $("appleEnable").checked = !!st.enabled;
}
$("appleEnable").onchange = async () => { await window.buddy.setSettings({ appleAI: $("appleEnable").checked }); renderApple(); };

// ---- Local model (Ollama)
let localModel = null;
async function renderLocal() {
  renderApple();
  const st = await window.buddy.localStatus();
  localModel = st.setting?.model || st.models?.[0]?.name || st.suggested;
  const has = st.models?.some((m) => m.name === localModel);
  $("localState").textContent = !st.running ? "Ollama isn't running on this computer." : !st.models?.length ? `Ollama is running with no models. ${st.suggested} (about 4.7 GB) is a good one.` : `Ollama is running · ${localModel}${st.setting?.tested ? " · passed the test" : has ? " · not tested yet" : ""}.`;
  $("localPull").hidden = !st.running || has; $("localPull").textContent = `Download ${st.suggested}`;
  $("localTest").hidden = !st.running || !has;
  $("localEnableRow").hidden = !st.setting?.tested; $("localEnable").checked = !!st.setting?.enabled;
}
$("localPull").onclick = async () => { $("localPull").disabled = true; try { await window.buddy.localPull(localModel); } catch (err) { $("localState").textContent = err.message.replace(/^.*Error: /, ""); } finally { $("localPull").disabled = false; renderLocal(); } };
window.buddy.onLocalProgress((p) => { $("localState").textContent = `Ollama: ${p.status}${p.pct != null ? ` ${p.pct}%` : ""}`; });
$("localTest").onclick = async () => { $("localTest").disabled = true; $("localState").textContent = "Planning a sample repo with it - this can take a minute…"; const r = await window.buddy.localTest(localModel); $("localTest").disabled = false; await renderLocal(); $("localState").textContent = r.ok ? `Passed in ${r.seconds}s - switch it on below.` : `Didn't pass: ${r.why}`; };
$("localEnable").onchange = async () => { try { await window.buddy.localEnable($("localEnable").checked); } catch (err) { $("localEnable").checked = false; $("localState").textContent = err.message.replace(/^.*Error: /, ""); } };

// ---- Controllers: say which pad is connected; games whose README mentions controller quirks say so.
function renderPad() {
  const pads = [...(navigator.getGamepads?.() || [])].filter(Boolean);
  $("padState").hidden = !pads.length;
  if (pads.length) $("padState").textContent = `Controller connected: ${pads.map((p) => p.id.replace(/\s*\(.*?\)\s*/g, " ").trim()).join(", ")}. Games with controller notes say so on their page.`;
}
window.addEventListener("gamepadconnected", renderPad); window.addEventListener("gamepaddisconnected", renderPad);

const padNotes = (g) => { const c = catalog.games.find((x) => x.owner && g.repo && `${x.owner}/${x.repo}`.toLowerCase() === g.repo.toLowerCase()); return (c?.facts?.controller_notes || []).join(" · "); };

// ---- Covers For Offline (Settings)
$("coversSave").onclick = async () => {
  if (!catalog.games.length) await loadCatalog({ refresh: false }).catch(() => {});
  $("coversCancel").hidden = false; $("coversStatus").textContent = `Saving covers for ${catalog.games.length} games…`;
  try {
    const r = await window.buddy.coversSaveAll();
    $("coversStatus").textContent = r.running ? "Already saving covers." : `${r.cancelled ? "Stopped" : "Done"}: ${r.done - r.missing} covers saved (${r.mb} MB)${r.missing ? `, ${r.missing} games have no cover to save` : ""}.`;
  } catch (err) { $("coversStatus").textContent = `Couldn't save the covers: ${err.message.replace(/^.*Error: /, "")}`; }
  $("coversCancel").hidden = true;
};
$("coversCancel").onclick = () => window.buddy.coversCancel();
window.buddy.onCoversProgress((p) => { $("coversStatus").textContent = `Saving covers: ${p.done} of ${p.total}…`; });

// ---- Offline banner
const setOnline = () => { $("offlineBanner").hidden = navigator.onLine; };
// News from the site (news.json), dismissed for good once closed.
let newsItem = null;
async function showNews() {
  newsItem = await window.buddy.newsGet().catch(() => null);
  $("newsBar").hidden = !newsItem; if (!newsItem) return;
  $("newsText").textContent = newsItem.text; $("newsMore").hidden = !newsItem.url;
}
$("newsMore").onclick = (e) => { e.preventDefault(); if (newsItem?.url) window.buddy.openExternal(newsItem.url); };
$("newsClose").onclick = async () => { if (newsItem) await window.buddy.newsDismiss(newsItem.id); $("newsBar").hidden = true; };
setTimeout(showNews, 4000);
// Back online: a catalog that couldn't refresh tries again by itself.
window.addEventListener("online", () => { setOnline(); if (catalog.stale) loadCatalog({ refresh: true }).catch(() => {}); runInstallQueue(); });
setTimeout(() => { if (navigator.onLine) runInstallQueue(); }, 8000); // started with games waiting
window.addEventListener("offline", setOnline); setOnline();

// ---- Saves
let savesGame = null;
async function openSaves(g) { savesGame = g; $("savesPanel").hidden = false; $("savesTitle").textContent = `Saves - ${g.title}`; $("savesState").textContent = ""; await renderSaves(); $("savesBackup").focus(); }
async function renderSaves() {
  const r = await window.buddy.savesInfo(savesGame.folder);
  $("savesWhere").textContent = !r.here ? "This copy is built for another computer - back saves up on the machine that plays it."
    : r.paths.length ? `Saves live in: ${r.paths.map((p) => `${p.path}${p.exists ? "" : " (nothing there yet)"}`).join(" · ")}. They're backed up automatically before every update.`
    : r.documented.length ? `The README gives ${r.documented.join(", ")}, which isn't a folder on this computer.` : "This project's README doesn't say where saves go, so they can't be backed up automatically. Open Folder and copy them by hand.";
  $("savesBackup").disabled = !r.paths.some((p) => p.exists); $("savesBackup").title = $("savesBackup").disabled ? "No save files in the documented folders yet" : "";
  $("savesList").innerHTML = r.backups.length ? r.backups.map((b) => `<div class="srcRow"><span></span><div><div class="lab">${esc(b.name.replace(/\.zip$/, ""))}</div><div class="u">${mb(b.size) || `${b.size} bytes`}</div></div><button class="small" type="button" data-restore="${esc(b.file)}">Restore</button></div>`).join("") : `<p class="sub">No backups yet.</p>`;
}
$("savesClose").onclick = () => { $("savesPanel").hidden = true; };
$("savesBackup").onclick = async () => { try { const r = await window.buddy.savesBackup(savesGame.folder); $("savesState").textContent = `Backed up ${r.paths.length} folder(s).`; $("savesState").className = "status ok"; } catch (err) { $("savesState").textContent = err.message.replace(/^.*Error: /, ""); $("savesState").className = "status bad"; } renderSaves(); };
$("savesList").onclick = async (e) => {
  const b = e.target.closest("[data-restore]"); if (!b) return;
  if (!confirm("Replace the current saves with this backup? The saves there now are backed up first.")) return;
  try { await window.buddy.savesRestore(savesGame.folder, b.dataset.restore); $("savesState").textContent = "Restored."; $("savesState").className = "status ok"; } catch (err) { $("savesState").textContent = err.message.replace(/^.*Error: /, ""); $("savesState").className = "status bad"; }
  renderSaves();
};
// ---- Game-file library + DATs (Settings)
async function renderRomLibrary() {
  const st = await window.buddy.romStatus();
  $("romFolderList").innerHTML = st.folders.length ? st.folders.map((f) => `<div class="srcRow"><span></span><div class="lab">${esc(f)}</div><button class="small" type="button" data-romrm="${esc(f)}" aria-label="Remove ${esc(f)}">Remove</button></div>`).join("") : `<p class="sub">No folders yet.</p>`;
  if (!st.scanning) $("romState").textContent = st.files ? `${st.files} file(s) indexed${st.scannedAt ? `, last scan ${fmtDate(st.scannedAt)}` : ""}.` : st.folders.length ? "Not scanned yet." : "";
  // What those files unlock: the Game File Finder count, with a shortcut to the list.
  // Only games that are in the catalog count (a plan can outlive its listing, e.g. a hidden mod).
  const ids = new Set(catalog.games.map((g) => g.id));
  const found = (st.files && !st.scanning ? await loadMine().catch(() => []) : []).filter((x) => !ids.size || ids.has(x.id));
  $("romFound").textContent = !st.files || st.scanning ? "" : found.length ? `Your files can play ${found.length} game(s) in the catalog on this computer.` : "None of the catalog's games match these files yet.";
  $("romShow").hidden = !found.length;
  $("romScan").disabled = !st.folders.length || st.scanning; $("romCancel").hidden = !st.scanning;
  if (!st.scanning) loadRomShelves(); // For You's Ready With Your Files follows what was scanned here
  const dats = await window.buddy.datList();
  $("datList").innerHTML = dats.length ? dats.map((d) => `<div class="srcRow"><span></span><div><div class="lab">${esc(d.name)}</div><div class="u">${d.games} games · ${esc(d.file)}</div></div><button class="small" type="button" data-datrm="${esc(d.id)}" aria-label="Remove ${esc(d.name)}">Remove</button></div>`).join("") : `<p class="sub">None.</p>`;
}
$("romAdd").onclick = async () => { await window.buddy.romFolders({ add: true }); renderRomLibrary(); };
$("romFolderList").onclick = async (e) => { const b = e.target.closest("[data-romrm]"); if (!b) return; await window.buddy.romFolders({ remove: b.dataset.romrm }); renderRomLibrary(); };
$("romScan").onclick = async () => {
  $("romScan").disabled = true; $("romCancel").hidden = false; $("romState").textContent = "Scanning…";
  try { const r = await window.buddy.romScan(); $("romState").textContent = `${r.total} file(s) indexed, ${r.hashed} new${r.cancelled ? " - stopped early" : ""}.`; }
  catch (err) { $("romState").textContent = err.message.replace(/^.*Error: /, ""); }
  finally { renderRomLibrary(); }
};
$("romCancel").onclick = () => window.buddy.romCancel();
$("romShow").onclick = () => { $("catMine").checked = true; showView("browse"); renderCatalog(); };
window.buddy.onRomProgress((p) => { $("romState").textContent = `Scanning… ${p.done} of ${p.total} (${p.file})`; });
$("datAdd").onclick = async () => { const r = await window.buddy.datAdd(); const bad = r.filter((x) => x.error); $("datState").textContent = r.length ? `${r.length - bad.length} added${bad.length ? `; ${bad.map((x) => x.error).join("; ")}` : ""}.` : ""; renderRomLibrary(); };
$("datList").onclick = async (e) => { const b = e.target.closest("[data-datrm]"); if (!b) return; await window.buddy.datRemove(b.dataset.datrm); renderRomLibrary(); };
let drives = [];
async function openMods(g) {
  modsGame = g; $("modsPanel").hidden = false; $("modsTitle").textContent = `Mods - ${g.title}`; $("modsState").textContent = ""; $("modsPacks").hidden = true;
  await renderMods();
}
async function renderMods() {
  const g = modsGame; const r = await window.buddy.modsList(g.folder); const m = r.mods || {};
  const links = (m.links || []).map((l) => `<a href="#" data-ext="${esc(l.url)}">${esc(l.label)}</a>`).join(" · ");
  $("modsHow").innerHTML = (m.supported ? METHOD_TEXT[m.method || "unknown"](m) : "The project's docs don't mention mods or texture packs. You can still keep files here.") + (m.formats?.length ? ` Formats: ${esc(m.formats.join(", "))}.` : "") + (m.notes ? `<br><em>${esc(m.notes)}</em>` : "") + (links ? `<br>${links}` : "");
  $("modsHow").querySelectorAll("[data-ext]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); window.buddy.openExternal(a.dataset.ext); }));
  $("modsPackBtn").hidden = !r.texturesUrl; $("modsPackBtn").dataset.url = r.texturesUrl || "";
  $("modsList").innerHTML = r.items.length ? r.items.map((it) => `<div class="srcRow"><span>${it.enabled === null ? "" : `<input type="checkbox" data-mod="${esc(it.name)}" ${it.enabled ? "checked" : ""} aria-label="Enable ${esc(it.name)}">`}</span><div class="lab">${esc(it.name)}</div><span class="sub">${it.enabled === true ? "enabled" : it.enabled === false ? "disabled" : "in Decomp Buddy Mods"}</span></div>`).join("") : `<p class="sub">No mod files yet.</p>`;
  renderModsExtras(r);
}
$("modsClose").onclick = () => { $("modsPanel").hidden = true; };
$("modsAddBtn").onclick = async () => { const added = await window.buddy.modsAdd(modsGame.folder); if (added.length) { $("modsState").textContent = `Added ${added.length} file(s).`; $("modsState").className = "status ok"; } await renderMods(); };
$("modsList").onclick = async (e) => { const c = e.target.closest("[data-mod]"); if (!c) return; try { await window.buddy.modsToggle(modsGame.folder, c.dataset.mod, c.checked); } catch (err) { $("modsState").textContent = err.message.replace(/^.*Error: /, ""); $("modsState").className = "status bad"; } await renderMods(); };
$("modsPackBtn").onclick = async () => {
  const url = $("modsPackBtn").dataset.url; $("modsPacks").hidden = false; $("modsPacks").innerHTML = `<p class="sub">Looking for downloads on that page…</p>`;
  try {
    const links = await window.buddy.modsPackLinks(url);
    $("modsPacks").innerHTML = (links.length ? links.map((l) => `<div class="srcRow"><span></span><div class="lab">${esc(l.name)}</div><button class="small primary" type="button" data-pack="${esc(l.url)}">Download</button></div>`).join("") : `<p class="sub">No direct downloads found on that page.</p>`) + `<div class="srcRow"><span></span><div class="u">${esc(url)}</div><button class="small" type="button" data-ext="${esc(url)}">Open Page</button></div>`;
    $("modsPacks").querySelectorAll("[data-ext]").forEach((b) => (b.onclick = () => window.buddy.openExternal(b.dataset.ext)));
  } catch (err) { $("modsPacks").innerHTML = `<p class="sub">${esc(err.message.replace(/^.*Error: /, ""))}</p>`; }
};
$("modsPacks").onclick = async (e) => { const b = e.target.closest("[data-pack]"); if (!b) return; b.disabled = true; $("modsState").textContent = "Downloading…"; $("modsState").className = "status"; try { await window.buddy.modsDownload(modsGame.folder, b.dataset.pack, $("modsPackBtn").dataset.url); $("modsState").textContent = "Downloaded into Decomp Buddy Mods/downloads."; $("modsState").className = "status ok"; await renderMods(); } catch (err) { $("modsState").textContent = err.message.replace(/^.*Error: /, ""); $("modsState").className = "status bad"; } finally { b.disabled = false; } };
$("buildClose").onclick = () => { $("buildPanel").hidden = true; };
// ---- LAN transfer UI
$("libReceive").onclick = async () => {
  try { const r = await window.buddy.transferReceive(); $("txPanel").hidden = false; $("txReceive").hidden = false; $("txSend").hidden = true; $("txAddr").textContent = r.addresses.map((a) => `${a}:${r.port}`).join("  or  "); $("txCode").textContent = r.code; $("txState").textContent = "Waiting…"; $("txState").className = "status"; }
  catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); $("libStatus").className = "status bad"; }
};
$("txStopRx").onclick = async () => { await window.buddy.transferStop(); $("txPanel").hidden = true; };
window.buddy.onReceived(() => { $("txState").textContent = "Received - it's in Installed Games now."; $("txState").className = "status ok"; renderLibrary(); });
const txSelected = new Set();
$("libSend").onclick = () => {
  $("txPanel").hidden = false; $("txSend").hidden = false; $("txReceive").hidden = true; txSelected.clear();
  $("txList").innerHTML = library.map((g) => `<div class="srcRow"><input type="checkbox" data-tx="${esc(g.key)}" aria-label="Send ${esc(g.title)}"><div><div class="lab">${esc(g.title)}</div><div class="u">${esc(g.folder)}</div></div><span class="sub">${esc(TARGET_LABEL[g.target] || g.target)}</span></div>`).join("") || `<p class="sub">Nothing to send.</p>`;
  $("txPick").textContent = "0 selected";
};
$("txList").onclick = (e) => { const c = e.target.closest("[data-tx]"); if (!c) return; c.checked ? txSelected.add(c.dataset.tx) : txSelected.delete(c.dataset.tx); $("txPick").textContent = `${txSelected.size} selected`; };
$("txCancel").onclick = () => { $("txPanel").hidden = true; };
$("txGo").onclick = async () => {
  const [host, port] = $("txHost").value.trim().split(":"); const code = $("txPin").value.trim();
  if (!host || !port || !/^\d{6}$/.test(code)) { $("txState").textContent = "Enter address:port and the 6-digit code shown on the other computer."; $("txState").className = "status bad"; return; }
  const folders = library.filter((g) => txSelected.has(g.key)).map((g) => g.folder);
  if (!folders.length) { $("txState").textContent = "Tick at least one game."; $("txState").className = "status bad"; return; }
  $("txGo").disabled = true; $("txState").textContent = "Sending…"; $("txState").className = "status";
  try { const sent = await window.buddy.transferSend({ folders, host, port: Number(port), code }); $("txState").textContent = `Sent ${sent.length} game(s): ${sent.join(", ")}.`; $("txState").className = "status ok"; }
  catch (err) { $("txState").textContent = err.message.replace(/^.*Error: /, ""); $("txState").className = "status bad"; }
  finally { $("txGo").disabled = false; }
};
$("shelves").onclick = async (e) => {
  const b = e.target.closest("[data-lib]"); if (!b) return;
  const bookEl = b.closest(".book");
  const g = library.find((x) => x.key === bookEl.dataset.key);
  const wg = bookEl.dataset.wish && catalog.games.find((x) => x.id === bookEl.dataset.wish);
  try {
    if (b.dataset.lib === "play") { const r = await window.buddy.gamePlay(g.folder); $("libStatus").textContent = r.howTo ? "Opened the steps for putting it on your console." : `Launched ${r.exe.split(/[\\/]/).pop()}.`; $("libStatus").className = "status ok"; }
    else if (b.dataset.lib === "steam") { const r = await window.buddy.gameSteam(g.folder); $("libStatus").textContent = `${r.updated ? "Updated in" : "Added to"} Steam (restart Steam to see it).`; $("libStatus").className = "status ok"; renderLibrary(); }
    else if (b.dataset.lib === "open") window.buddy.open(g.folder);
    else if (b.dataset.lib === "fav") { const on = !isFav(g); await window.buddy.gameSetUser(g.folder, { tags: on ? [...g.tags, FAV] : g.tags.filter((t) => t.toLowerCase() !== FAV.toLowerCase()) }); await renderLibrary(); document.querySelector(`.book[data-key="${CSS.escape(g.key)}"] [data-lib="fav"]`)?.focus(); }
    else if (b.dataset.lib === "repo") window.buddy.openExternal(g.repoUrl);
    else if (b.dataset.lib === "changes") { const c = catalogOf(g); window.buddy.openExternal(releasesUrl(g.repoUrl, c && libUpdate(g) ? versionFor(c, g.target || "windows") : null)); }
    else if (b.dataset.lib === "shortcut") { const r = await window.buddy.gameShortcut(g.folder); $("libStatus").textContent = `Shortcut added: ${r.file}`; $("libStatus").className = "status ok"; }
    else if (b.dataset.lib === "saves") await openSaves(g);
    else if (b.dataset.lib === "versions") await openVersions(g);
    else if (b.dataset.lib === "goback") {
      // Go Back A Version: one press, the build you had before (saves are backed up first and stay).
      if (!confirm(`Put ${g.goBackTo} of ${g.title} back? Your saves are backed up first and stay.`)) return;
      $("libStatus").textContent = `Going back to ${g.goBackTo}…`;
      try { const r = await window.buddy.versionsRollback(g.folder, g.goBackTo); await renderLibrary(); $("libStatus").textContent = `${g.title} is on ${r.tag} again.`; }
      catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); }
    }
    else if (b.dataset.lib === "config") await openConfig(g);
    else if (b.dataset.lib === "build") await startBuild(g);
    else if (b.dataset.lib === "mods") await openMods(g);
    else if (b.dataset.lib === "more") await openMore(g);
    else if (b.dataset.lib === "sdcard") await openSdCard(g);
    else if (b.dataset.lib === "update") { const c = catalog.games.find((c) => c.owner && `${c.owner}/${c.repo}`.toLowerCase() === g.repo.toLowerCase()); if (c) addToLinks([c.id], { andRead: true }); }
    else if (b.dataset.lib === "detail") { const c = catalog.games.find((c) => c.owner && `${c.owner}/${c.repo}`.toLowerCase() === g.repo.toLowerCase()); showDetail(c || { title: g.title, console: g.console, repoUrl: g.repoUrl, owner: g.repo.split("/")[0], repo: g.repo.split("/")[1], platforms: [], sources: [] }); }
    else if (b.dataset.lib === "addwish") addToLinks([wg.id], { simple: true });
    else if (b.dataset.lib === "extras") { const open = bookEl.classList.toggle("open"); bookEl.querySelector('.main3 [data-lib="extras"]').setAttribute("aria-expanded", open); (open ? bookEl.querySelector(".acts button") : bookEl.querySelector('.main3 [data-lib="extras"]')).focus(); }
    else if (b.dataset.lib === "uninstall") openUninstall(g);
    else if (b.dataset.lib === "detailwish") showDetail(wg);
  } catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); $("libStatus").className = "status bad"; }
};

// ---------- Game detail ----------
// Your play time with this game on this computer, as a stat on its page (installed copies only).
// The installed copy of a catalog game in Installed Games, if there is one.
const libraryCopy = (g) => g.owner && library.find((x) => x.repo && x.repo.toLowerCase() === `${g.owner}/${g.repo}`.toLowerCase() && (!g.gameTitle || g.gameTitle === x.originalTitle));
function playedHere(g) {
  const mine = libraryCopy(g);
  const parts = mine ? playedLine(mine) : [];
  return parts.length ? ["Your Play Time", parts.map((x) => `<span>${esc(x)}</span>`).join(" · ")] : null;
}
let detailGame = null, detailReturn = "browse";
async function showDetail(g) {
  if (!g) return;
  detailGame = g; const from = document.querySelector("main > section.view.active").dataset.view; detailReturn = ["library", "new", "foryou"].includes(from) ? from : "browse";
  showView("detail");
  const icon = iconCache.get(g.id);
  $("detailCover").innerHTML = typeof icon === "string" && icon !== "pending" ? `<img src="${icon}" alt="">` : "";
  if (icon === undefined && g.id) window.buddy.catalogIcon(g.id).then((r) => { if (r) { iconCache.set(g.id, r.dataUrl); $("detailCover").innerHTML = `<img src="${r.dataUrl}" alt="">`; } });
  $("detailTitle").textContent = g.title;
  $("detailMeta").textContent = ["", g.project, g.version ? `Version ${g.version}` : "", g.status === "latest" ? "Latest" : g.status === "prerelease" ? "Pre-release" : "", g.updatedAt ? `Updated ${fmtDate(g.updatedAt)}` : "", g.platforms?.length ? g.platforms.join(" · ") : ""].filter(Boolean).join(" · ");
  $("detailMeta").innerHTML = `<a href="#" class="conlink" data-console="${esc(g.console)}" title="Every ${esc(g.console)} game, best first">${esc(g.console)}</a>${esc($("detailMeta").textContent.replace(/^ · /, " · "))}`;
  // What the tiles leave out: where it's listed, how it was read, and the disc details verification uses.
  const srcs = (g.sources || [g.source]).filter(Boolean).map((id) => catalog.perSource?.[id]?.label || id);
  $("detailMore").textContent = [g.aka?.length && `Also known as ${g.aka.join(", ")}`, srcs.length && `Listed on ${srcs.join(", ")}`, g.repoGames && `One of ${g.repoGames} games in this repository`, g.region, g.serial && `Disc serial ${g.serial}`, g.bios && `BIOS ${g.bios}`, g.discs > 1 && `${g.discs} discs`].filter(Boolean).join(" · ");
  $("detailFacts").innerHTML = developerBlock(g) + factsBlock(g) + randomizerBlock(g) + safetyBlock(g) + creditsBlock(g); showMonthVote(g);
  showScanReport(g); showVideo(g);
  $("detailFacts").querySelectorAll("[data-ext]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); window.buddy.openExternal(a.dataset.ext); })); $("detailSince").innerHTML = "";
  renderFunding(g);
  const ports = otherPorts(g);
  const like = moreLikeThis(g), row = (title, list, tile = miniCard) => list.length ? `<h3 style="margin:16px 0 6px">${title}</h3><div class="tiles">${list.map(tile).join("")}</div>` : "";
  $("detailPorts").innerHTML = portsCompare(g, ports) + row("More Like This", like);
  showHowItRuns(g); showSetup(g); if (typeof addonsDetail === "function") addonsDetail(g); // addons.js loads after this file
  // The four numbers at a glance; one we don't have is left out.
  const big = (n) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  $("detailStats").innerHTML = [g.updatedAt && ["Released", esc(fmtDate(g.updatedAt))], g.downloads > 0 && ["Downloads", big(g.downloads)], g.version && ["Version", `<span translate="no">${esc(g.version)}</span>${g.scan?.at ? `</b><span class="badge inst">Scanned Clean</span>${g.scan.dev ? `<span class="badge inst">${g.scan.dev === "signed" ? "Signed By The Developer" : "Matches Developer's Checksum"}</span>` : ""}<b>` : ""}`], g.stars > 0 && ["GitHub Stars", big(g.stars)], playedHere(g)]
    .filter(Boolean).map(([k, v]) => `<div><span class="sub">${k}</span><b>${v}</b></div>`).join("");
  $("detailDesc").textContent = ""; $("detailShots").innerHTML = ""; $("detailReleases").innerHTML = ""; $("detailReadme").innerHTML = `<p class="sub">Loading…</p>`;
  const inst = installedFor(g), upd = updateAvailable(g, inst);
  $("detailActions").innerHTML = [
    g.repoUrl ? `<button type="button" data-det="repo">Repository</button>` : "",
    g.website ? `<button type="button" data-det="site">Website</button>` : "",
    `<button type="button" data-det="wish">${isWished(g) ? "★ Wishlisted" : "☆ Wishlist"}</button>`,
    `<button type="button" data-det="share">Share</button>`,
    libraryCopy(g)?.photos ? `<button type="button" data-det="photos">Photos</button>` : "",
  ].join("");
  // Every version of it, side by side under the title (Maddie, 1 Dec 2026): this computer's first, then one button per
  // other kind of computer or device it's built for (set up into the Transfer Folder), and Play In Your Browser.
  const hereT = simpleTargetFor(g), browserOnly = g.playUrl && (g.platforms || []).every((p) => p === "Browser"), seenP = new Set([PLATFORM_OF_TARGET[hereT]]);
  const otherT = g.repoUrl && !browserOnly && !inst ? Object.keys(PLATFORM_OF_TARGET).filter((t) => (g.platforms || []).includes(PLATFORM_OF_TARGET[t]) && !seenP.has(PLATFORM_OF_TARGET[t]) && seenP.add(PLATFORM_OF_TARGET[t])) : [];
  $("detailGet").innerHTML = [
    // A browser port: its own address opens in the default browser, never inside this window.
    g.playUrl ? `<button class="primary" type="button" data-det="play">Play In Your Browser</button>` : "",
    inst ? (upd ? `<button class="primary" type="button" data-det="update">Update to ${esc(g.version)}</button>` : `<span class="badge inst">Installed</span>`) : g.repoUrl && !(g.playUrl && (g.platforms || []).every((p) => p === "Browser")) ? `<button class="primary" type="button" data-det="add">${consoleTargetOf(PLATFORM_OF_TARGET[simpleTargetFor(g)]) ? `Download For ${esc(TARGET_LABEL[simpleTargetFor(g)])}` : /^macos/.test(settings.hostTarget) ? "Download For This Mac" : /^windows/.test(settings.hostTarget) ? "Download For This PC" : "Download For This Computer"}</button>` : "",
    ...otherT.map((t) => `<button type="button" data-det="add" data-target="${esc(t)}">${esc(TARGET_LABEL[t] || PLATFORM_OF_TARGET[t])}</button>`),
  ].join("");
  if (!g.owner) { $("detailReadme").innerHTML = `<p class="sub">No repository to read.</p>`; return; }
  try {
    const d = await window.buddy.gameDetail(g.owner, g.repo, g.repoHost);
    if (detailGame !== g) return;
    $("detailDesc").textContent = [d.description, d.archived ? "Archived repository" : ""].filter(Boolean).join(" · ");
    showShots(g, d.screenshots);
    if (upd && inst) {
      // What changed between the installed version and the new one, before you update.
      const mine = inst.map((i) => i.tag).filter((t) => t !== g.version); // the copies that are behind
      const cut = d.releases.findIndex((r) => mine.includes(r.tag));
      const newer = cut < 0 ? d.releases.slice(0, 5) : d.releases.slice(0, cut);
      $("detailSince").innerHTML = `<h3 style="margin:16px 0 6px">What's New Since ${esc(mine.join(", "))} (Yours)</h3>${cut < 0 ? `<p class="sub">Your version isn't among the last ${d.releases.length} releases; here are the newest.</p>` : ""}${newer.map((r) => `<div class="relnotes"><h4>${esc(r.name)} <span class="sub">· ${esc(fmtDate(r.at))}</span></h4>${r.notes || `<p class="sub">No notes.</p>`}</div>`).join("")}`;
    }
    const recent = d.releases.slice(0, 3);
    $("detailReleases").innerHTML = recent.length ? recent.map((r) => `<div class="relnotes"><h4>${esc(r.name)} <span class="sub">· ${esc(fmtDate(r.at))}${r.prerelease ? " · pre-release" : ""}</span></h4>${r.notes || `<p class="sub">No notes.</p>`}</div>`).join("") : `<p class="sub">No releases.</p>`;
    $("detailReadme").innerHTML = d.readme || `<p class="sub">No README.</p>`;
  } catch (err) { $("detailReadme").innerHTML = `<p class="sub">Couldn't load: ${esc(err.message.replace(/^.*Error: /, ""))}</p>`; }
}
$("detailBack").onclick = () => showView(detailReturn);
$("detailPorts").onclick = (e) => { const a = e.target.closest("[data-portid]"); if (!a) return; e.preventDefault(); showDetail(catalog.games.find((x) => x.id === a.dataset.portid)); };

// ---------- Facts (from published plans) and other ports ----------
const COMPLETE = { playable: "Playable Start To Finish", mostly: "Mostly Playable", partial: "Partly Playable", wip: "Not Playable Yet" };
const DECK = { verified: "Steam Deck Verified", works: "Runs On Steam Deck" };
// What the project's README says about AI (scripts/ailabel.mjs): a neutral label, never a ranking.
const AI_USE = { none: "Not AI-Assisted", assisted: "AI-Assisted", unsaid: "AI-Assistance Not Known" };
// One of three: the project says AI helped (in part or in whole), says it didn't, or doesn't say.
const aiState = (g) => ["assisted", "generated"].includes(g?.facts?.ai_use) || g?.aiAssisted ? "assisted" : g?.facts?.ai_use === "none" ? "none" : "unsaid";
function healthNotes(f) {
  const h = f?.health || {}; const out = [];
  if (h.archived) out.push(["warn", "Archived", "The author archived this repository - no more updates."]);
  if (h.dmca) out.push(["warn", "Takedown Notice", "The project says it received a takedown notice."]);
  const quiet = h.pushedAt && (Date.now() - Date.parse(h.pushedAt)) / 86400000;
  if (!h.archived && quiet > 730) out.push(["muted", `Quiet Since ${new Date(h.pushedAt).getUTCFullYear()}`, `No commits since ${fmtDate(h.pushedAt)}.`]);
  return out;
}
// ---- Player reports: counts for computers like this one, shown once at least 3 people reported.
let reports = { counts: { byGame: {}, broken: {} }, sys: "", mine: {} };
const loadReports = () => window.buddy.reportCounts().then((r) => { reports = r; }).catch(() => {});
setTimeout(() => loadReports().then(() => { if (catalog.games.length) renderCatalog(); }), 3000);
const SYS_LABEL = { "windows-x64": "Windows PCs", "windows-arm64": "ARM Windows PCs", "macos-arm64": "Apple Silicon Macs", "macos-x64": "Intel Macs", "linux-x64": "Linux PCs", "linux-arm64": "ARM Linux PCs", deck: "Steam Decks" };
function reportsFor(g) {
  const c = g?.id && reports.counts.byGame[String(g.id).toLowerCase()]?.[reports.sys];
  if (!c) return null;
  const [runs, issues, no] = c, n = runs + issues + no;
  return n >= 3 ? { runs, issues, no, n, well: runs > (issues + no) } : null;
}
// Runs Great On Steam Deck: three or more reports from Steam Decks (Gaming or Desktop Mode), and most say it runs.
function deckGreat(g) {
  const c = g?.id && reports.counts.byGame[String(g.id).toLowerCase()]?.deck; if (!c) return null;
  const [runs, issues, no] = c, n = runs + issues + no; return n >= 3 && runs > n / 2 ? { runs, n } : null;
}
// Safety Report: neutral facts about where the download comes from (src/trust.js). Never "safe" - no scan can promise that.
// Who uploaded it, in words that are true for every case: a team account (organization) never uploads itself, so a
// person uploading for one isn't "not the owner".
function uploadedText(t) {
  const who = (t.uploaders || []).join(", ");
  return t.uploadedBy === "owner" ? "The project's owner" : t.uploadedBy === "bot" ? "The project's own automatic build on GitHub"
    : !who ? "" : t.uploadedBy === "regular" ? `${who}, who uploaded this project's earlier releases` : t.ownerIsOrg ? who : `${who}, not the project's owner`;
}
function trustRows(g) {
  const t = g.trust || {}, rows = [];
  if (g.scan?.at) rows.push(["Malware Scan", `Decomp Buddy scanned ${g.scan.files === 1 ? "this download" : `all ${g.scan.files} downloads`} with ${g.scan.engine.split("/")[0]} on ${fmtDate(g.scan.at)} and found no known malware. Setup only installs those exact files.`]);
  const up = uploadedText(t); if (up) rows.push(["Uploaded By", up]);
  if (t.license !== undefined) rows.push(["License", t.license || "Not stated by the project"]);
  if (t.ownerSince) {
    const since = new Date(t.ownerSince).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    rows.push(["Account", `On GitHub since ${since}`]);
  }
  return rows;
}
// Made By: the project's own contributors from GitHub (scripts/credits.mjs), each linking to their profile.
const creditsBlock = (g) => !g.credits?.length ? "" : `<hr class="sep"><h3 style="margin:0 0 6px">Made By</h3><div class="credits" role="list">${g.credits.map((p) => `<a href="#" role="listitem" data-ext="https://github.com/${encodeURIComponent(p.login)}" translate="no"><img src="${esc(p.avatar)}?s=64" alt="" width="28" height="28" loading="lazy">${esc(p.login)}</a>`).join("")}</div><p class="sub" style="margin-top:6px">The people who made ${esc(g.project || g.title)}. Go say thanks.</p>`;
// The developer's own words from their .decompbuddy.json (src/claims.js, checked before publishing), Decomp Of The
// Month, the project's Discord (theirs, else the invite in its README), and this month's vote.
const monthName = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
function developerBlock(g) {
  const c = g.claim || {}, discord = c.discord || g.facts?.discord;
  const tags = [g.verified && `<span class="badge inst" title="These details come from the developer's own repository">Verified Developer</span>`,
    g.monthWinner?.length && `<span class="badge upd">Decomp Of The Month: ${esc(monthName(g.monthWinner[0]))}</span>`].filter(Boolean).join(" ");
  const words = [c.description && `<p translate="no">${esc(c.description)}</p>`, c.installNotes && `<h4 style="margin:8px 0 2px">Install Notes From The Developer</h4><p class="prewrap" translate="no">${esc(c.installNotes)}</p>`].filter(Boolean).join("");
  const links = /^https:\/\/discord\.gg\/[A-Za-z0-9-]+$/.test(discord || "") ? `<div class="actions"><button type="button" data-ext="${esc(discord)}" aria-label="${esc(`Open the ${g.title} community on Discord`)}">Community On Discord</button></div>` : "";
  return `<div class="fromdev">${tags ? `<p>${tags}</p>` : ""}${words}${links}<div id="monthVote" aria-live="polite"></div></div>`;
}
async function showMonthVote(g) {
  const el = $("monthVote"); if (!el || !g.id) return;
  const st = await window.buddy.monthState().catch(() => null); if (!st || detailGame !== g) return;
  const mine = st.mine, me = mine === String(g.id).toLowerCase();
  const other = mine && !me ? catalog.games.find((x) => String(x.id).toLowerCase() === mine) : null;
  el.innerHTML = me ? `<p class="sub"><b>You Voted For This Game This Month.</b> The winner is announced on the 1st.</p>`
    : mine ? `<p class="sub">You already voted for Decomp Of The Month in ${esc(monthName(st.month))}${other ? ` (<span translate="no">${esc(other.title)}</span>)` : ""}. Votes open again on the 1st.</p>`
    : `<div class="actions"><button type="button" id="monthVoteBtn">Vote For Decomp Of The Month</button></div><p class="sub">One vote per computer each month. Sends only this game and a scrambled number this app made for itself - no name, no account.</p>`;
  const b = $("monthVoteBtn"); if (!b) return;
  b.onclick = async () => {
    b.disabled = true; b.textContent = "Sending…";
    const r = await window.buddy.monthVote(g.id).catch(() => ({ ok: false, message: "The vote didn't go through. Check your internet and try again." }));
    if (!r.ok) toast(r.message);
    if (detailGame === g) await showMonthVote(g);
    if (!r.ok && !r.already && $("monthVoteBtn")) $("monthVoteBtn").focus();
  };
}
const safetyBlock = (g) => { const rows = trustRows(g); return rows.length ? `<hr class="sep"><h3 style="margin:0 0 6px">Safety Report</h3><dl class="facts">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""; };
// Feature badges (src/features.js), each backed by a quote from the project's README.
// Lists (src/lists.js, worked out in the main process): Browse's List filter. Refreshed after each catalog load.
const listIds = new Map();
const addonLists = new Map(); // add-ons' own lists (renderer/addons.js): key -> { title, ids }
const LIST_LABEL = { "hidden-gems": "Hidden Gems", "best-nintendo-64": "Best Nintendo 64 Ports", "great-on-steam-deck": "Great On Steam Deck", "play-together": "Play Together", "looks-great": "Looks Great On Modern Screens" };
async function loadLists() {
  const ls = await window.buddy.listsGet().catch(() => []), keep = $("catList").value;
  listIds.clear(); for (const l of ls) listIds.set(l.slug, new Set(l.ids));
  for (const [slug, l] of addonLists) { listIds.set(slug, l.ids); ls.push({ slug, title: l.title }); }
  $("catList").innerHTML = `<option value="">Any</option>` + ls.map((l) => `<option value="${esc(l.slug)}"${l.slug === keep ? " selected" : ""}>${esc(LIST_LABEL[l.slug] || l.title)}</option>`).join("");
}
const FEATURE_LABEL = { fps60: "60 FPS", widescreen: "Widescreen", hd: "HD", raytracing: "Ray Tracing", mods: "Mods", online: "Online Play", coop: "Local Multiplayer", randomizer: "Randomizer", lightgun: "Light Gun" };
function factsBlock(g) {
  const f = g.facts; if (!f) return "";
  const rows = [
    COMPLETE[f.completeness] && [COMPLETE[f.completeness], f.completeness_quote, true],
    !COMPLETE[f.completeness] && ["Completeness Not Stated", "The developer doesn't say whether it's playable start to finish.", false],
    g.recommended && ["Best Version", `Players say version ${g.recommended.badTag} doesn't start, so Decomp Buddy installs ${g.recommended.tag}, the last version that ran well. You can still pick ${g.recommended.badTag} with Pick A Version.`, false],
    f.features && Object.keys(f.features).length && ["What It Adds", Object.keys(FEATURE_LABEL).filter((k) => f.features[k]).map((k) => FEATURE_LABEL[k]), false],
    ["AI Use", `${AI_USE[aiState(g)]}${f.ai_quote ? ` - “${f.ai_quote}”` : ""}`, false],
    DECK[f.steam_deck] && [DECK[f.steam_deck], f.deck_quote, true],
    deckGreat(g) && ["Runs Great On Steam Deck", `${deckGreat(g).runs} of ${deckGreat(g).n} Steam Deck players say it runs well.`, false],
    ...healthNotes(f).map(([, label, why]) => [label, why, false]),
    f.save_paths?.length && ["Saves", f.save_paths.map((p) => `${p.platform === "any" ? "" : p.platform + ": "}${p.path}`).join(" · "), false],
    f.controller_notes?.length && ["Controllers", f.controller_notes.join(" · "), true],
  ].filter(Boolean);
  return rows.length ? `<hr class="sep"><h3 style="margin:0 0 6px">At A Glance</h3><dl class="facts">${rows.map(([k, v, q]) => `<dt>${esc(k)}</dt><dd>${Array.isArray(v) ? v.map((x) => `<span>${esc(x)}</span>`).join(" · ") : v ? (q ? `“${esc(v)}”` : esc(v)) : ""}</dd>`).join("")}</dl>` : "";
}
// How It Runs, side by side: every port of a game with its Plays Great share (every kind of computer, three reports
// or more), and "Runs Best" on the one players rate highest - only when at least two have enough reports to compare.
function portScore(g) {
  const by = reports.counts.byGame[String(g.id).toLowerCase()]; if (!by) return null;
  const [r, i, n] = Object.values(by).reduce((a, c) => a.map((x, k) => x + (c[k] || 0)), [0, 0, 0]);
  return r + i + n >= 3 ? Math.round((r / (r + i + n)) * 100) : null;
}
function bestPort(list) {
  const scored = list.map((x) => [x, portScore(x)]).filter(([, p]) => p !== null).sort((a, b) => b[1] - a[1]);
  return scored.length >= 2 && scored[0][1] > scored[1][1] ? scored[0][0] : null;
}
// Every Port Of This Game, side by side as a table: where each runs, how complete, what it adds, Steam Deck, version,
// scan, and How It Runs - with Runs Best kept. One row per port; the port's name opens its page.
const SCAN_WORD = (x) => x.scan?.at ? "Scanned Clean" : x.scan?.handChecked ? "Checked By Hand" : x.scan?.flagged ? "Flagged" : "Not Scanned Yet";
function portsCompare(g, ports) {
  if (!ports.length) return "";
  const all = [g, ...ports], best = bestPort(all), name = (x) => x.project || `${x.owner}/${x.repo}`;
  const say = !best ? "" : best === g ? `<p class="sub" style="margin:0 0 6px">Players say this one runs best.</p>` : `<p class="sub" style="margin:0 0 6px">Players say <strong translate="no">${esc(name(best))}</strong> runs best.</p>`;
  const row = (x) => { const p = portScore(x), f = x.facts || {};
    return `<tr${x.id === g.id ? ' aria-current="true"' : ""}><th scope="row">${x.id === g.id ? `<span translate="no">${esc(name(x))}</span><br><span class="sub">This One</span>` : `<a href="#" data-portid="${esc(x.id)}" translate="no">${esc(name(x))}</a>`}${best === x ? `<br><span class="badge inst">Runs Best</span>` : ""}</th>
      <td>${esc((x.platforms || []).join(" · ") || "No Builds Yet")}</td><td>${esc(COMPLETE[f.completeness] || "Not Stated")}</td>
      <td>${esc(Object.keys(FEATURE_LABEL).filter((k) => f.features?.[k]).map((k) => FEATURE_LABEL[k]).join(" · ") || "-")}</td>
      <td>${esc(deckGreat(x) ? "Runs Great On Steam Deck" : DECK[f.steam_deck] || ((x.platforms || []).includes("Linux") ? "Linux Build" : "-"))}</td>
      <td><span translate="no">${esc(x.version || "-")}</span>${x.updatedAt ? `<br><span class="sub">${esc(fmtDate(x.updatedAt))}</span>` : ""}</td><td>${esc(SCAN_WORD(x))}</td>
      <td>${p === null ? "Not Enough Reports Yet" : `${p}% Plays Great`}</td></tr>`; };
  return `<h3 style="margin:16px 0 6px">Every Port Of This Game</h3>${say}<div class="portsWrap"><table class="ports"><thead><tr><th scope="col">Port</th><th scope="col">Runs On</th><th scope="col">Completeness</th><th scope="col">What It Adds</th><th scope="col">Steam Deck</th><th scope="col">Version</th><th scope="col">Malware Scan</th><th scope="col">How It Runs</th></tr></thead><tbody>${all.map(row).join("")}</tbody></table></div>`;
}
// Ports of one game share a key: the title without the port's name in parentheses ("Crash Team Racing (OCTR)"), as src/lists.js does.
const portKey = (x) => `${normTitle(String(x.title).replace(/\s*\(.*\)$/, ""))}|${x.console}`;
let portsIndex = null, portsFor = null;
function otherPorts(g) {
  if (portsFor !== catalog.games) {
    portsFor = catalog.games; portsIndex = new Map();
    for (const x of catalog.games) { const k = portKey(x); portsIndex.set(k, [...(portsIndex.get(k) || []), x]); }
  }
  return (portsIndex.get(portKey(g)) || []).filter((x) => x.id !== g.id && `${x.owner}/${x.repo}` !== `${g.owner}/${g.repo}`);
}
$("detailActions").onclick = (e) => {
  const b = e.target.closest("[data-det]"); if (!b || !detailGame) return;
  if (b.dataset.det === "repo") window.buddy.openExternal(detailGame.repoUrl);
  if (b.dataset.det === "site") window.buddy.openExternal(detailGame.website);
  if (b.dataset.det === "play") window.buddy.openExternal(detailGame.playUrl);
  if (b.dataset.det === "wish") toggleWish(detailGame).then(() => showDetail(detailGame));
  if (b.dataset.det === "share") openShare(detailGame);
  if (b.dataset.det === "photos") { window.buddy.photosOpen(libraryCopy(detailGame).folder).then(() => toast("Opened the game's Photos folder."), (err) => toast(err.message.replace(/^.*Error: /, ""))); }
  if (b.dataset.det === "add") addToLinks([detailGame.id], { simple: true, target: b.dataset.target });
  if (b.dataset.det === "update") addToLinks([detailGame.id], { andRead: true });
};
$("detailGet").onclick = $("detailActions").onclick; // the same buttons, moved up
// Share A Game Card: a picture of the game (its art, name, console, what it runs on, how complete) with the
// decompbuddy.com link, saved as a PNG to post anywhere. Made from what's already on this computer: nothing is sent.
const DONE_SHARE = { playable: "Playable Start To Finish", mostly: "Mostly Playable", partial: "Partly Playable" };
let shareGame = null;
function openShare(g) {
  shareGame = g; const art = iconCache.get(g.id), url = g.slug ? `decompbuddy.com/games/${g.slug}` : "decompbuddy.com";
  const feats = Object.keys(FEATURE_LABEL).filter((k) => g.facts?.features?.[k]).slice(0, 3).map((k) => FEATURE_LABEL[k]);
  $("shareCard").innerHTML = `${typeof art === "string" && art.startsWith("data:") ? `<img class="art" src="${art}" alt="${esc(g.title)} artwork">` : `<div class="noart" translate="no">${esc(g.title)}</div>`}
    <div><h3 translate="no">${esc(g.title)}</h3><p class="meta">${esc([g.console, g.project].filter(Boolean).join(" · "))}</p>
      <div class="chipset">${[DONE_SHARE[g.facts?.completeness], ...(g.platforms || []).filter((p) => p !== "Browser").slice(0, 5), ...feats].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("")}</div>
      <div class="brand"><img src="mascot.png" alt="">Free on Decomp Buddy</div><div class="url" translate="no">${esc(url)}</div></div>`;
  // Not modal: the app's own Save window (used with a controller) has to sit above it.
  $("shareState").textContent = ""; $("shareDlg").show(); $("shareSave").focus();
}
$("shareDlg").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); $("shareDlg").close(); } });
$("shareClose").onclick = () => $("shareDlg").close();
$("shareCopy").onclick = async () => { const u = shareGame?.slug ? `https://decompbuddy.com/games/${shareGame.slug}` : "https://decompbuddy.com"; try { await window.buddy.copyText(u); $("shareState").textContent = "Link copied."; } catch { $("shareState").textContent = u; } };
$("shareSave").onclick = async () => {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const b = $("shareCard").getBoundingClientRect(), z = settings.uiScale || 1;
  try { const r = await window.buddy.milestonesSavePng({ x: b.left * z, y: b.top * z, width: b.width * z, height: b.height * z }, `${shareGame.title} on Decomp Buddy`, "Save The Game Card"); $("shareState").textContent = r ? `Saved: ${r.file}` : ""; }
  catch (err) { $("shareState").textContent = err.message.replace(/^.*Error: /, ""); }
};
// Console pages: Browse with just that console, the most complete ports first.
function openConsole(name) {
  showView("browse"); $("clearFilters").click(); $("catSearch").value = "";
  if ([...$("catCon").options].some((o) => o.value === name || o.textContent === name)) $("catCon").value = name;
  $("catSort").value = "best"; renderCatalog(); $("catalogList").scrollIntoView?.({ block: "start" });
}
document.addEventListener("click", (e) => { const a = e.target.closest("a.conlink[data-console]"); if (a) { e.preventDefault(); openConsole(a.dataset.console); } });
document.getElementById("detail").addEventListener("click", (e) => { const a = e.target.closest("a[data-ext]"); if (a) { e.preventDefault(); window.buddy.openExternal(a.href); } });

// ---------- Library folders (Settings) ----------
// Every folder games live in, with its free space. The default (the Install Folder) is where new games go; with
// more than one, Set Up asks Where Should This Go?
// Here, not in more.js: app.js uses it at start-up (Settings' folder list), before more.js has loaded.
function fmtSize(n) { return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`; } // a declaration, so it works even above this line
const freeText = (d) => (d.missing ? "Not There Right Now (Drive Unplugged?)" : d.free == null ? "Free Space Unknown" : `${fmtSize(d.free)} Free`);
function renderLibFolders() {
  const f = settings.gameFolders || [];
  $("libFolders").innerHTML = f.map((d) => `<div class="srcRow"><span></span><div><div class="u" style="font-size:13px" translate="no">${esc(d.path)}</div><div class="sub">${esc(freeText(d))}${d.isDefault ? " · Default: New Games Go Here" : ""}</div></div>${d.isDefault ? "" : `<button class="small" type="button" data-folderdefault="${esc(d.path)}" aria-label="Make Default: ${esc(d.path)}">Make Default</button><button class="small" type="button" data-folderremove="${esc(d.path)}" aria-label="Remove: ${esc(d.path)}">Remove</button>`}</div>`).join("");
  // Set Up: Where Should This Go? (games for this computer only; consoles and other computers have their own folder)
  const show = f.length > 1 && (simpleFlow || settings.targetIsHost || settings.targetKind === "device");
  $("setupFolderRow").hidden = !show;
  if (show) { const was = $("setupFolder").value; $("setupFolder").innerHTML = f.map((d) => `<option value="${esc(d.path)}" ${d.missing ? "disabled" : ""}>${esc(d.path)} (${esc(freeText(d))})</option>`).join(""); $("setupFolder").value = f.some((d) => d.path === was && !d.missing) ? was : f[0].path; $("outDir").value = $("setupFolder").value; }
}
const setFolders = async (patch) => { try { await window.buddy.setSettings(patch); $("libFoldersState").textContent = ""; } catch (err) { $("libFoldersState").textContent = err.message.replace(/^.*Error: /, ""); } await refresh(); };
$("libFolderAdd").onclick = async () => { const d = await window.buddy.chooseFolder(); if (d) await setFolders({ libraryFolders: [...(settings.libraryFolders || []), d] }); };
$("libFolders").onclick = async (e) => {
  const rm = e.target.closest("[data-folderremove]"), def = e.target.closest("[data-folderdefault]");
  if (rm) await setFolders({ libraryFolders: (settings.libraryFolders || []).filter((d) => d !== rm.dataset.folderremove) });
  // The old default stays on the list, so its games stay in Installed Games.
  if (def) await setFolders({ installDir: def.dataset.folderdefault, libraryFolders: [...(settings.libraryFolders || []).filter((d) => d !== def.dataset.folderdefault), settings.installDir] });
};
$("setupFolder").onchange = () => { if (simpleFlow || settings.targetIsHost || settings.targetKind === "device") $("outDir").value = $("setupFolder").value; renderGames(); };
const setupFolderPick = () => ($("setupFolderRow").hidden ? null : $("setupFolder").value || null);

// ---------- BIOS vault ----------
function renderVault() {
  const v = settings.vault || [];
  $("vaultList").innerHTML = v.length ? v.map((e) => `<div class="srcRow"><span></span><div><div class="lab">${esc(e.identity)}</div><div class="u">${esc(e.file)} · ${esc(String(e.size))} bytes</div></div><button class="small" type="button" data-vault="${esc(e.id)}">Remove</button></div>`).join("") : `<p class="sub">Empty. Add a BIOS file and it's verified before it's kept.</p>`;
}
$("vaultAdd").onclick = async () => {
  try { const r = await window.buddy.vaultAdd(); if (!r) return; $("vaultState").textContent = `Kept: ${r.identity}`; $("vaultState").className = "sub ok"; await refresh(); }
  catch (err) { $("vaultState").textContent = err.message.replace(/^.*Error: /, ""); $("vaultState").className = "sub bad"; }
};
$("vaultList").onclick = async (e) => { const b = e.target.closest("[data-vault]"); if (!b) return; await window.buddy.vaultRemove(b.dataset.vault); await refresh(); };

// ---------- Catalog sources ----------
function renderSources() {
  const b = settings.sources?.builtin || [], c = settings.sources?.custom || [], sh = settings.sources?.shared || [];
  $("srcList").innerHTML = b.map((x) => `<div class="srcRow"><input type="checkbox" data-src="builtin" data-id="${esc(x.id)}" ${x.enabled ? "checked" : ""} aria-label="Enable ${esc(x.label)}"><div><div class="lab">${esc(x.label)}</div><div class="u">${esc(x.url)}</div></div><span class="sub">built in</span></div>`).join("")
    + sh.map((x) => `<div class="srcRow"><input type="checkbox" data-src="shared" data-key="${esc(x.key)}" ${x.enabled ? "checked" : ""} aria-label="Enable ${esc(x.value)}"><div><div class="lab">${esc(x.label || x.value)}</div><div class="u">${x.type === "list" ? esc(x.value) : `github.com/${esc(x.value)}`}</div></div><span class="sub">shared</span></div>`).join("")
    + c.map((x, i) => `<div class="srcRow"><input type="checkbox" data-src="custom" data-i="${i}" ${x.enabled !== false ? "checked" : ""} aria-label="Enable ${esc(x.value)}"><div><div class="lab">${esc(x.value)}</div><div class="u">${x.type === "list" ? "page or file with repo links" : "GitHub user / org"}</div></div><button class="small" type="button" data-src="remove" data-i="${i}">Remove</button></div>`).join("");
}
async function saveSources(mutate) {
  const cfg = { builtin: Object.fromEntries((settings.sources?.builtin || []).map((x) => [x.id, x.enabled])), disabledShared: Object.fromEntries((settings.sources?.shared || []).filter((x) => !x.enabled).map((x) => [x.key, true])), custom: [...(settings.sources?.custom || [])] };
  mutate(cfg);
  try { await window.buddy.setSettings({ sources: cfg }); }
  catch (err) { status(err.message.replace(/^.*Error: /, ""), "bad"); $("srcValue").focus(); return; }
  await refresh();
  catalog = { games: [], installed: {}, fetchedAt: null, stale: false, error: null }; // force a reload next time Browse opens
}
$("srcList").onclick = (e) => {
  const t = e.target.closest("[data-src]"); if (!t) return;
  if (t.dataset.src === "remove") return saveSources((cfg) => cfg.custom.splice(Number(t.dataset.i), 1));
  if (t.dataset.src === "builtin") return saveSources((cfg) => { cfg.builtin[t.dataset.id] = t.checked; });
  if (t.dataset.src === "shared") return saveSources((cfg) => { if (t.checked) delete cfg.disabledShared[t.dataset.key]; else cfg.disabledShared[t.dataset.key] = true; });
  if (t.dataset.src === "custom") return saveSources((cfg) => { cfg.custom[Number(t.dataset.i)].enabled = t.checked; });
};
$("srcAdd").onclick = async () => {
  const value = $("srcValue").value.trim(); if (!value) return;
  const type = $("srcType").value;
  await saveSources((cfg) => cfg.custom.push({ type, value, enabled: true }));
  if (!$("status").classList.contains("bad")) $("srcValue").value = "";
};

// ---------- Individual Finds: suggest (everyone) + admin ----------
$("addGameBtn").onclick = () => { $("addGame").hidden = !$("addGame").hidden; if (!$("addGame").hidden) $("agRepo").focus(); };
$("agCancel").onclick = () => { $("addGame").hidden = true; };
$("agSave").onclick = async () => {
  const repo = $("agRepo").value.trim(); if (!repo) return;
  $("agSave").disabled = true;
  try {
    const note = $("agNotes").value;
    await window.buddy.findsAdd({ repo, title: $("agTitle").value, console: $("agConsole").value, notes: note });
    const sent = settings.admin ? null : await window.buddy.suggestSend(repo, [$("agTitle").value, $("agConsole").value, note].filter(Boolean).join(" · ")).catch(() => ({ sent: false }));
    for (const id of ["agRepo", "agTitle", "agConsole", "agNotes"]) $(id).value = "";
    $("addGame").hidden = true;
    await refresh();
    await loadCatalog({ refresh: true });
    $("catalogStatus").textContent = `Added. It's in the list under its console (or Unknown until it's read).${sent ? (sent.sent ? " Sent to Maddie too." : " Couldn't reach the site - it'll be sent to Maddie next time you open the app.") : ""}`; $("catalogStatus").className = "status ok";
  } catch (err) { $("catalogStatus").textContent = err.message.replace(/^.*Error: /, ""); $("catalogStatus").className = "status bad"; }
  finally { $("agSave").disabled = false; }
};

function renderFinds() {
  $("adminNav").hidden = $("adminSep").hidden = !settings.admin;
  $("findsFile").value = settings.findsFile || "";
  const list = settings.localFinds || [];
  $("adPending").innerHTML = list.length
    ? list.map((p) => `<div class="srcRow"><span></span><div><div class="lab">${esc(p.title)} <span class="sub">· ${esc(p.console)}</span></div><div class="u">${esc(p.repo)}${p.notes ? ` — ${esc(p.notes)}` : ""}</div></div><button class="small" type="button" data-find="${esc(p.repo)}">Remove</button></div>`).join("")
    : `<p class="sub">Nothing pending.</p>`;
}
function renderSharedAdmin() {
  const pend = settings.sources?.pendingShared || [], pub = settings.sources?.shared || [];
  const row = (x, btn) => `<div class="srcRow"><span></span><div><div class="lab">${esc(x.label || x.value)}</div><div class="u">${x.type === "list" ? esc(x.value) : `github.com/${esc(x.value)}`}</div></div>${btn}</div>`;
  $("adSrcPending").innerHTML = pend.length ? pend.map((x) => row(x, `<button class="small" type="button" data-srcpend="${esc(`${x.type}:${x.value.replace(/^https?:\/\/github\.com\//i, "").replace(/\/$/, "").toLowerCase()}`)}">Remove</button>`)).join("") : `<p class="sub">Nothing pending.</p>`;
  $("adSrcPublished").innerHTML = pub.length ? pub.map((x) => row(x, `<button class="small" type="button" data-srcpub="${esc(x.key)}">Remove</button>`)).join("") : `<p class="sub">None published yet.</p>`;
}
$("adSrcAdd").onclick = async () => {
  try { await window.buddy.sourcesAddShared({ type: $("adSrcType").value, value: $("adSrcValue").value, label: "" }); $("adSrcValue").value = ""; await refresh(); $("findsState").textContent = "Source added to pending. Publish when ready."; $("findsState").className = "status ok"; }
  catch (err) { $("findsState").textContent = err.message.replace(/^.*Error: /, ""); $("findsState").className = "status bad"; }
};
$("adSrcPending").onclick = async (e) => { const b = e.target.closest("[data-srcpend]"); if (!b) return; await window.buddy.sourcesRemovePending(b.dataset.srcpend); await refresh(); };
$("adSrcPublished").onclick = async (e) => { const b = e.target.closest("[data-srcpub]"); if (!b) return; await window.buddy.sourcesUnpublish(b.dataset.srcpub); await refresh(); catalog.games = []; };

// ---------- Discover ----------
let discoverTimer = null;
let discoverAllList = [];
function renderDiscover(all, at) {
  discoverAllList = all;
  const list = $("discoverAll").checked ? all : all.filter((c) => c.via !== "GitHub search" || (c.stars || 0) >= 10);
  $("discoverMeta").textContent = at ? `· last scan ${new Date(at).toLocaleTimeString()} · ${list.length} shown of ${all.length}` : "";
  $("adminBadge").hidden = !list.length; $("adminBadge").textContent = list.length;
  $("discoverList").innerHTML = list.length ? list.map((c) => `<div class="srcRow" data-row="${esc(c.repo)}"><span></span><div><div class="lab">${esc(c.repo)}${c.stars ? ` <span class="sub">★ ${c.stars}</span>` : ""}</div><div class="u wrap">${esc(c.title || "")} — via ${esc(c.via)}${c.seen ? ` · ${esc(fmtDate(c.seen))}` : ""}</div><div class="row-state status" role="status" aria-live="polite"></div></div><div class="row-acts"><button class="small primary" type="button" data-disc="add" data-repo="${esc(c.repo)}" aria-label="Add ${esc(c.repo)}">Add</button><button class="small" type="button" data-disc="dismiss" data-repo="${esc(c.repo)}" aria-label="Dismiss ${esc(c.repo)}">Dismiss</button><button class="small" type="button" data-cat="ext" data-url="${esc(c.url)}" aria-label="Open ${esc(c.repo)} on GitHub">Open</button></div></div>`).join("") : `<p class="sub">Nothing new. Scan Now to look again.</p>`;
}
async function discoverScan({ quiet } = {}) {
  if (!quiet) { $("discoverScan").disabled = true; $("discoverMeta").textContent = "· scanning…"; }
  try { const r = await window.buddy.discoverScan(); renderDiscover(r.candidates, r.at); if (r.errors.length && !quiet) { $("findsState").textContent = r.errors.join("; "); $("findsState").className = "status bad"; } }
  catch (err) { if (!quiet) { $("findsState").textContent = err.message.replace(/^.*Error: /, ""); $("findsState").className = "status bad"; } }
  finally { $("discoverScan").disabled = false; }
}
$("discoverScan").onclick = () => discoverScan();
$("discSave").onclick = async () => { await window.buddy.setSettings({ discoverSubs: $("discSubs").value.split(","), discoverChannels: $("discChannels").value.split(",") }); await refresh(); $("findsState").textContent = "Feeds saved."; $("findsState").className = "status ok"; };
$("discoverAll").onchange = () => renderDiscover(discoverAllList, settings.lastDiscover);
$("discoverList").onclick = async (e) => {
  const ext = e.target.closest("[data-cat=ext]"); if (ext) { e.preventDefault(); return window.buddy.openExternal(ext.dataset.url); }
  const b = e.target.closest("[data-disc]"); if (!b) return;
  // Say right away that the click landed (Add reads the repo from GitHub first, which takes a moment).
  const row = b.closest(".srcRow"), state = row?.querySelector(".row-state");
  row?.querySelectorAll("button").forEach((x) => (x.disabled = true));
  if (state) { state.textContent = b.dataset.disc === "dismiss" ? "Dismissing…" : "Adding - reading the repo…"; state.className = ["row-state", "status"].join(" "); }
  if (b.dataset.disc === "dismiss") await window.buddy.discoverDismiss(b.dataset.repo);
  else {
    try { await window.buddy.findsAdd({ repo: b.dataset.repo, via: `Discover: ${discoverAllList.find((c) => c.repo === b.dataset.repo)?.via || "scan"}` }); await window.buddy.discoverForget(b.dataset.repo); await refresh(); catalog.games = []; $("findsState").textContent = `${b.dataset.repo} added to Pending.`; $("findsState").className = "status ok"; }
    catch (err) {
      const why = err.message.replace(/^.*Error: /, "");
      $("findsState").textContent = why; $("findsState").className = "status bad";
      if (/already/.test(err.message)) await window.buddy.discoverForget(b.dataset.repo);
      else if (state) { state.textContent = why; state.className = ["row-state", "status", "bad"].join(" "); row.querySelectorAll("button").forEach((x) => (x.disabled = false)); return; }
    }
  }
  const l = await window.buddy.discoverList(); renderDiscover(l.candidates, l.at);
};
function discoverSchedule() {
  clearInterval(discoverTimer); discoverTimer = null;
  if (!settings.admin) return;
  window.buddy.discoverList().then((l) => renderDiscover(l.candidates, l.at));
  discoverTimer = setInterval(() => discoverScan({ quiet: true }), 60 * 60 * 1000);
}


async function renderPublished() {
  const pub = await window.buddy.findsPublished();
  $("adPublishedFrom").textContent = pub.from ? `· ${pub.games.length} game(s) · ${pub.from}` : "· nothing published yet";
  $("adPublished").innerHTML = pub.games.length
    ? pub.games.map((p) => `<div class="srcRow"><span></span><div><div class="lab">${esc(p.title || p.repo)} <span class="sub">· ${esc(p.console || "Unknown")}</span></div><div class="u">${esc(p.repo)}${p.notes ? ` — ${esc(p.notes)}` : ""}</div></div><button class="small" type="button" data-unfind="${esc(p.repo)}">Remove</button></div>`).join("")
    : `<p class="sub">Empty.</p>`;
}
$("adAdd").onclick = async () => {
  const repo = $("adRepo").value.trim(); if (!repo) return;
  $("adAdd").disabled = true;
  try {
    await window.buddy.findsAdd({ repo, title: $("adTitle").value, console: $("adConsole").value, notes: $("adNotes").value });
    for (const id of ["adRepo", "adTitle", "adConsole", "adNotes"]) $(id).value = "";
    await refresh(); catalog.games = [];
    $("findsState").textContent = "Added to the pending list. Publish when you're ready."; $("findsState").className = "status ok";
  } catch (err) { $("findsState").textContent = err.message.replace(/^.*Error: /, ""); $("findsState").className = "status bad"; }
  finally { $("adAdd").disabled = false; }
};
$("adBulkAdd").onclick = async () => {
  const text = $("adBulk").value; if (!text.trim()) return;
  $("adBulkAdd").disabled = true; $("adBulkState").textContent = "Checking each link with GitHub…";
  try {
    const r = await window.buddy.findsAddMany(text);
    const parts = [`${r.added.length} added`];
    if (r.duplicates.length) parts.push(`${r.duplicates.length} skipped as duplicates (${r.duplicates.map((d) => `${d.repo}: ${d.where}`).join("; ")})`);
    if (r.missing.length) parts.push(`${r.missing.length} not found on GitHub (${r.missing.join(", ")})`);
    $("adBulkState").textContent = parts.join(" · ") + ".";
    $("adBulk").value = [...r.duplicates.map((d) => d.repo), ...r.missing].length ? "" : "";
    await refresh(); catalog.games = [];
  } catch (err) { $("adBulkState").textContent = err.message.replace(/^.*Error: /, ""); }
  finally { $("adBulkAdd").disabled = false; }
};
$("adPending").onclick = async (e) => { const b = e.target.closest("[data-find]"); if (!b) return; await window.buddy.findsRemove(b.dataset.find); await refresh(); catalog.games = []; };
$("adPublished").onclick = async (e) => { const b = e.target.closest("[data-unfind]"); if (!b) return; await window.buddy.findsUnpublish(b.dataset.unfind); await renderPublished(); catalog.games = []; };
$("findsChoose").onclick = async () => { const f = await window.buddy.chooseFile({ title: "Where to write finds.json" }); if (f) { $("findsFile").value = f; await window.buddy.setSettings({ findsFile: f }); } };
async function publishFinds() {
  const file = $("findsFile").value.trim();
  await window.buddy.setSettings({ findsFile: file });
  const r = await window.buddy.findsPublish(file);
  // published now; clear pending so it isn't listed twice
  for (const p of settings.localFinds || []) await window.buddy.findsRemove(p.repo);
  await refresh(); await renderPublished(); catalog.games = [];
  return r;
}
$("adPublish").onclick = async () => {
  try { const r = await publishFinds(); $("findsState").textContent = `Wrote ${r.count} game(s) and ${r.sources} shared source(s). Deploy the site to make them live.`; $("findsState").className = "status ok"; }
  catch (err) { $("findsState").textContent = err.message.replace(/^.*Error: /, ""); $("findsState").className = "status bad"; }
};
$("adDeploy").onclick = async () => {
  $("adDeploy").disabled = true; $("adLog").textContent = "";
  const onLog = (m) => { $("adLog").textContent += m + "\n"; $("adLog").scrollTop = $("adLog").scrollHeight; };
  window.buddy.onLog(onLog);
  try { const r = await publishFinds(); $("findsState").textContent = `Wrote ${r.count} game(s). Deploying the site…`; $("findsState").className = "status"; await window.buddy.findsDeploy(); $("findsState").textContent = "Deployed - live for everyone now."; $("findsState").className = "status ok"; }
  catch (err) { $("findsState").textContent = err.message.replace(/^.*Error: /, ""); $("findsState").className = "status bad"; }
  finally { $("adDeploy").disabled = false; }
};

// ---------- Donation prompt: once at 3, again at 20 and 50 ----------
// Tip nudges: 3, 7, 10, then every 10 to 50, then every 25. Each one gets a different message.
const NUDGE_AT = [3, 7, 10, 20, 30, 40, 50];
const nudgeMark = (count) => { if (count < 50) return NUDGE_AT.filter((n) => count >= n).pop() || 0; return 50 + Math.floor((count - 50) / 25) * 25; };
const NUDGE_LINES = [
  ["Three games in. How's the evening going?", "Every plan you just used was generated once, with Maddie's AI key, so you never need one. It's a few cents a game. If Decomp Buddy saved you a night of forum-reading, a tip keeps the lights on."],
  ["Seven games. That's a lot of childhood.", "Still free, still no account, still nothing phoning home. The plans do cost real money to make, though. A tip covers the next batch and Maddie's coffee, in that order."],
  ["Ten. Double digits. Respectable.", "Fun fact: ten games is more than most people ever set up, and you did it without touching a config file. If that felt good, the tip jar is one click away. If it didn't, tell Maddie what broke."],
  ["Twenty games. Do you own a shelf that big?", "By now the app has quietly saved you a weekend. Maddie's not asking for a subscription, a login, or your email. Just a tip, if you feel like it. Or don't. It works either way."],
  ["Thirty. At this point you're a collector.", "The whole catalog was planned once so nobody pays per game. That 'once' gets redone every time a project updates, and projects update constantly. A tip helps keep the plans fresh."],
  ["Forty games. The Steam library must be terrifying.", "Decomp Buddy has no investors, no ads, and no plan to get any. It has a tip page. You can probably see where this is going."],
  ["Fifty. Half a hundred. Honestly, wow.", "You've now used more AI plans than most people generate in a year of trying. If you've got fifty games' worth of fun out of this, a tip for the person who made it is a fair trade. No pressure, no lock-out, ever."],
  ["Still here? Still free.", "Every 25 games, one small reminder: this costs money to run and asks for nothing back. A tip goes a long way. Maybe Later works as many times as you need it to."],
  ["Another 25 down.", "Maddie makes apps alone, for one person at a time, and this is one of the ones she's proudest of. If it's earned a tip, the button is right there. If not, keep playing."],
];
// True when the note came up (then the set-up's own Mascot Moment is left out: the 10-games note has the mascot in it).
function maybeNudge(count, nudged) {
  const mark = nudgeMark(count);
  if (!mark || nudged.includes(mark)) return false;
  showNudge(count, NUDGE_AT.indexOf(mark) >= 0 ? NUDGE_AT.indexOf(mark) : 7 + ((mark - 75) / 25) % 2);
  window.buddy.setSettings({ nudgedAt: [...nudged, mark] }); settings.nudgedAt = [...nudged, mark];
  return true;
}
// Dialog behaviour: Escape closes, Tab stays inside, everything behind is inert while it's open.
function closeNudge() { $("nudge").hidden = true; for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = false; nudgeReturnFocus?.focus?.(); }
let nudgeReturnFocus = null;
$("nudge").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeNudge(); return; }
  if (e.key !== "Tab") return;
  const f = [...$("nudge").querySelectorAll("button")]; const i = f.indexOf(document.activeElement);
  e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
});
function showNudge(count, idx = 0) {
  const [title, body] = NUDGE_LINES[Math.max(0, Math.min(idx, NUDGE_LINES.length - 1))];
  $("nudgeTitle").textContent = title; $("nudgeBody").textContent = body; $("nudgeCount").textContent = `${count} set up`;
  // Mascot Moments: at ten games the raccoon hops in the note instead of the app icon.
  const ten = idx === 2 && typeof mascotOn === "function" && mascotOn(), pic = $("nudge").querySelector("img");
  pic.src = ten ? "mascot.png" : "icon.png"; pic.classList.toggle("hop", ten);
  nudgeReturnFocus = document.activeElement;
  for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = true;
  $("nudge").hidden = false; $("nudgeLater").focus();
}
$("nudgeTip").onclick = () => { window.buddy.openExternal("https://tanookistudios.com/SupportMe"); closeNudge(); };
$("nudgeLater").onclick = () => closeNudge();
// Admin preview cycles through every message so each one can be read.
let nudgePreview = 0;
$("nudgeTest").onclick = () => { const marks = [...NUDGE_AT, 75, 100]; showNudge(marks[nudgePreview], nudgePreview); $("nudgeCount").textContent += ` · message ${nudgePreview + 1} of ${NUDGE_LINES.length}`; nudgePreview = (nudgePreview + 1) % NUDGE_LINES.length; };

// ---------- Published plans (admin) ----------
const SPARK = "▁▂▃▄▅▆▇█";
const spark = (xs) => { if (!xs.length) return ""; const lo = Math.min(...xs), hi = Math.max(...xs); return xs.map((x) => SPARK[hi === lo ? 3 : Math.round(((x - lo) / (hi - lo)) * 7)]).join(""); };
async function renderStats() {
  const st = await window.buddy.stats();
  const rows = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${v}`).join(" · ") || "none yet";
  const last = st.catalog.at(-1), first = st.catalog[0], lastPlans = st.plans.at(-1);
  $("statsBody").innerHTML = `<dl class="facts">
    <dt>Catalog</dt><dd>${last ? `${last.games} games today${first && first.day !== last.day ? `, ${first.games} on ${esc(first.day)}` : ""} <span aria-hidden="true">${spark(st.catalog.slice(-30).map((c) => c.games))}</span>` : "no samples yet"}</dd>
    <dt>Published Plans</dt><dd>${lastPlans ? `${lastPlans.published} of ${lastPlans.total} <span aria-hidden="true">${spark(st.plans.slice(-30).map((p) => p.published))}</span>` : "no samples yet"}</dd>
    <dt>Set-Ups</dt><dd>${st.setupCount} done · ${st.installs.games} in your library (${rows(st.installs.byTarget)})</dd>
    <dt>Game Files</dt><dd>${rows(st.verification)}</dd>
    <dt>Pending Finds</dt><dd>${st.finds.pending} (${rows(st.finds.byVia)})</dd>
    <dt>Discover</dt><dd>${st.discover.waiting} waiting · ${st.discover.dismissed} dismissed</dd></dl>`;
}
$("exportSetup").onclick = async () => { const r = await window.buddy.exportSetup().catch((e) => ({ err: e.message })); if (!r) return; $("setupFileState").textContent = r.err ? r.err.replace(/^.*Error: /, "") : `Saved ${r.file} (${r.finds} pending finds, ${r.games} games listed).`; $("setupFileState").className = r.err ? "status bad" : "status ok"; };
$("importSetup").onclick = async () => {
  const r = await window.buddy.importSetup().catch((e) => ({ err: e.message })); if (!r) return;
  if (r.err) { $("setupFileState").textContent = r.err.replace(/^.*Error: /, ""); $("setupFileState").className = "status bad"; return; }
  const got = Object.entries(r.added).map(([k, v]) => `${v} ${k.replace(/([A-Z])/g, " $1").toLowerCase()}`).join(", ");
  $("setupFileState").textContent = `Imported: ${got || "nothing new"}${r.filled.length ? `; filled in ${r.filled.join(", ")}` : ""}. The other computer had ${r.otherMachineGames} game(s) - set those up again here, your game files carry over.`;
  $("setupFileState").className = "status ok"; await refresh(); catalog.games = [];
};
async function renderSuggestions() {
  try {
    const r = await window.buddy.suggestQueue();
    $("sugKeyRow").hidden = r.hasKey;
    $("sugMeta").textContent = r.hasKey ? `· ${r.suggestions.length} waiting` : "· add the key to read the queue";
    const onCat = (url) => catalog.games.some((g) => g.repoUrl && g.repoUrl.toLowerCase() === url.toLowerCase());
    $("sugList").innerHTML = !r.hasKey ? "" : r.suggestions.length ? r.suggestions.map((x) => `<div class="srcRow"><span></span><div><div class="lab"><a href="#" data-ext="${esc(x.repo_url)}">${esc(x.repo_url.replace(/^https:\/\//, ""))}</a> <span class="sub">${x.votes > 1 ? `· ${x.votes} people` : ""}${onCat(x.repo_url) ? " · already in the catalog" : ""}</span></div>${x.note ? `<div class="u">${esc(x.note)}</div>` : ""}</div><div class="actions"><button class="small primary" type="button" data-sug="approved" data-id="${x.id}" data-repo="${esc(x.repo_url)}">Approve</button><button class="small" type="button" data-sug="have" data-id="${x.id}">Already Have</button><button class="small" type="button" data-sug="rejected" data-id="${x.id}">Reject</button></div></div>`).join("") : `<p class="sub">Nothing waiting.</p>`;
  } catch (err) { $("sugMeta").textContent = ""; $("sugList").innerHTML = `<p class="sub">${esc(err.message.replace(/^.*Error: /, ""))}</p>`; }
}
$("sugRefresh").onclick = () => renderSuggestions();
$("sugKeySave").onclick = async () => { const k = $("sugKey").value.trim(); if (!k) return; await window.buddy.suggestSetKey(k); $("sugKey").value = ""; renderSuggestions(); };
$("sugList").onclick = async (e) => {
  const ext = e.target.closest("[data-ext]"); if (ext) { e.preventDefault(); return window.buddy.openExternal(ext.dataset.ext); }
  const b = e.target.closest("[data-sug]"); if (!b) return; b.disabled = true;
  try {
    if (b.dataset.sug === "approved") await window.buddy.findsAdd({ repo: b.dataset.repo, via: "Suggestion" }).catch((err) => { if (!/already/.test(err.message)) throw err; });
    await window.buddy.suggestMark(Number(b.dataset.id), b.dataset.sug);
    $("sugState").textContent = b.dataset.sug === "approved" ? "Approved - it's in Individual Finds (plans are made automatically when your AI key is set). Publish to send it to everyone." : "Done."; $("sugState").className = "status ok";
  } catch (err) { $("sugState").textContent = err.message.replace(/^.*Error: /, ""); $("sugState").className = "status bad"; }
  renderSuggestions();
};
async function renderDead() {
  const list = await window.buddy.deadReposList();
  const shown = list.filter((d) => d.hidden);
  $("deadMeta").textContent = `· ${shown.length} hidden`;
  $("deadList").innerHTML = shown.length ? shown.map((d) => `<div class="srcRow"><span></span><div><div class="lab">${esc(d.repo)}</div><div class="u">Gone since ${esc(new Date(d.at).toLocaleDateString())}</div></div><button class="small" type="button" data-unhide="${esc(d.repo)}">Unhide</button></div>`).join("") : `<p class="sub">None.</p>`;
}
$("deadList").onclick = async (e) => { const b = e.target.closest("[data-unhide]"); if (!b) return; await window.buddy.deadReposUnhide(b.dataset.unhide); catalog.games = []; renderDead(); };
async function plansStatus() {
  try { const st = await window.buddy.plansStatus(); $("plansMeta").textContent = `· ${st.published} of ${st.total} catalog entries have plans · ${st.jobs} to generate (~$${st.estimateUsd})`; $("plansGen").textContent = `Generate Missing (${st.jobs})`; $("plansGen").disabled = !st.jobs || st.running; return st; }
  catch (err) { $("plansMeta").textContent = `· ${err.message.replace(/^.*Error: /, "")}`; }
}
$("plansGen").onclick = async () => {
  const st = await plansStatus(); if (!st?.jobs) return;
  $("plansGen").disabled = true; $("plansCancel").hidden = false; $("plansState").textContent = `Generating ${st.jobs} plan(s)… this costs about $${st.estimateUsd} on your key.`; $("plansState").className = "status";
  if (st.jobs > 20 && !confirm(`Generate ${st.jobs} plans on your AI key? That's about $${st.estimateUsd}.`)) { $("plansGen").disabled = false; $("plansCancel").hidden = true; $("plansState").textContent = "Not started."; return; }
  try { const r = await window.buddy.plansGenerate({ confirmedJobs: st.jobs }); if (r.needsConfirm) { $("plansState").textContent = `The list changed (${r.needsConfirm} plans now) - press Generate again.`; $("plansState").className = "status bad"; return; } $("plansState").textContent = r.fatal ? `${r.done} done, then stopped: ${r.fatal}` : `${r.done} generated, ${r.failed} failed${r.cancelled ? ", cancelled" : ""}. Publish & Deploy to make them live.`; $("plansState").className = r.failed ? "status bad" : "status ok"; }
  catch (err) { $("plansState").textContent = err.message.replace(/^.*Error: /, ""); $("plansState").className = "status bad"; }
  finally { $("plansCancel").hidden = true; plansStatus(); }
};
$("plansCancel").onclick = () => window.buddy.plansCancel();
window.buddy.onPlansProgress((p) => { $("plansState").textContent = `Generating… ${p.done + p.failed} of ${p.total} (${p.failed} failed)`; });

// ---------- Admin cheat code ----------
// Type the word anywhere outside a text field to show or hide the Admin section.
const ADMIN_CODE = "tanooki";
let typed = "";
const toast = (m) => { $("toast").textContent = m; $("toast").classList.add("show"); setTimeout(() => $("toast").classList.remove("show"), 2200); };
document.addEventListener("keydown", async (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-ADMIN_CODE.length);
  if (typed !== ADMIN_CODE) return;
  typed = "";
  if (!settings.canAdmin) return; // not Maddie's computer: nothing happens, no hint
  const on = !settings.admin;
  await window.buddy.setSettings({ admin: on });
  await refresh();
  toast(on ? "Admin unlocked" : "Admin hidden");
  if (on) showView("admin"); else if (document.querySelector("main > section.view.active").dataset.view === "admin") showView("browse");
});

// ---------- App updates ----------
let updateInfo = null;
async function checkUpdates({ quiet } = {}) {
  try {
    updateInfo = await window.buddy.checkUpdate();
    if (updateInfo.available && !updaterReady) {
      $("updateText").textContent = `Decomp Buddy ${updateInfo.version} is available (you have ${updateInfo.current}).${updateInfo.notes ? ` ${updateInfo.notes}` : ""}`;
      $("updateBar").classList.add("show");
      $("updateState").textContent = `Version ${updateInfo.version} is available.`;
    } else $("updateState").textContent = `You're on the latest version (${updateInfo.current}).`;
  } catch (err) {
    $("updateState").textContent = quiet ? "Couldn't check for updates." : `Couldn't check: ${err.message.replace(/^.*Error: /, "")}`;
  }
}
let updaterReady = false;
window.buddy.onUpdater((st) => {
  if (st.status === "downloading") { $("updateText").textContent = `Downloading Decomp Buddy ${st.version || ""}${st.percent != null ? ` - ${st.percent}%` : ""}…`; $("updateBar").classList.add("show"); $("updateGet").hidden = true; }
  if (st.status === "ready") { updaterReady = true; $("updateText").textContent = `Decomp Buddy ${st.version} is downloaded.`; $("updateGet").hidden = false; $("updateGet").textContent = "Restart To Update"; $("updateBar").classList.add("show"); $("updateState").textContent = `Version ${st.version} downloaded - restart to install.`; }
  if (st.status === "failed") { updaterReady = false; $("updateText").textContent = `Decomp Buddy ${st.version} couldn't install itself. Download it and install it once - after that, updates install on their own again.`; $("updateGet").hidden = false; $("updateGet").textContent = "Download It"; $("updateBar").classList.add("show"); $("updateState").textContent = `Version ${st.version} couldn't install itself - download it from the website.`; }
  if (st.status === "current") $("updateState").textContent = `You're on the latest version (${settings.version}).`;
  if (st.status === "error") $("updateState").textContent = st.message;
});
$("updateGet").onclick = () => updaterReady ? window.buddy.updateInstall() : updateInfo?.url ? window.buddy.openExternal(updateInfo.url) : window.buddy.openExternal("https://decompbuddy.com/download");
$("updateLater").onclick = () => $("updateBar").classList.remove("show");
$("updateCheck").onclick = () => checkUpdates();
$("openLogBtn").onclick = () => window.buddy.openLog();
setTimeout(() => checkUpdates({ quiet: true }), 3000);

// ---------- Daily catalog + game-update check ----------
// Sources refetch every time Browse opens; this covers the app sitting open on Set Up all day.
async function dailyCheck() {
  try {
    await loadCatalog({ refresh: true, checkInstalled: true });
    await window.buddy.wishCheck(); // the main process compares and notifies (wish:changed below)
    const updates = catalog.games.filter((g) => updateAvailable(g, installedFor(g)));
    if (updates.length) {
      toast(`${updates.length} installed game(s) have a newer release - see Browse Games`);
      $("updatesBtn").textContent = `Check For Updates (${updates.length})`;
    } else $("updatesBtn").textContent = "Check For Updates";
    await digestCheck();
  } catch {}
}
setTimeout(dailyCheck, 8000);
// Wishlist reminders (src/main/watch.js checkWish): the OS notification is the main one; this is the in-app copy.
window.buddy.onWishChanged(({ wishlist, hits }) => { settings.wishlist = wishlist; for (const h of hits) toast(h.text); });
setTimeout(() => window.buddy.suggestFlush().catch(() => {}), 12000); // suggestions made while offline
setInterval(dailyCheck, 24 * 60 * 60 * 1000);
$("target").onchange = async () => { await window.buddy.setSettings({ target: $("target").value }); await refresh(); if (catalog.games.length) renderCatalog(); };
const PLATFORM_OF_TARGET = { windows: "Windows", "windows-arm64": "Windows", "macos-arm64": "macOS", "macos-x64": "macOS", linux: "Linux", "linux-arm64": "Linux (ARM)", android: "Android", quest: "Meta Quest", pico: "Pico", xbox360: "Xbox 360", xbox: "Xbox", xboxseries: "Xbox Series", switch: "Switch", wiiu: "Wii U", wii: "Wii", gamecube: "GameCube", "3ds": "3DS", nds: "DS", vita: "PS Vita", psp: "PSP", ps2: "PS2", ps3: "PS3", psvr: "PSVR", ps4: "PS4", dreamcast: "Dreamcast", ps5: "PS5", ps1: "PS1", n64: "N64", gba: "GBA", portmaster: "Retro Handheld", "3do": "3DO", atarist: "Atari ST", uefi: "UEFI", x16: "Commander X16", numworks: "NumWorks", visionpro: "Vision Pro", ios: "iOS" }; // same as src/targets.js (test/targets.test.js checks)
let runsOnTouched = false;
function targetPlatformLabel() { if (!runsOnTouched) $("catRunsOn").value = PLATFORM_OF_TARGET[$("target").value] || "Windows"; }

$("analyze").onclick = async () => {
  const urls = $("urls").value.split("\n").map((u) => u.trim()).filter(Boolean);
  if (!urls.length) return status("Paste at least one GitHub link.", "bad");
  // No key is fine: published plans cover the catalog; the app says so per repo if one's missing.
  $("analyze").disabled = true; $("setup").disabled = true; $("log").textContent = ""; status(simpleFlow ? "Getting your games ready…" : "Reading repos…");
  if (simpleFlow) $("games").innerHTML = "";
  try {
    games = await window.buddy.analyze({ urls: urls.map((u) => (catalogPicks.has(u) ? { url: u, ...catalogPicks.get(u) } : u)), target: simpleFlow ? settings.hostTarget : undefined });
    picks.clear(); verifications.clear(); overrides.clear(); reviewOpen.clear(); autoFrom.clear();
    drives = await window.buddy.dumpDrives().catch(() => []);
    fillSetupDevices(); // a phone or headset plugged in since the screen opened
    renderGames();
    // Fill in what the BIOS vault, your game-file library and your Steam / GOG / Epic games can answer with confidence.
    (async () => {
      for (const g of games.filter((x) => x.ok)) for (const [i, f] of g.game_files.entries()) {
        const p = f.vaultPath || f.libraryPath || f.storePath; if (!p || (picks.get(g.id) || {})[i]) continue;
        autoFrom.set(`${g.id}:${i}`, f.vaultPath ? `from your BIOS vault (${f.vaultIdentity})` : f.libraryPath ? `from your game-file library - ${f.libraryWhy}` : `from your games on this computer (${f.storeWhy}) - copied, never moved`);
        await usePick(g, i, p);
      }
    })();
    const ok = games.filter((g) => g.ok).length;
    const need = games.filter((g) => g.ok).reduce((n, g) => n + g.game_files.length, 0);
    if (simpleFlow) status(ok ? (need ? `${ok} of ${games.length} ready. Choose your ${need} game file(s) below, then Prepare Games.` : `${ok} of ${games.length} ready. Nothing to choose - press Prepare Games.`) : "None of these games could be read - see below.", ok ? "ok" : "bad");
    else status(`${ok} of ${games.length} read. ${need ? `Choose your ${need} game file(s) below, then Set Up Games.` : "Nothing to choose - hit Set Up Games."}`, ok ? "ok" : "bad");
  } catch (err) {
    status(err.message.replace(/^.*Error: /, ""), "bad");
  } finally { $("analyze").disabled = false; }
};

let lastSetupResults = null; // what the last Set Up did - Phone Link reports it back to the phone
// Update Everything panel: every game in a set-up or Update All run, one row each - waiting, what it's doing, done or
// what went wrong - and how many are left. Fed by setup:item from the main process (src/run.js onItem).
const batchRows = new Map();
function batchStart(titles) {
  batchRows.clear(); for (const t of titles) batchRows.set(t, { state: "waiting", detail: "Waiting" });
  $("batchPanel").hidden = titles.length < 2; batchDraw();
}
function batchDraw() {
  const rows = [...batchRows], left = rows.filter(([, r]) => r.state === "waiting" || r.state === "working").length;
  $("batchLeft").textContent = left ? `· ${left} of ${rows.length} left` : `· all ${rows.length} finished`;
  $("batchRows").innerHTML = rows.map(([t, r]) => `<div class="srcRow" role="listitem"><span>${{ done: "✓", failed: "✗", working: "…", waiting: "·" }[r.state]}</span><div><div class="lab" translate="no">${esc(t)}</div><div class="u${r.state === "failed" ? " bad" : ""}">${esc(r.detail)}</div></div></div>`).join("");
}
function batchItem(p) { const r = batchRows.get(p.title) || { state: "waiting" }; if (r.state === "done" || r.state === "failed") return; batchRows.set(p.title, { state: p.state, detail: p.detail || "" }); $("batchPanel").hidden = batchRows.size < 2; batchDraw(); }
window.buddy.onSetupItem(batchItem);
$("setup").onclick = async () => {
  const active = games.filter((g) => g.ok && !skipped.has(g.id));
  const items = active.map((g) => ({
    id: g.id, picks: picks.get(g.id) || {}, overrides: overrides.get(g.id),
    verifications: Object.fromEntries(g.game_files.map((_, i) => [i, verifications.get(`${g.id}:${i}`)]).filter(([, v]) => v && !v.pending)),
  }));
  const warn = [...verifications.values()].filter((v) => v.status === "mismatch").length;
  $("setup").disabled = true; $("analyze").disabled = true; status("Setting up… (three games at a time)");
  batchStart(active.map((g) => g.game_title));
  $("setupPause").hidden = false; $("setupCancel").hidden = false; $("setupPause").textContent = "Pause Downloads";
  try {
    const { results, setupCount, nudgedAt, outDir } = await window.buddy.setup({ items, folder: setupFolderPick() });
    lastSetupResults = results;
    const onDevice = await installAfterSetup(results, outDir);
    showResults(results, active, warn, outDir);
    if (onDevice) $("resultsSummary").textContent += ` ${onDevice}`;
    if (!maybeNudge(setupCount, nudgedAt || []) && results.some((r) => r.ok)) mascotMoment();
    for (const g of active) catalogPicks.delete(g.url); // consumed: the next pick from this repo starts fresh
    games = []; picks.clear(); verifications.clear(); skipped.clear(); overrides.clear(); reviewOpen.clear(); $("games").innerHTML = "";
  } catch (err) {
    status(err.message.replace(/^.*Error: /, ""), "bad");
    $("setup").disabled = false;
  } finally { $("analyze").disabled = false; $("setupPause").hidden = true; $("setupCancel").hidden = true; }
};
$("setupPause").onclick = async () => {
  const pausing = $("setupPause").textContent.startsWith("Pause");
  await (pausing ? window.buddy.setupPause() : window.buddy.setupResume());
  $("setupPause").textContent = pausing ? "Resume Downloads" : "Pause Downloads"; status(pausing ? "Paused - resuming picks up where each download stopped." : "Setting up…");
};
$("setupCancel").onclick = async () => { if (confirm("Cancel the set-up? Games already finished stay set up.")) await window.buddy.setupCancel(); };

const STATUS_TEXT = { console: "Ready to copy to your console", ready: "Ready", needs_build: "Needs build on PC", needs_attention: "Needs attention", unsupported: "Not installable", staged: "Ready to copy to your device", on_device: "On your device" };

function showResults(results, active, warn, outDir = "") {
  const tile = (cls, name, sub, folder, art) => folder
    ? `<div class="tile ${cls} withart">${art ? `<img class="tart" src="${art}" alt="">` : ""}<div><span translate="no">${esc(name)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}<div class="tacts" data-folder="${esc(folder)}" data-name="${esc(folder.split(/[\\/]/).pop())}"><button type="button" class="small" data-ready="open">Go To Folder</button></div></div></div>`
    : `<div class="tile ${cls}"><span translate="no">${esc(name)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
  const sep = outDir.includes("\\") ? "\\" : "/";
  const ok = [], bad = [], skip = [], waitingNet = [];
  results.forEach((r, i) => {
    const g = active[i];
    if (r.queued) return waitingNet.push(tile("skip", `${g.game_title} · ${g.console}`, "Waiting for the internet - installs by itself when you're back online"));
    if (!r.ok) return bad.push(tile("bad", g.game_title, r.error));
    const m = r.manifest;
    const flagged = m.plan.game_files.filter((f) => f.verification?.status === "mismatch").length;
    if (m.status === "unsupported" || m.status === "needs_attention") bad.push(tile("bad", `${m.plan.game_title} · ${m.plan.console}`, m.statusDetail));
    else ok.push(tile("ok", `${m.plan.game_title} · ${m.plan.console}`, [STATUS_TEXT[m.status], flagged && `${flagged} file(s) flagged`].filter(Boolean).join(" · "), (r.outDir || outDir) && m.folder ? `${(r.outDir || outDir).replace(/[\\/]+$/, "")}${sep}${m.folder}` : "", pickedArt(g.url)));
  });
  games.filter((g) => g.ok && skipped.has(g.id)).forEach((g) => skip.push(tile("skip", `${g.game_title} · ${g.console}`, "Skipped - read the repo again when you have the files")));
  games.filter((g) => !g.ok).forEach((g) => bad.push(tile("bad", g.url, g.error)));
  $("colOk").innerHTML = ok.join("") || `<p class="none">None</p>`;
  $("colBad").innerHTML = bad.join("") || `<p class="none">None</p>`;
  $("colSkip").innerHTML = [...waitingNet, ...skip].join("") || `<p class="none">None</p>`;
  $("resultsSummary").textContent = simpleFlow && !bad.length && !skip.length && !waitingNet.length ? `${ok.length} game(s) ready to play.` : `${ok.length} set up, ${waitingNet.length ? `${waitingNet.length} waiting for the internet, ` : ""}${bad.length} failed, ${skip.length} skipped${warn ? ` · ${warn} game file(s) flagged, see install.html` : ""}.`;
  showView("results");
  // Play Game needs the installed game's own entry (what to start, and whether it runs on this computer).
  window.buddy.libraryList().then((list) => {
    library = list;
    document.querySelectorAll("#colOk .tacts[data-folder]").forEach((el) => {
      const g = list.find((x) => x.folder === el.dataset.folder) || list.find((x) => x.folder.split(/[\\/]/).pop() === el.dataset.name);
      if (!g) return;
      el.dataset.folder = g.folder;
      el.insertAdjacentHTML("afterbegin", playButton(g, `data-ready="play"`).replace('class="primary"', 'class="primary small"'));
    });
  }).catch(() => {});
}
$("colOk").onclick = async (e) => {
  const b = e.target.closest("[data-ready]"); if (!b) return;
  const folder = b.closest(".tacts").dataset.folder;
  if (b.dataset.ready === "open") return window.buddy.open(folder);
  try { const r = await window.buddy.gamePlay(folder); toast(r.howTo ? "Opened the steps for putting it on your console." : `Launched ${r.exe ? r.exe.split(/[\\/]/).pop() : "the game"}.`); }
  catch (err) { toast(err.message.replace(/^.*Error: /, "")); }
};
$("resultsLibrary").onclick = () => showView("library");
$("resultsBack").onclick = () => showView(simpleFlow ? "browse" : "setup");
$("resultsHtml").onclick = () => window.buddy.open(`${$("outDir").value.trim()}/install.html`);
$("resultsFolder").onclick = () => window.buddy.open($("outDir").value.trim());

// ---------- Browse (portsdr.com catalog) ----------
let catalog = { games: [], installed: {}, fetchedAt: null, stale: false, error: null };
const catSelected = new Set();          // game ids picked with Add, on any of the game pages
const catalogPicks = new Map();         // repo url -> { preferredTag, artworkPath } handed to Read Repos
const iconCache = new Map();            // id -> dataUrl | null | "pending"
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

// While the first list loads the game pages say so, instead of sitting empty for 10-20 seconds (longer on a first run).
let catalogLoading = null;
const loadingGames = () => `<div class="loadingGames" role="status"><span class="spinner" aria-hidden="true"></span><p><strong>Loading games…</strong></p><p class="sub">The very first time can take a minute while Decomp Buddy checks every project. After that, your games show up right away.</p></div>`;
function loadCatalog(opts) {
  // Opening several game pages before the first list arrives shares one load.
  if (catalogLoading && !catalog.games.length) return catalogLoading;
  const p = catalogLoading = loadCatalogNow(opts).finally(() => { if (catalogLoading === p) catalogLoading = null; if (!catalog.games.length) renderCatalog(); });
  if (!catalog.games.length) renderCatalog();
  return p;
}
async function loadCatalogNow({ refresh = true, checkInstalled = false } = {}) {
  if (!catalog.games.length) {
    await null; // let loadCatalog mark the load as running first
    // Show the games saved last time at once, then swap in the fresh list when it arrives.
    if (refresh) try { const saved = await window.buddy.catalog({ refresh: false, checkInstalled, savedOnly: true }); if (saved.games.length) { catalog = saved; await applyCatalog(); renderCatalog(); } } catch {}
  }
  $("catalogStatus").textContent = refresh ? (catalog.games.length ? "Checking for new games…" : "") : "";
  $("catalogStatus").className = "status";
  try {
    catalog = await window.buddy.catalog({ refresh, checkInstalled });
    await applyCatalog();
  } catch (err) {
    if (!catalog.games.length) catalog = { games: [], installed: {}, fetchedAt: null, stale: true, error: err.message };
    $("catalogStatus").textContent = err.message.replace(/^.*Error: /, ""); $("catalogStatus").className = "status bad";
  }
  renderCatalog();
}
async function applyCatalog() {
  await loadLists();
  $("catalogMeta").textContent = `${catalog.games.length} projects · updated ${fmtDate(catalog.fetchedAt)}`;
  $("catalogStatus").textContent = catalog.stale ? `Showing the catalog from ${fmtDate(catalog.fetchedAt)} - ${catalog.error}. It refreshes by itself when the website answers again.` : "";
  $("catalogStatus").className = `status ${catalog.stale ? "bad" : ""}`;
  const counts = {};
  catalog.games.forEach((g) => { counts[g.console] = (counts[g.console] || 0) + 1; });
  const last = (c) => ["Others", "Unknown"].includes(c); // the catch-alls go at the end
  const was = $("catCon").value;
  $("catCon").innerHTML = `<option value="">All Consoles</option>` + Object.keys(counts).sort((a, b) => last(a) - last(b) || a.localeCompare(b)).map((c) => `<option value="${esc(c)}">${esc(c)} (${counts[c]})</option>`).join("");
  $("catCon").value = counts[was] ? was : "";
  // Genre: only genres some game has (scripts/genres.mjs); none yet hides the choice.
  const genres = {}; catalog.games.forEach((g) => (g.genres || []).forEach((x) => { genres[x] = (genres[x] || 0) + 1; }));
  const gWas = $("catGenre").value;
  $("catGenre").innerHTML = `<option value="">Any</option>` + Object.keys(genres).sort().map((x) => `<option value="${esc(x)}">${esc(x)} (${genres[x]})</option>`).join("");
  $("catGenre").value = genres[gWas] ? gWas : ""; $("catGenreWrap").hidden = !Object.keys(genres).length;
}

const isWished = (g) => !!(settings.wishlist || {})[g.id];
const isNew = (g) => { const d = new Date(g.addedAt || g.firstSeen || 0), u = new Date(g.updatedAt || 0), week = Date.now() - 7 * 86400e3; return (d.getTime() > 86400e3 && d.getTime() > week) || u.getTime() > week; };
async function toggleWish(g) {
  const w = { ...(settings.wishlist || {}) };
  if (w[g.id]) delete w[g.id]; else w[g.id] = { addedAt: new Date().toISOString(), sawStatus: g.status, sawPlatforms: g.platforms, sawVersion: g.version, sawDone: g.facts?.completeness || null };
  await window.buddy.setSettings({ wishlist: w }); settings.wishlist = w;
  renderCatalog();
}
// Read repos for every game that's behind, then set up straight away: placed files carry over, no picking.
async function updateAll(games) {
  if (!games.length) return;
  $("urls").value = "";
  await addToLinks(games.map((g) => g.id));
  await $("analyze").onclick();
  if (!$("setup").disabled) await $("setup").onclick();
}
const normTitle = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
function installedFor(g) {
  let list = g.owner ? catalog.installed[`${g.owner}/${g.repo}`.toLowerCase()] : null;
  // One card per game of a collection: only that game's install counts, not its siblings'.
  if (list && g.gameTitle) list = list.filter((i) => normTitle(i.title) === normTitle(g.gameTitle));
  return list && list.length ? list : null;
}
// The version this install would actually get: its platform's own plan can sit on another version than the one shown
// (src/expand.js versionFor - keep the two the same).
const PLAN_FALLBACK = { "macos-x64": "macos-arm64", "windows-arm64": "windows", "linux-arm64": "linux" };
const versionFor = (g, target) => g?.targetTags?.[target] || g?.targetTags?.[PLAN_FALLBACK[target]] || g?.version || null;
const updateAvailable = (g, inst) => !!(inst && inst.some((i) => { const v = versionFor(g, i.target || "windows"); return v && i.tag !== v; }));

// Search words: no accents or punctuation, any order, and Roman numerals the same as digits ("God of War 3" finds "III").
// shortcut: V and X stay letters (Mega Man X, Ultima V would collide), add them if people search that way.
const ROMAN = { ii: "2", iii: "3", iv: "4", vi: "6", vii: "7", viii: "8", ix: "9" };
const searchWords = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter(Boolean).map((w) => ROMAN[w] || w);
// Game File Finder: card ids of the catalog games the files in your Game File Library can play (null until asked).
let mineIds = null;
async function loadMine() { const r = await window.buddy.romPlayable($("target").value); mineIds = new Set(r.map((x) => x.id)); return r; }
// Search By Feature (src/searchquery.js, main process): "60 fps n64" -> the 60 FPS badge on Nintendo 64. Asked once per
// new search; Browse redraws when the answer has a feature or console in it. A game matches its plain words too, so
// "Wind Waker HD" still finds the title that says HD.
let searchSplit = { q: "", features: [], console: "", words: [] };
function searchParts(q) {
  if (searchSplit.q !== q) {
    searchSplit = { q, features: [], console: "", words: [] };
    if (q) window.buddy.searchParse(q).then((r) => { if (searchSplit.q !== q) return; searchSplit = { q, ...r }; if (r.features.length || r.console) renderCatalog(); }).catch(() => {});
  }
  return searchSplit;
}
// Uses A Game You Have Installed (Steam, GOG, Epic on this computer): ids, null until asked.
let storeIds = null;
async function loadStoreMatches(fresh = false) { const r = await window.buddy.storeMatches(fresh).catch(() => ({ matches: [] })); storeIds = new Map(r.matches.map((m) => [m.id, m])); return storeIds; }
function visibleGames() {
  const q = $("catSearch").value.trim().toLowerCase(), qw = searchWords(q), qs = qw.join(" ");
  const sp = searchParts(q), spw = sp.words.map((w) => ROMAN[w] || w), split = !!(sp.features.length || sp.console), genreWant = $("catGenre").value, storeOnly = $("catStoreGames").checked;
  const hay = new Map(), hayOf = (g) => hay.get(g) ?? hay.set(g, { t: searchWords(g.title).join(" "), all: ` ${searchWords(`${g.title} ${g.project} ${(g.aka || []).join(" ")}`).join(" ")} ` }).get(g);
  const con = $("catCon").value, st = $("catStatus").value, srcF = $("catSource").value;
  const plat = PLATFORM_OF_TARGET[$("target").value] || "Windows";
  const runsOn = $("catRunsOn").value, instOnly = $("catInstalled").checked, wishOnly = $("catWish").checked, playOnly = $("catPlayable").checked, mineOnly = $("catMine").checked, wellOnly = $("catRunsWell").checked, easyOnly = $("catEasy").checked, multiOnly = $("catMulti").checked, lightOnly = $("catLightGun").checked, noAI = $("catNoAI").checked, aiWant = $("catAI").value, featWant = $("catFeature").value, listWant = $("catList").value;
  const runsOk = (g) => !runsOn || (runsOn === "Steam Deck" ? ["verified", "works"].includes(g.facts?.steam_deck) || g.platforms.includes("Linux") : g.platforms.includes(runsOn) || !g.platforms.length);
  let list = catalog.games.filter((g) =>
    (!qw.length || qw.every((w) => hayOf(g).all.includes(` ${w}`)) || (split && spw.every((w) => hayOf(g).all.includes(` ${w}`)) && (!sp.console || g.console === sp.console) && sp.features.every((k) => g.facts?.features?.[k]))) &&
    (!genreWant || (g.genres || []).includes(genreWant)) && (!storeOnly || storeIds?.has(g.id)) &&
    (!con || g.console === con) && (!st || g.status === st) && (!srcF || (g.sources || [g.source]).includes(srcF)) &&
    runsOk(g) && (!mineOnly || mineIds?.has(g.id)) && (!playOnly || ["playable", "mostly"].includes(g.facts?.completeness)) && (!instOnly || installedFor(g)) && (!wishOnly || isWished(g)) && (!wellOnly || reportsFor(g)?.well) && (!aiWant || aiState(g) === aiWant) && (!noAI || aiState(g) !== "assisted") && (!easyOnly || g.easySetup) && (!multiOnly || g.facts?.features?.coop || g.facts?.features?.online) && (!lightOnly || g.facts?.features?.lightgun) && (!featWant || !!g.facts?.features?.[featWant]) && (!listWant || !!listIds.get(listWant)?.has(g.id)));
  const sort = $("catSort").value;
  const byTitle = (a, b) => a.title.localeCompare(b.title) || a.project.localeCompare(b.project);
  const plats = (g) => ["Windows", "macOS", "Linux"].filter((p) => g.platforms.includes(p)).join(" · ") || "No builds";
  const day = (g) => g.addedAt || g.firstSeen || "";
  // Best First: the most complete ports, then the most downloaded (console pages open on this).
  const DONE_RANK = { playable: 0, mostly: 1, partial: 2, wip: 3 }, rank = (g) => DONE_RANK[g.facts?.completeness] ?? 4;
  if (sort === "best") list.sort((a, b) => rank(a) - rank(b) || (b.downloads || 0) - (a.downloads || 0) || byTitle(a, b));
  else if (sort === "popular") list.sort((a, b) => (b.downloads || 0) - (a.downloads || 0) || (b.stars || 0) - (a.stars || 0) || byTitle(a, b));
  else if (sort === "stars") list.sort((a, b) => (b.stars || 0) - (a.stars || 0) || byTitle(a, b));
  else if (sort === "newest") list.sort((a, b) => day(b).localeCompare(day(a)) || byTitle(a, b));
  else if (sort === "updated") list.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  else if (sort === "platforms") list.sort((a, b) => plats(a).localeCompare(plats(b)) || a.console.localeCompare(b.console) || byTitle(a, b));
  else if (sort === "title") list.sort(byTitle);
  else list.sort((a, b) => a.console.localeCompare(b.console) || byTitle(a, b));
  if (instOnly) list.sort((a, b) => updateAvailable(b, installedFor(b)) - updateAvailable(a, installedFor(a)));
  // Searching: best matches first (the exact title, then titles that start with the words, then have them in order), one flat list.
  if (qw.length) { const rank = (g) => { const t = hayOf(g).t; return t === qs ? 0 : t.startsWith(`${qs} `) ? 1 : t.startsWith(qs) ? 2 : t.includes(qs) ? 3 : 4; }; list.sort((a, b) => rank(a) - rank(b)); }
  return { list, grouped: !qw.length && ((sort === "console" && !con) || sort === "platforms"), groupBy: sort === "platforms" ? plats : (g) => g.console };
}

// One game as a tile: box art, title, one line about it, one button. Everything else is on its page.
const PLAT_SHORT = { Windows: "Win", macOS: "Mac", Linux: "Linux", "Linux (ARM)": "Linux ARM" };
const TILE_DONE = { playable: "Complete", mostly: "Mostly Playable", partial: "Partly Playable", wip: "Not Playable Yet" };
// The tile's two lines: how complete it is, and which computers it runs on (phones and consoles are on its page).
function tileLine(g) {
  const rel = g.status === "latest" ? "Latest Release" : g.status === "prerelease" ? "Pre-release" : g.version ? "" : "No Release Yet";
  return { text: TILE_DONE[g.facts?.completeness] || rel || "Not Stated", plats: Object.keys(PLAT_SHORT).filter((p) => (g.platforms || []).includes(p)).map((p) => PLAT_SHORT[p]).join(" · "), good: g.facts?.completeness === "playable" };
}
// A game's box art (or its name on a plain tile until the art arrives). The art is asked for only when its slot comes
// near the screen: asking for all ~4,600 at start-up held every picture in memory at once (a player's report, 27 Nov 2026).
function coverArt(g) {
  const icon = iconCache.get(g.id);
  return typeof icon === "string" && icon !== "pending" ? `<img src="${icon}" alt="">` : `<div class="nocover" translate="no">${esc(g.title)}</div>`;
}
function loadCover(id) {
  if (iconCache.get(id) !== undefined) return;
  iconCache.set(id, "pending");
  window.buddy.catalogIcon(id).then((r) => { iconCache.set(id, r ? r.dataUrl : null); if (r) { iconPaths.set(id, r.path); document.querySelectorAll(`[data-icon="${CSS.escape(id)}"]`).forEach((slot) => (slot.innerHTML = `<img src="${r.dataUrl}" alt="">`)); } });
}
const coverWatch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { coverWatch.unobserve(e.target); loadCover(e.target.dataset.icon); } }, { rootMargin: "100%", scrollMargin: "100%" }); // a screen ahead; scrollMargin because the games list scrolls inside the window
// Every [data-icon] slot, wherever it is drawn, is watched as soon as it is added to the page.
new MutationObserver((changes) => {
  for (const c of changes) for (const n of c.addedNodes) if (n.nodeType === 1) for (const slot of [...(n.matches("[data-icon]") ? [n] : []), ...n.querySelectorAll("[data-icon]")]) if (iconCache.get(slot.dataset.icon) === undefined) coverWatch.observe(slot);
}).observe(document.body, { childList: true, subtree: true });
// A small box-art tile that opens the game's page (Other Ports Of This Game, More Like This).
// A port tile: the title is a real link to that game's page (the cover is the same target for the mouse only).
const miniCard = (g) => `<div class="gtile" data-portid="${esc(g.id)}"><div class="cover" aria-hidden="true"><div data-icon="${esc(g.id)}">${coverArt(g)}</div></div><div class="t"><h4 translate="no"><a href="#game/${encodeURIComponent(g.id)}" data-portid="${esc(g.id)}">${esc(g.title)}</a></h4><div class="line">${esc([g.project, g.platforms?.filter((p) => PLAT_SHORT[p]).map((p) => PLAT_SHORT[p]).join(" · ")].filter(Boolean).join(" · ") || g.console)}</div></div></div>`;
// More Like This: the most downloaded other games from the same console, one port of each.
function moreLikeThis(g) {
  const skip = new Set([g.id, ...otherPorts(g).map((x) => x.id)]), seen = new Set([normTitle(g.title)]);
  return catalog.games.filter((x) => x.console === g.console && !skip.has(x.id)).sort((a, b) => (b.downloads || 0) - (a.downloads || 0) || (b.stars || 0) - (a.stars || 0))
    .filter((x) => !seen.has(normTitle(x.title)) && seen.add(normTitle(x.title))).slice(0, 6);
}
function portCard(g) {
  const inst = installedFor(g), upd = updateAvailable(g, inst), picked = catSelected.has(g.id);
  // The version the out-of-date install moves to (each platform can be on its own one).
  const updTo = upd ? versionFor(g, inst.find((i) => i.tag !== versionFor(g, i.target || "windows")).target || "windows") : null;
  const art = coverArt(g);
  const tag = upd ? `<span class="tag">Update</span>` : inst ? `<span class="tag inst">Installed</span>` : isNew(g) ? `<span class="tag">New</span>` : "";
  const line = tileLine(g);
  const act = !g.repoUrl ? `<span class="state muted">No Repository Link</span>`
    : upd ? `<button class="small primary upd" type="button" data-cat="update" data-id="${esc(g.id)}">Update To ${esc(updTo)}</button>`
    : inst ? `<span class="state">Installed ${esc(inst.map((i) => i.tag || "").filter(Boolean).join(", "))}</span>`
    : `<button class="small pick" type="button" data-cat="pick" data-id="${esc(g.id)}" aria-pressed="${picked}" aria-label="${picked ? "Remove" : "Add"} ${esc(g.title)}">${picked ? "✓ Added" : "Add"}</button>`;
  return `<div class="gtile${picked ? " picked" : ""}" tabindex="0" data-card="${esc(g.id)}" aria-label="${esc(g.title)} - ${esc(g.console)}">
    <div class="cover" data-cat="detail" data-id="${esc(g.id)}"><div data-icon="${esc(g.id)}">${art}</div>${tag}</div>
    <div class="t"><h4 translate="no"><a href="#" data-cat="detail" data-id="${esc(g.id)}">${esc(g.title)}</a></h4>
      <div class="line${line.good ? " good" : ""}">${esc(line.text)}</div>${line.plats ? `<div class="line">${esc(line.plats)}</div>` : ""}${g.facts?.features ? `<div class="line feat">${Object.keys(FEATURE_LABEL).filter((k) => g.facts.features[k]).slice(0, 3).map((k) => `<span>${FEATURE_LABEL[k]}</span>`).join(" · ")}</div>` : ""}${deckGreat(g) ? `<div class="line good">Runs Great On Steam Deck</div>` : ""}${g.repoUrl ? `<div class="line links"><a href="#" data-cat="ext" data-url="${esc(g.repoUrl)}" aria-label="Project Page: ${esc(g.title)}">Project Page</a> · <a href="#" data-cat="ext" data-url="${esc(releasesUrl(g.repoUrl, updTo))}" aria-label="What's New: ${esc(g.title)}">What's New</a></div>` : ""}</div>
    ${typeof whyPicked !== "undefined" && whyPicked.get(g.id) && document.querySelector('section.view.active')?.dataset.view === "foryou" ? `<div class="line why" title="Why it's recommended">${esc(whyPicked.get(g.id))}</div>` : ""}
    <div class="acts">${act}<button class="star${isWished(g) ? " on" : ""}" type="button" data-cat="wish" data-id="${esc(g.id)}" aria-pressed="${isWished(g)}" aria-label="${isWished(g) ? "Remove from" : "Add to"} wishlist: ${esc(g.title)}" title="Wishlist">${isWished(g) ? "★" : "☆"}</button></div>
  </div>`;
}
const iconPaths = new Map();

function renderCatalog() {
  const { list, grouped, groupBy } = visibleGames();
  let html = "";
  if (grouped) {
    let cur = null;
    for (const g of list) {
      const key = groupBy(g);
      if (key !== cur) { cur = key; html += `${html ? "</div>" : ""}<h2 class="group-head">${esc(cur)}<span class="n">${list.filter((x) => groupBy(x) === cur).length}</span></h2><div class="tiles">`; }
      html += portCard(g);
    }
    if (html) html += "</div>";
  } else html = list.length ? `<div class="tiles">${list.map(portCard).join("")}</div>` : "";
  $("catalogList").innerHTML = html || (catalogLoading && !catalog.games.length ? loadingGames() : ($("catRunsWell").checked ? `<p class="muted">No game has enough player reports yet to count as Plays Great on a computer like yours. Decomp Buddy asks how each game ran after you play, so this fills in as people play. Untick Plays Great to see everything.</p>` : `<p class="muted">Nothing matches.</p>`));
  const updates = list.filter((g) => updateAvailable(g, installedFor(g))).length;
  $("catCount").textContent = `${list.length} shown · ${catSelected.size} selected${updates ? ` · ${updates} update(s) available` : ""}`;
  document.querySelectorAll(".pickAdd").forEach((b) => (b.disabled = !catSelected.size));
  document.querySelectorAll(".pickCount").forEach((n) => (n.textContent = catSelected.size ? `${catSelected.size} selected` : ""));
  const extra = [$("catGenre").value, $("catStoreGames").checked, $("catStatus").value, $("catSource").value, $("catPlayable").checked, $("catMine").checked, $("catAI").value, $("catFeature").value, $("catList").value, $("catInstalled").checked, $("catWish").checked].filter(Boolean).length;
  $("moreFiltersBtn").textContent = extra ? `More Filters (${extra})` : "More Filters";
  const allUpd = catalog.games.filter((g) => updateAvailable(g, installedFor(g))).length;
  $("catUpdateAll").hidden = !allUpd; $("catUpdateAll").textContent = `Update All (${allUpd})`;
  renderNewGames();
  renderForYou();
}

// Download Selected Games reads each game for this computer, or - for a console port - for its console:
// the console picked under Runs On first, then this computer, then the first console it runs on.
const COMPUTERS = ["Windows", "macOS", "Linux", "Linux (ARM)", "Android", "Meta Quest", "Pico"];
const consoleTargetOf = (platform) => !COMPUTERS.includes(platform) && Object.keys(PLATFORM_OF_TARGET).find((t) => PLATFORM_OF_TARGET[t] === platform);
function simpleTargetFor(g) {
  const p = g.platforms || [], runsOn = $("catRunsOn").value;
  if (consoleTargetOf(runsOn) && p.includes(runsOn)) return consoleTargetOf(runsOn);
  if (!p.length || p.includes(PLATFORM_OF_TARGET[settings.hostTarget])) return settings.hostTarget;
  return p.map(consoleTargetOf).find(Boolean) || settings.hostTarget;
}
// simple: Download Selected Games - a fresh list read straight away, on the screen without links.
async function addToLinks(ids, { andRead = false, simple = false, target: forTarget = null } = {}) {
  setSimple(simple);
  if (simple) { $("urls").value = ""; andRead = true; }
  const lines = $("urls").value.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const id of ids) {
    const g = catalog.games.find((x) => x.id === id);
    if (!g?.repoUrl) continue;
    const inBox = lines.includes(g.repoUrl);
    if (!inBox) lines.push(g.repoUrl);
    if (iconCache.get(g.id) === undefined || iconCache.get(g.id) === "pending") { const r = await window.buddy.catalogIcon(g.id); if (r) { iconPaths.set(g.id, r.path); iconCache.set(g.id, r.dataUrl); } }
    const target = forTarget && PLATFORM_OF_TARGET[forTarget] ? forTarget : simple ? simpleTargetFor(g) : $("target").value;
    const asset = g.assets?.[target] ? g.assets[target].split("/").pop() : undefined;
    const hints = [g.region && `region ${g.region}`, g.serial && `disc serial ${g.serial}`, g.bios && `BIOS model ${g.bios}`, g.discs > 1 && `${g.discs} discs (one game file per disc)`].filter(Boolean).join(", ") || undefined;
    const prev = (inBox && catalogPicks.get(g.repoUrl)) || {};
    const onlyGames = g.gameTitle ? [...new Set([...(prev.onlyGames || []), g.gameTitle])] : undefined;
    catalogPicks.set(g.repoUrl, { preferredTag: g.version || undefined, preferredAsset: asset, artworkPath: iconPaths.get(g.id) || undefined, hints, onlyGames, catId: g.id, ...(simple ? { target } : {}) });
  }
  $("urls").value = lines.join("\n");
  catSelected.clear();
  showView("setup");
  if (!simple) status(`${ids.length} game(s) added to the links box.`, "ok");
  if (andRead) $("analyze").click(); else $("analyze").focus();
}

$("updatesBtn").onclick = async () => {
  showView("browse");
  $("catInstalled").checked = true; $("catRunsOn").value = ""; runsOnTouched = true;
  await loadCatalog({ refresh: true, checkInstalled: true });
  const inst = catalog.games.filter((g) => installedFor(g));
  const upd = inst.filter((g) => updateAvailable(g, installedFor(g)));
  $("catalogStatus").textContent = !inst.length ? "Nothing from the catalog is installed in the output folder yet." : upd.length ? `${upd.length} update(s) available.` : "Everything's current.";
  $("catalogStatus").className = `status ${upd.length ? "bad" : "ok"}`;
};
$("catalogRefresh").onclick = () => loadCatalog({ refresh: true });
document.querySelectorAll("[data-ext]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); window.buddy.openExternal(a.dataset.ext); }));
for (const id of ["catSearch", "catStatus", "catSource", "catSort", "catRunsOn", "catPlayable", "catRunsWell", "catEasy", "catMulti", "catLightGun", "catNoAI", "catAI", "catFeature", "catList", "catGenre", "catInstalled", "catWish"]) $(id).oninput = renderCatalog;
$("catStoreGames").oninput = async () => { if ($("catStoreGames").checked && !storeIds) await loadStoreMatches(); renderCatalog(); };
$("catMine").oninput = async () => { if ($("catMine").checked) await loadMine(); renderCatalog(); };
$("target").addEventListener("change", () => { mineIds = null; if ($("catMine").checked) loadMine().then(renderCatalog); });
$("catCon").oninput = () => { renderCatalog(); $("catalogList").scrollTop = 0; $("catalogList").closest("main").scrollTop = 0; };
$("moreFiltersBtn").onclick = () => { const open = $("moreFilters").hidden; $("moreFilters").hidden = !open; $("moreFiltersBtn").setAttribute("aria-expanded", String(open)); };
$("clearFilters").onclick = () => { $("catStatus").value = ""; $("catSource").value = ""; $("catAI").value = ""; $("catFeature").value = ""; $("catList").value = ""; $("catGenre").value = ""; for (const id of ["catStoreGames", "catPlayable", "catMine", "catRunsWell", "catEasy", "catMulti", "catLightGun", "catNoAI", "catInstalled", "catWish"]) $(id).checked = false; renderCatalog(); };
$("catUpdateAll").onclick = () => updateAll(catalog.games.filter((g) => updateAvailable(g, installedFor(g))));
$("libUpdateAll").onclick = async () => { if (!catalog.games.length) await loadCatalog({ refresh: true, checkInstalled: true }); updateAll(catalog.games.filter((g) => updateAvailable(g, installedFor(g)))); };
$("catRunsOn").onchange = () => { runsOnTouched = true; renderCatalog(); };
$("catalogList").onclick = (e) => {
  const t = e.target.closest("[data-cat]");
  if (!t) return;
  if (t.dataset.cat === "ext") { e.preventDefault(); return window.buddy.openExternal(t.dataset.url); }
  if (t.dataset.cat === "pick") { togglePick(t.dataset.id); return document.querySelector(`.view.active [data-cat="pick"][data-id="${CSS.escape(t.dataset.id)}"]`)?.focus(); }
  if (t.dataset.cat === "update") return showDetail(catalog.games.find((x) => x.id === t.dataset.id)); // see what changed, then Update
  if (t.dataset.cat === "wish") { e.preventDefault(); return toggleWish(catalog.games.find((x) => x.id === t.dataset.id)).then(() => document.querySelector(`.view.active [data-cat="wish"][data-id="${CSS.escape(t.dataset.id)}"]`)?.focus()); }
  if (t.dataset.cat === "detail") { e.preventDefault(); return showDetail(catalog.games.find((x) => x.id === t.dataset.id)); }
};
// Keyboard-first Browse: arrows move between cards the way they're laid out (grid-aware), Home/End
// jump to the ends, Enter opens the game, Space ticks Add. "/" anywhere jumps to search.
const CARD_LISTS = ["catalogList", "newList", "forYouList", "romShelves"];
function togglePick(id) { catSelected.has(id) ? catSelected.delete(id) : catSelected.add(id); renderCatalog(); }
const focusCard = (id) => { const c = [...document.querySelectorAll(".view.active .gtile")].find((x) => x.dataset.card === id); c?.focus(); c?.scrollIntoView({ block: "nearest" }); };
function cardNeighbour(card, key) {
  const cards = [...document.querySelectorAll(".view.active .gtile")].filter((c) => c.offsetParent);
  const i = cards.indexOf(card); if (i < 0) return null;
  if (key === "ArrowRight") return cards[i + 1]; if (key === "ArrowLeft") return cards[i - 1];
  if (key === "Home") return cards[0]; if (key === "End") return cards[cards.length - 1];
  const r = card.getBoundingClientRect(), down = key === "ArrowDown";
  const rows = cards.filter((c) => { const t = c.getBoundingClientRect().top; return down ? t > r.top + 4 : t < r.top - 4; });
  if (!rows.length) return null;
  const rowTop = down ? Math.min(...rows.map((c) => c.getBoundingClientRect().top)) : Math.max(...rows.map((c) => c.getBoundingClientRect().top));
  return rows.filter((c) => Math.abs(c.getBoundingClientRect().top - rowTop) < 4).sort((a, b) => Math.abs(a.getBoundingClientRect().left - r.left) - Math.abs(b.getBoundingClientRect().left - r.left))[0];
}
for (const list of CARD_LISTS) $(list).addEventListener("keydown", (e) => {
  const card = e.target.closest(".gtile"); if (!card || e.target !== card) return;
  if (e.key === "Enter") { e.preventDefault(); showDetail(catalog.games.find((x) => x.id === card.dataset.card)); }
  if (e.key === " ") { e.preventDefault(); if (card.querySelector('[data-cat="pick"]')) { togglePick(card.dataset.card); focusCard(card.dataset.card); } }
  if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) { const n = cardNeighbour(card, e.key); if (n) { e.preventDefault(); focusCard(n.dataset.card); } }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "/" || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector("main > section.view.active")?.dataset.view !== "browse") return;
  e.preventDefault(); $("catSearch").focus();
});
document.querySelectorAll(".pickAdd").forEach((b) => (b.onclick = () => addToLinks([...catSelected], { simple: true })));

$("clean").onclick = async () => {
  const { removed, count } = await window.buddy.clean($("outDir").value.trim());
  status(`Removed ${removed} Mac junk file(s); install.html lists ${count} game(s).`, "ok");
};
$("openHtml").onclick = () => window.buddy.open(`${$("outDir").value.trim()}/install.html`);
$("openFolder").onclick = () => window.buddy.open($("outDir").value.trim());

window.buddy.onLog(log);
// Start-up: a first load that fails (the system busy, a keychain question still open) is tried again a few times, and
// if it still can't load it says so plainly instead of leaving an empty window (2 Dec 2026).
(async function startUp(tries = 0) {
  try { await refresh(); }
  catch (err) {
    if (tries < 4) return setTimeout(() => startUp(tries + 1), 1500);
    return status(`Decomp Buddy couldn't finish starting (${String(err?.message || err).replace(/^.*Error: /, "")}). Quit it and open it again; if this keeps happening, tell us at decompbuddy.com/contact.`, "bad");
  }
  showWhatsNew(false); setTimeout(() => romAutoScan(), 5000); // the rescan waits until the app has settled (looked up then: romscan.js loads after this file)
})();

// ---- What's New: once after an upgrade (every version since the one you had), and any time from the menu.
// Dates are YYYY-MM-DD, read as a local day so the US never sees the day before.
const dayOf = (d) => { const [y, m, n] = d.split("-").map(Number); return new Date(y, m - 1, n).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); };
async function showWhatsNew(all) {
  const list = await window.buddy.whatsNew(appliedLang, all).catch(() => []);
  if (!list.length) return;
  $("whatsNewBody").innerHTML = list.map((v) => `<section class="relnotes" lang="${esc(appliedLang)}"><h3>${esc(`Version ${v.version}`)}${v.date ? ` · ${esc(dayOf(v.date))}` : ""}</h3>${v.html}</section>`).join("")
    + `<p class="sig" translate="no">— Maddie</p>`; // her signature under every update's notes (Maddie, 2 Dec 2026)
  for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = true;
  $("whatsNew").hidden = false; $("whatsNewBody").scrollTop = 0; $("whatsNewClose").focus();
}
function closeWhatsNew() { $("whatsNew").hidden = true; for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = false; window.buddy.whatsNewSeen(); $("whatsNewBtn").focus(); }
$("whatsNewBtn").onclick = () => showWhatsNew(true);
$("whatsNewClose").onclick = closeWhatsNew;
$("whatsNew").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeWhatsNew(); }
  else if (e.key === "Tab") { e.preventDefault(); (document.activeElement === $("whatsNewClose") ? $("whatsNewBody") : $("whatsNewClose")).focus(); }
});

// ---- Phone Link: Settings → Phone, and Install requests from Decomp Buddy Remote.
async function renderPhone() {
  const st = await window.buddy.phoneStatus();
  $("phoneOn").checked = st.enabled; $("phonePair").hidden = !st.enabled;
  if (document.activeElement !== $("phoneName")) $("phoneName").value = st.computer;
  if (st.qr) $("phoneQr").src = st.qr;
  $("phoneInfo").textContent = !st.enabled ? "" : st.running ? `Ready on ${st.computer} (${st.addresses.join(", ") || "no network"}).` : "Couldn't start - another app may be using the connection. Restart Decomp Buddy and try again.";
}
$("phoneName").onchange = async () => { await window.buddy.phoneName($("phoneName").value); renderPhone(); };
$("phoneOn").onchange = async () => { await window.buddy.phoneSet($("phoneOn").checked); renderPhone(); renderPhoneApp(); };

// ---- iPhone App page (menu), and the one pop-up about it on the second start.
// The App Store link once Apple approves Decomp Buddy Remote. Empty: the page says "coming soon" and the pop-up stays off,
// so nobody is shown an app they can't get yet.
const APP_STORE_URL = "";
async function renderPhoneApp() {
  const st = await window.buddy.phoneStatus();
  $("phoneOn2").checked = st.enabled; $("phonePair2").hidden = !st.enabled;
  if (st.qr) $("phoneQr2").src = st.qr;
  $("phoneInfo2").textContent = !st.enabled ? "" : st.running ? `Ready on ${st.computer}. Scan this from the app's Computers tab.` : "Couldn't start - another app may be using the connection. Restart Decomp Buddy and try again.";
  $("phoneStore").hidden = !APP_STORE_URL; $("phoneStoreNote").textContent = APP_STORE_URL ? "Free on the App Store." : "Coming soon to the App Store.";
}
$("phoneOn2").onchange = async () => { await window.buddy.phoneSet($("phoneOn2").checked); renderPhoneApp(); renderPhone(); };
$("phoneStore").onclick = () => { if (APP_STORE_URL) window.buddy.openExternal(APP_STORE_URL); };
document.querySelector('[data-nav="phoneapp"]').addEventListener("click", renderPhoneApp);
function closePhoneAd() { $("phoneAd").hidden = true; for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = false; }
$("phoneAdLater").onclick = closePhoneAd;
$("phoneAdGo").onclick = () => { closePhoneAd(); showView("phoneapp"); renderPhoneApp(); };
$("phoneAd").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closePhoneAd(); }
  else if (e.key === "Tab") { e.preventDefault(); (document.activeElement === $("phoneAdGo") ? $("phoneAdLater") : $("phoneAdGo")).focus(); }
});
// Starts are counted once each; the pop-up shows on the second one only - never on the first, never twice.
(async () => {
  const s = await window.buddy.getSettings(), launches = (s.launches || 0) + 1;
  await window.buddy.setSettings({ launches });
  if (launches !== 2 || !APP_STORE_URL || s.phoneAdShown || s.whatsNewPending) return; // never on top of What's New
  await window.buddy.setSettings({ phoneAdShown: true });
  for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = true;
  $("phoneAd").hidden = false; $("phoneAdGo").focus();
})();
$("phoneForget").onclick = async () => { await window.buddy.phoneForget(); renderPhone(); $("phoneInfo").textContent = "Paired phones were forgotten. Scan the new code to pair again."; };
document.querySelector('nav.side button[data-nav="settings"]')?.addEventListener("click", renderPhone);
// The phone's Install goes through the normal Set Up flow: add, read its install steps, use your game-file library.
// When the links box was empty and every game file was found, it sets up by itself; otherwise it waits for you here.
window.buddy.onPhoneInstall(async ({ id, job }) => {
  const report = (state, message) => window.buddy.phoneJob({ id: job, state, message });
  try {
    if (!catalog.games.length) await loadCatalog({ refresh: false }).catch(() => {});
    const g = catalog.games.find((x) => x.id === id);
    if (!g) return report("failed", "That game isn't in this computer's catalog yet. Open Browse there to refresh it, then try again.");
    const alone = !$("urls").value.trim();
    await addToLinks([id]);
    report("working", `Reading ${g.title}'s install steps on the computer…`);
    await $("analyze").onclick();
    const ok = games.filter((x) => x.ok), ready = () => ok.length && ok.every((x) => x.game_files.every((_, i) => (picks.get(x.id) || {})[i]));
    for (let i = 0; i < 40 && !ready(); i++) await new Promise((r) => setTimeout(r, 250));
    if (!ok.length) return report("failed", "Its install steps couldn't be read on the computer - see Set Up there.");
    if (!alone || !ready()) return report("waiting", "Waiting on the computer: choose the game file in Set Up there, then press Set Up Games.");
    report("working", `Setting up ${g.title}…`);
    lastSetupResults = null; await $("setup").onclick();
    const r = (lastSetupResults || [])[0];
    report(r?.ok ? "done" : "failed", r?.ok ? `${g.title} is ready to play on the computer.` : r?.error || "Set Up didn't finish - see the computer.");
  } catch (err) { report("failed", err.message.replace(/^.*Error: /, "")); }
});
