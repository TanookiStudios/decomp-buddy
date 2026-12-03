// Installed Games additions: Continue Playing, the per-game More panel (launch options,
// disk space, Check Game, save sync), Adopt A Folder, and Save Sync in Settings.
// Shares app.js's globals ($, esc, settings, library, catalog, fmtDate, mb, normTitle, TARGET_LABEL).

// ---- Continue Playing: the game you played last, one button away.
function renderContinue(g) {
  const el = $("continueHero");
  if (!g) { el.innerHTML = ""; return; }
  el.innerHTML = `<div class="hero" data-key="${esc(g.key)}">
    ${g.art ? `<img src="${g.art}" alt="${esc(g.title)} artwork">` : `<div class="nocover" translate="no">${esc(g.title)}</div>`}
    <div style="flex:1"><div class="sub">Continue Playing</div><h2 translate="no">${esc(g.title)}</h2>
      <div class="sub">Last played ${esc(fmtDate(g.lastPlayed))}${playedText(g.playMinutes) ? ` · ${esc(playedText(g.playMinutes))}` : ""}${g.tag ? ` · ${esc(g.tag)}` : ""}</div>
      <div class="row">${playButton(g, `data-hero="play"`)}<button type="button" data-hero="more">More…</button></div></div></div>`;
}
// Play time in plain words (src/thanks.js playedText).
function playedText(minutes) { const m = Math.round(minutes || 0); if (m < 1) return ""; if (m < 60) return m === 1 ? "1 minute played" : `${m} minutes played`; const h = Math.round(m / 60); return h === 1 ? "1 hour played" : `${h} hours played`; }

// ---- Thank The Developer: once per game, after an hour of play (src/thanks.js thankDue). Quiet, never a pop-up.
async function renderThanks(list) {
  const el = $("thankBanner"), g = list.filter((x) => (x.playMinutes || 0) >= 60 && !x.thanked && x.repoUrl && !x.onDevice).sort((a, b) => (b.lastPlayed || "").localeCompare(a.lastPlayed || ""))[0];
  if (!g) { el.hidden = true; return; }
  const [owner, repo] = String(g.repo || "").split("/"), host = hostOfUrl(g.repoUrl);
  const fund = owner ? await window.buddy.gameFunding(owner, repo, host).catch(() => ({ links: [] })) : { links: [] };
  el.innerHTML = `<p style="margin:0 0 4px"><strong translate="no">${esc(g.title)}</strong> · <span>${esc(playedText(g.playMinutes))}</span></p><p style="margin:0 0 8px">The people who made it did it for free, in their spare time. A star on their project page or a kind word goes a long way.</p>
    <div class="row"><button type="button" class="primary" data-thx="star">${host === "github" ? "Star It On GitHub" : "Open Its Project Page"}</button>${fund.links.length ? `<button type="button" data-thx="support">Support Them</button>` : ""}<button type="button" data-thx="later">Not Now</button></div>`;
  el.hidden = false;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-thx]"); if (!b) return;
    if (b.dataset.thx === "star") window.buddy.openExternal(g.repoUrl);
    if (b.dataset.thx === "support") window.buddy.openExternal(fund.links[0].url);
    await window.buddy.gameThanked(g.folder); g.thanked = true; el.hidden = true; // asked once per game, whichever button
  };
}
// ---- Import From Another Launcher (src/main/importers.js): a card on Installed Games once per launcher found, and
// the same buttons in Settings. The games are adopted where they are.
function importResult(r) {
  const n = r.imported.length;
  const head = n ? `Brought over ${n === 1 ? "1 game" : `${n} games`} from ${r.launcher}.` : `No games came over from ${r.launcher}.`;
  return r.skipped.length ? `${head} Skipped: ${r.skipped.map((x) => `${x.name} (${x.why})`).join(", ")}.` : head;
}
async function runImport(key, stateEl, btn) {
  if (btn) btn.disabled = true; stateEl.textContent = "Bringing your games over…"; stateEl.className = "status";
  try { const r = await window.buddy.importRun({ key }); stateEl.textContent = importResult(r); stateEl.className = `status ${r.imported.length ? "ok" : "bad"}`; renderLibrary(); return true; }
  catch (e) { stateEl.textContent = `Couldn't import: ${e.message}`; stateEl.className = "status bad"; return false; }
  finally { if (btn) btn.disabled = false; }
}
let importShown = null; // the card stays put (with its result) until Done, even as the Library re-renders
async function renderImport() {
  const found = await window.buddy.importFind().catch(() => []);
  $("importButtons").innerHTML = found.map((f) => `<button type="button" data-imp="${esc(f.key)}">Import From ${esc(f.launcher)} (${f.count})</button>`).join(" ");
  $("importButtons").onclick = (e) => { const b = e.target.closest("[data-imp]"); if (b) runImport(b.dataset.imp, $("importState"), b); };
  const el = $("importBanner");
  if (importShown) return;
  const f = found.find((x) => !x.asked); if (!f) { el.hidden = true; return; }
  importShown = f.key;
  el.innerHTML = `<p style="margin:0 0 4px"><strong>Found ${f.count === 1 ? "1 game" : `${f.count} games`} in ${esc(f.launcher)}</strong></p><p style="margin:0 0 8px">Bring them into Decomp Buddy? They stay where they are, with your play time, favorites and version, and ${esc(f.launcher)} can still open them.</p>
    <div class="row"><button type="button" class="primary" data-ib="go">Bring Them Over</button><button type="button" data-ib="no">Not Now</button><span class="status" id="importBannerState" style="flex:1" role="status" aria-live="polite"></span></div>`;
  el.hidden = false;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-ib]"); if (!b) return;
    if (b.dataset.ib === "go") { if (await runImport(f.key, $("importBannerState"), b)) { b.remove(); el.querySelector('[data-ib="no"]').textContent = "Done"; el.querySelector('[data-ib="no"]').dataset.ib = "done"; } return; }
    if (b.dataset.ib === "no") await window.buddy.importNotNow({ key: f.key });
    el.hidden = true; importShown = null; // "Not Now" is remembered; "Done" after an import (that's remembered too)
  };
}
$("importPick").onclick = async () => {
  const st = $("importState");
  try { const r = await window.buddy.importPick(); if (!r) return; st.textContent = importResult(r); st.className = `status ${r.imported.length ? "ok" : "bad"}`; renderLibrary(); }
  catch (e) { st.textContent = e.message; st.className = "status bad"; }
};
$("continueHero").onclick = async (e) => {
  const b = e.target.closest("[data-hero]"); if (!b) return;
  const g = library.find((x) => x.key === b.closest(".hero").dataset.key); if (!g) return;
  try {
    if (b.dataset.hero === "play") { const r = await window.buddy.gamePlay(g.folder); $("libStatus").textContent = r.howTo ? "Opened the steps for putting it on your console." : `Launched ${r.exe.split(/[\\/]/).pop()}.`; $("libStatus").className = "status ok"; }
    else await openMore(g);
  } catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); $("libStatus").className = "status bad"; }
};

// Play, Play With Wine (a Windows copy on a Mac, experimental), or a disabled button that says why.
function playButton(g, attr) {
  if (g.onConsole) return `<button class="primary" type="button" ${attr} title="Opens the steps for copying it to your ${esc(g.consoleLabel || "console")}">How To Install</button>`;
  if (g.onDevice) return `<button class="primary" type="button" ${attr} ${g.deviceReady && g.packageId ? "" : "disabled"} title="${!g.device ? "Install it from Phones And Headsets first" : !g.deviceReady ? `Plug in ${esc(g.device.model || "the device")} to start it` : !g.packageId ? "Start it on the device - Decomp Buddy doesn't know its app name" : `Starts it on ${esc(g.device.model || "the device")}`}">Launch</button>`;
  if (g.runsHere) return `<button class="primary" type="button" ${attr} ${g.exe ? "" : "disabled"} title="${g.exe ? "" : g.canBuild ? "Build it first: More… → Build Here" : "No program to start was found in its folder - Go To Folder to look"}">Play Game</button>`;
  if (g.canWine && g.wineReady && g.exe) return `<button class="primary" type="button" ${attr} title="${g.compatName === "Proton" ? "Runs the Windows version through Proton, the way Steam plays Windows games." : "Experimental: runs the Windows version through Wine. DirectX 9/11 and OpenGL games often work; Vulkan and DirectX 12 ones usually don't."}">Play With ${esc(g.compatName || "Wine")}</button>`;
  if (g.canWine && settings.platform === "linux") return `<button class="primary" type="button" ${attr} disabled title="This is the Windows version. Install Proton in Steam (search your Library for Proton) or install Wine to play it here.">Play</button>`;
  if (g.canWine) return `<button class="primary" type="button" ${attr} disabled title="This is the Windows version. Set up Wine in Settings → Windows Games On This Mac to try it here, or transfer it to a PC.">Play</button>`;
  return `<button class="primary" type="button" ${attr} disabled title="Built for ${esc(TARGET_LABEL[g.target] || g.target)} - transfer it">Play</button>`;
}

// ---- The More panel
let moreGame = null;
async function openMore(g) {
  moreGame = g; $("gamePanel").hidden = false; $("gamePanelTitle").textContent = `More - ${g.title}`; panelState("");
  $("gamePanelBody").innerHTML = `
    <div class="more-sec"><h4>Launch Options</h4>
      <p class="sub">Extra words added after the program's name every time you press Play (and in Steam, if you add it there). The project's README lists what it accepts.</p>
      <div class="row"><input id="moreArgs" type="text" value="${esc(g.launchArgs || "")}" placeholder="for example: --fullscreen" aria-label="Launch options" spellcheck="false"><button id="moreArgsSave" type="button">Save</button></div></div>
    <div class="more-sec"><h4>Play Without Internet</h4>
      <label class="check"><input id="moreOffline" type="checkbox" aria-describedby="moreOfflineWhy"> Play Without Internet</label>
      <p class="sub" id="moreOfflineWhy">Fences this game off from the internet every time you press Play, so it can't send or fetch anything. Playing on your own is unaffected; online play and update checks inside the game stop working.</p></div>
    <div class="more-sec"><h4>Disk Space</h4><div id="moreUsage"><p class="sub">Measuring…</p></div></div>
    <div class="more-sec" id="moreDoctor"><h4>${DOCTOR_EMBLEM}Install Doctor</h4><p class="sub">Won't start? This checks the usual reasons: files that went missing, the wrong game file, a program that isn't allowed to run, missing Windows parts, and what the game printed last time. Every fix is a button - nothing changes until you press it.</p>
      <div class="row"><button id="moreCheck" type="button">Check Now</button><button id="moreCrash" type="button">Collect Crash Report</button></div><div id="moreCheckOut"></div></div>
    <div class="more-sec"><h4>Save Sync</h4><div id="moreSync"></div></div>
    ${g.canWine && settings.platform === "linux" ? `<div class="more-sec"><h4>Runs With</h4><p class="sub">The Proton (or Wine) this Windows version starts with. If a game won't start, another Proton often fixes it.</p>
      <div class="row"><select id="moreRunner" aria-label="Proton or Wine for this game"><option value="">Newest Proton (recommended)</option></select></div></div>` : ""}
    ${catalogOf(g) ? `<div class="more-sec"><h4>How Did It Run?</h4><p class="sub">Tell other players how it went on your computer. They see your answer on the game's page, with your computer and note if you include them - never who you are.</p>
      <div class="row" role="group" aria-label="How did it run?">${[["runs", "Plays Great"], ["issues", "Has Problems"], ["no", "Won't Run"]].map(([v, l]) => `<button type="button" class="small" data-rep="${v}" aria-pressed="${reports.mine[catalogOf(g).id.toLowerCase()]?.verdict === v}">${l}</button>`).join("")}</div>
      <p class="sub"><button type="button" class="small" id="moreBroken">Report Broken Download</button> <span id="moreRepState" role="status" aria-live="polite"></span></p></div>` : ""}
    <div class="more-sec"><h4>Updates</h4>
      <label for="moreAuto">Install Updates By Themselves</label>
      <select id="moreAuto" style="width:auto"><option value="">Use My Setting (${settings.autoUpdateAll ? "On" : "Off"})</option><option value="on">On For This Game</option><option value="off">Off For This Game</option></select>
      ${g.skipTag ? `<p class="sub">You're skipping version ${esc(g.skipTag)}. <button id="moreUnskip" type="button" class="small">Stop Skipping</button></p>` : libUpdate(g) ? `<p class="sub">A newer version is ready. <button id="moreSkip" type="button" class="small">Skip This Version</button></p>` : ""}
      <button id="morePick" type="button">Pick A Version…</button><div id="moreVersions"></div></div>
    <div class="more-sec"><h4>Name And Tags</h4>
      <label for="moreName">Name</label><input id="moreName" type="text" value="${esc(g.title === g.originalTitle ? "" : g.title)}" placeholder="${esc(g.originalTitle)}" maxlength="120">
      <label for="moreTags">Tags</label><input id="moreTags" type="text" value="${esc(g.tags.join(", "))}" placeholder="for example: Favorites, Couch, Finished" spellcheck="false">
      <p class="sub">Separate tags with commas. They show as filters above your shelves.</p>
      <label class="row" style="gap:6px"><input id="moreHidden" type="checkbox" ${g.hidden ? "checked" : ""}> Hide this game from Installed Games</label>
      <div class="row"><button id="moreUserSave" type="button">Save</button></div></div>
    <div class="more-sec"><h4>Desktop Shortcut</h4><p class="sub">Puts an icon on your desktop (or the Shortcut Folder you picked in Settings) that starts this game${g.runsHere ? "" : " (through Decomp Buddy, which starts it with Wine)"}.</p>
      <button id="moreShortcut" type="button">Add To Desktop</button></div>
    <div class="more-sec"><h4>Move To Another Folder</h4><p class="sub">Moves this game's whole folder, saves inside it included, to a folder you pick, even on another drive. It stays in Installed Games. A desktop or Steam shortcut you made before still points to the old place, so make it again after.</p>
      <button id="moreMove" type="button">Move To Another Folder…</button></div>
    <div class="more-sec"><h4>Uninstall Game</h4><p class="sub">Moves this game's folder, and any saves inside it, to the Trash. You can still get it back from there. You choose whether your game files go with it or move out safely.</p>
      <div class="row"><button id="moreRemove" type="button" class="danger">Uninstall Game…</button></div></div>`;
  if ($("moreRunner")) {
    window.buddy.compatRunners().then((rs) => { $("moreRunner").insertAdjacentHTML("beforeend", rs.map((r) => `<option value="${esc(r.id)}" ${r.id === g.runner ? "selected" : ""}>${esc(r.label)}</option>`).join("")); });
    $("moreRunner").onchange = async () => { await window.buddy.compatSetRunner(g.folder, $("moreRunner").value); g.runner = $("moreRunner").value || null; panelState("Saved. It's used the next time you press Play.", "ok"); };
  }
  if (catalogOf(g)) {
    const id = catalogOf(g).id.toLowerCase();
    const send = async (verdict, reason) => {
      try {
        const r = await window.buddy.reportSend(id, verdict, reason, g.tag); await loadReports();
        $("gamePanelBody").querySelectorAll("[data-rep]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.rep === verdict)));
        $("moreRepState").textContent = verdict === null ? "Report taken back." : "Thanks!";
      } catch (err) { $("moreRepState").textContent = err.message.replace(/^.*Error: /, ""); }
    };
    // Pressing the one that's on takes the report back; any other opens the report card (a note, and what's sent with it).
    $("gamePanelBody").querySelectorAll("[data-rep]").forEach((b) => (b.onclick = () => (b.getAttribute("aria-pressed") === "true" ? send(null, null) : askHowItRan(g, { preset: b.dataset.rep }))));
    $("moreBroken").onclick = () => send("no", "download");
  }
  $("moreAuto").value = g.autoUpdate === true ? "on" : g.autoUpdate === false ? "off" : "";
  $("moreAuto").onchange = async () => { await window.buddy.gameSetUser(g.folder, { autoUpdate: { on: true, off: false }[$("moreAuto").value] ?? null }); g.autoUpdate = { on: true, off: false }[$("moreAuto").value] ?? null; panelState("Saved.", "ok"); };
  const curVer = () => versionFor(catalogOf(g), g.target || "windows");
  $("moreSkip")?.addEventListener("click", async () => { await window.buddy.gameSetUser(g.folder, { skipTag: curVer() }); await renderLibrary(); openMore(library.find((x) => x.key === g.key) || g); });
  $("moreUnskip")?.addEventListener("click", async () => { await window.buddy.gameSetUser(g.folder, { skipTag: null }); await renderLibrary(); openMore(library.find((x) => x.key === g.key) || g); });
  $("morePick").onclick = async () => {
    $("morePick").disabled = true; $("moreVersions").innerHTML = `<p class="sub">Reading the project's releases…</p>`;
    try {
      const rs = await window.buddy.gameReleases(g.folder);
      $("moreVersions").innerHTML = `<p class="sub">Older versions weren't scanned by Decomp Buddy. Your saves are backed up before the switch.</p><div class="srcList">${rs.slice(0, 30).map((r) => `<div class="srcRow"><span></span><div><div class="lab">${esc(r.tag)}${r.current ? " (installed)" : ""}${r.prerelease ? " · pre-release" : ""}</div><div class="u">${esc(fmtDate(r.publishedAt))}</div></div>${r.current ? "" : `<button type="button" class="small" data-ver="${esc(r.tag)}">Install This Version</button>`}</div>`).join("")}</div>`;
    } catch (err) { $("moreVersions").innerHTML = `<p class="sub">${esc(err.message.replace(/^.*Error: /, ""))}</p>`; }
    $("morePick").disabled = false;
  };
  $("moreVersions").onclick = async (e) => {
    const b = e.target.closest("[data-ver]"); if (!b) return;
    $("moreVersions").querySelectorAll("button").forEach((x) => (x.disabled = true)); panelState(`Installing ${b.dataset.ver}…`);
    try { const r = await window.buddy.gameInstallVersion(g.folder, b.dataset.ver); panelState(`${r.tag} is installed.`, "ok"); await renderLibrary(); }
    catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); $("moreVersions").querySelectorAll("button").forEach((x) => (x.disabled = false)); }
  };
  $("moreUserSave").onclick = async () => {
    try {
      await window.buddy.gameSetUser(g.folder, { displayName: $("moreName").value, tags: $("moreTags").value.split(","), hidden: $("moreHidden").checked });
      panelState("Saved.", "ok"); await renderLibrary(); moreGame = library.find((x) => x.key === g.key) || g;
    } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
  };
  $("moreMove").onclick = async () => {
    $("moreMove").disabled = true; panelState("Moving…");
    try { const r = await window.buddy.gameMove(g.folder); if (!r) { panelState(""); return; } panelState(`Moved to ${r.to}.${r.steam ? " Add it to Steam again from Installed Games so Steam finds the new place." : ""}`, "ok"); g.folder = r.to; await refresh(); }
    catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } finally { $("moreMove").disabled = false; }
  };
  $("moreShortcut").onclick = async () => { try { const r = await window.buddy.gameShortcut(g.folder); panelState(`Shortcut added: ${r.file.split(/[\\/]/).pop()}`, "ok"); } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } };
  $("moreRemove").onclick = () => openUninstall(g); // the same Uninstall Game questions as the tile
  $("moreArgsSave").onclick = async () => { try { await window.buddy.gameSetOptions(g.folder, $("moreArgs").value); g.launchArgs = $("moreArgs").value.trim(); panelState("Launch options saved.", "ok"); } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } };
  $("moreCheck").onclick = () => runCheck(g);
  renderOffline(g);
  $("moreCrash").onclick = async () => { $("moreCrash").disabled = true; try { const r = await window.buddy.bugBundle(g.folder); panelState(`Saved ${r.name} in your Downloads folder and opened the folder. It has the game's last launch logs and your computer's details, with your name taken out of every path. Attach it when you report a problem.`, "ok"); } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } finally { $("moreCrash").disabled = false; } };
  renderUsage(g); renderMoreSync(g);
  $("gamePanel").scrollIntoView({ block: "nearest" });
}
// Copy To SD Card (src/sdcard.js): pick the card, then the game goes into the folders its console expects.
async function openSdCard(g) {
  moreGame = g; $("gamePanel").hidden = false; $("gamePanelTitle").textContent = `Copy To SD Card - ${g.title}`; panelState("");
  $("gamePanelBody").innerHTML = `<div class="more-sec"><p class="sub">Put the ${esc(g.consoleLabel)}'s SD card in this computer, then choose it below. The game goes into the folders the ${esc(g.consoleLabel)} looks in, with its steps file beside it. Nothing on the card is deleted.</p>
    <div id="sdDrives" class="srcList" role="group" aria-label="SD cards and USB drives"><p class="sub">Looking for SD cards…</p></div>
    <div class="row"><button id="sdRefresh" type="button">Look Again</button></div></div>`;
  const list = async () => {
    const drives = await window.buddy.sdDrives().catch(() => []);
    $("sdDrives").innerHTML = drives.length ? drives.map((d) => `<div class="srcRow"><span></span><div class="lab" translate="no">${esc(d.label)}</div><span class="sub">${d.free === null ? "" : `${fmtSize(d.free)} free`}</span><button type="button" class="small" data-sd="${esc(d.path)}" aria-label="Copy to ${esc(d.label)}">Copy Here</button></div>`).join("")
      : `<p class="sub">No SD card or USB drive found. Put the card in (an adapter is fine), wait a few seconds, then press Look Again.</p>`;
  };
  $("sdRefresh").onclick = list;
  $("sdDrives").onclick = async (e) => {
    const b = e.target.closest("[data-sd]"); if (!b) return;
    $("sdDrives").querySelectorAll("button").forEach((x) => (x.disabled = true)); panelState("Copying… leave the card in until this says it's done.");
    try { const r = await window.buddy.sdCopy(g.folder, b.dataset.sd); panelState(`Done: copied to ${r.dest}${r.skipped ? ` (${r.skipped} file(s) were already there)` : ""}. Eject the card before you take it out.`, "ok"); }
    catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
    finally { $("sdDrives").querySelectorAll("button").forEach((x) => (x.disabled = false)); }
  };
  await list();
  $("gamePanel").scrollIntoView({ block: "nearest" });
}
window.buddy.onSdProgress?.(({ done, total }) => { if (total > 1) panelState(`Copying… ${done} of ${total} files. Leave the card in until this says it's done.`); });
// Sandbox Mode (src/sandbox.js): shown off and disabled, with the reason, where this computer can't do it.
async function renderOffline(g) {
  const st = await window.buddy.offlineStatus(g.folder).catch((err) => ({ tool: null, why: err.message.replace(/^.*Error: /, "") }));
  const box = $("moreOffline"); if (!box) return;
  // Not possible here: it still answers a press, with the reason, instead of sitting there greyed out.
  box.checked = !!st.on; box.setAttribute("aria-disabled", String(!st.tool)); box.style.opacity = st.tool ? "" : ".5";
  if (!st.tool) { $("moreOfflineWhy").textContent = `Not available here: ${st.why}`; box.onchange = () => { box.checked = false; panelState(`Play Without Internet isn't available here: ${st.why}`, "bad"); }; return; }
  else if (st.platform === "win32") $("moreOfflineWhy").textContent += " Windows asks for permission when you turn it on or off (it adds a firewall rule for this game).";
  box.onchange = async () => {
    box.disabled = true;
    try { const r = await window.buddy.gameOffline(g.folder, box.checked); panelState(r.on ? "This game plays without internet from now on." : "This game has internet again.", "ok"); }
    catch (err) { box.checked = !box.checked; panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
    finally { box.disabled = false; }
  };
}
async function renderUsage(g) {
  try {
    const u = await window.buddy.gameUsage(g.folder);
    $("moreUsage").innerHTML = `<p class="sub">This game takes ${fmtSize(u.total)}${u.parts.versions ? ` · old versions ${fmtSize(u.parts.versions)}` : ""}${u.parts.saveBackups ? ` · save backups ${fmtSize(u.parts.saveBackups)}` : ""}${u.parts.mods ? ` · mods ${fmtSize(u.parts.mods)}` : ""}.</p>`
      + (u.reclaim.length ? `<div class="srcList">${u.reclaim.map((r) => `<label class="srcRow"><input type="checkbox" data-reclaim="${r.kind}" checked aria-label="${esc(r.label)}"><div><div class="lab">${esc(r.label)}</div><div class="u">${esc(r.why)}</div></div><span class="sub">${fmtSize(r.bytes)}</span></label>`).join("")}</div>
        <div class="row" style="margin-top:6px"><span class="sub" style="flex:1">Ticked items go to the Trash, so you can still get them back.</span><button id="moreReclaim" type="button">Free Up Space</button></div>`
      : `<p class="sub">Nothing to clear - no old versions, spare save backups or leftover downloads.</p>`);
    $("moreReclaim")?.addEventListener("click", async () => {
      const kinds = [...$("moreUsage").querySelectorAll("[data-reclaim]:checked")].map((c) => c.dataset.reclaim);
      if (!kinds.length) return;
      try { const r = await window.buddy.gameReclaim(g.folder, kinds); panelState(`Moved ${fmtSize(r.freed)} to the Trash${r.failed.length ? ` (some couldn't move: ${r.failed.join("; ")})` : ""}.`, r.failed.length ? "bad" : "ok"); renderUsage(g); }
      catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
    });
  } catch (err) { $("moreUsage").innerHTML = `<p class="sub">${esc(err.message.replace(/^.*Error: /, ""))}</p>`; }
}
const CHECK_ICON = { match: "✓", mismatch: "✗", missing: "✗", unverified: "?" };
// What the end of its launch log points at (src/doctor.js logHint).
const HINT_TEXT = {
  runtime: "✗ From what it printed: it's missing a Windows part it needs (a .dll file). Fix Windows Runtimes usually fixes this.",
  graphics: "✗ From what it printed: it couldn't start its graphics. Updating your graphics driver usually fixes this; an older graphics card may not be able to run it at all.",
  permission: "✗ From what it printed: something stopped it from opening a file. If the game is in a protected folder, move it somewhere in your home folder.",
  libs: "✗ From what it printed: Linux is missing a part it needs (a .so file). Updating your system or installing the game's Flatpak or AppImage version usually fixes this.",
  gamefile: "✗ From what it printed: it couldn't find or read your game file. The list above shows whether your game file is there and is the right one.",
};
// A white cross on a teal circle: the Install Doctor's emblem (not the red-on-white one, which is protected).
const DOCTOR_EMBLEM = `<svg class="emblem" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" fill="#1f8a70"/><path d="M10 5h4v5h5v4h-5v5h-4v-5H5v-4h5z" fill="#fff"/></svg>`;
async function runCheck(g) {
  $("moreCheck").disabled = true; $("moreCheckOut").innerHTML = `<p class="sub">Checking… large game files take a moment.</p>`;
  try {
    const r = await window.buddy.gameCheck(g.folder);
    const rows = [
      r.exe ? `<li>✓ Program found: ${esc(r.exe)}</li>` : `<li>✗ No program found in the folder - run Update to put it back.</li>`,
      r.missingFiles.length ? `<li>✗ ${r.missingFiles.length} file(s) from the release are gone: ${esc(r.missingFiles.slice(0, 6).join(", "))}${r.missingFiles.length > 6 ? "…" : ""}. Update puts them back.</li>` : r.adopted && !r.tag ? `<li>? This folder was adopted, so there's no list of release files to check yet - Update once and Check can do it.</li>` : `<li>✓ Every file from the release is still there.</li>`,
      ...r.placed.map((p) => `<li>${CHECK_ICON[p.status] || "?"} ${esc(p.label)}: ${esc(p.summary)}</li>`),
      ...r.needed.map((n) => `<li>✗ Still needed: ${esc(n)}</li>`),
      ...(r.runtimes ? [r.runtimes.missing.length ? `<li>✗ Windows is missing: ${esc(r.runtimes.missing.map((x) => x.label).join(", "))} - use Fix Windows Runtimes below.</li>` : `<li>✓ Windows runtimes are installed.</li>`] : []),
      r.cantRun && `<li>✗ The program isn't allowed to run on this computer. Let It Run below fixes that.</li>`,
      r.quarantined && (r.scanned ? `<li>✗ Your Mac is blocking it because it came from the internet. Its download passed Decomp Buddy's malware scan, so Unblock On This Mac below is offered.</li>`
        : `<li>✗ Your Mac is blocking it because it came from the internet. Decomp Buddy didn't scan this download, so it won't lift the block for you. If you trust it: System Settings › Privacy & Security › Open Anyway.</li>`),
      r.hint && HINT_TEXT[r.hint.kind] && !(r.hint.kind === "libs" && r.linuxParts) && `<li>${esc(HINT_TEXT[r.hint.kind])}</li>`,
      r.linuxParts && `<li>✗ Linux is missing parts this game needs: ${esc(r.linuxParts.libs.join(", "))}. ${r.linuxParts.readOnly ? `${esc(r.linuxParts.name)} doesn't let you add system parts, so this build can't run here as it is. Try the game's Flatpak or AppImage if it has one, or ask the developer for a build that brings its own parts.`
        : r.linuxParts.command ? "Copy the command below, paste it into a terminal and press Enter. It asks for your password, then installs them." + (r.linuxParts.unknown?.length ? ` <span>No package found for ${esc(r.linuxParts.unknown.join(", "))} on this Linux: search your software center for it.</span>` : "") : "Decomp Buddy doesn't know the package names for your Linux. Search your software center for the names above."}</li>`,
    ].filter(Boolean);
    const fixes = [r.runtimes?.missing?.length && `<button id="moreFixRt" type="button">Fix Windows Runtimes</button>`, r.cantRun && `<button id="moreFixRun" type="button">Let It Run</button>`, r.quarantined && r.scanned && `<button id="moreFixMac" type="button">Unblock On This Mac</button>`, r.logPath && `<button id="moreLog" type="button">Open The Full Log</button>`, r.logPath && `<button id="moreReport" type="button">Report It To The Developer</button>`].filter(Boolean);
    $("moreCheckOut").innerHTML = `<ul class="sub" style="margin:8px 0 0 18px">${rows.join("")}</ul>${r.linuxParts?.command ? `<div class="row"><code id="morePartsCmd" translate="no">${esc(r.linuxParts.command)}</code><button id="morePartsCopy" type="button">Copy</button></div>` : ""}${r.tail ? `<pre class="logTail" aria-label="The last lines the game printed">${esc(r.tail)}</pre>` : ""}${fixes.length ? `<div class="row">${fixes.join("")}</div>` : ""}`;
    $("moreFixRt")?.addEventListener("click", () => fixRuntimes());
    for (const [id, what] of [["moreFixRun", "run"], ["moreFixMac", "letrun"]]) $(id)?.addEventListener("click", async () => { try { await window.buddy.doctorFix(g.folder, what); panelState("Fixed. Try Play again.", "ok"); runCheck(g); } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } });
    $("moreLog")?.addEventListener("click", () => window.buddy.open(r.logPath));
    $("morePartsCopy")?.addEventListener("click", async () => { try { await navigator.clipboard.writeText(r.linuxParts.command); panelState("Copied. Paste it into a terminal and press Enter.", "ok"); } catch { panelState("Couldn't copy. Select the command and copy it yourself.", "bad"); } });
    // Opens the project's new-issue page in the browser, filled in; the player reads it and sends it themselves.
    $("moreReport")?.addEventListener("click", async () => { try { await reportBug(g.folder); panelState("Opened the project's page in your browser, and the crash report's folder. Drag the crash report into the page, read it over, then submit it there.", "ok"); } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } });
    panelState(r.problems ? `${r.problems} problem(s) found.` : "All good.", r.problems ? "bad" : "ok");
  } catch (err) { $("moreCheckOut").innerHTML = ""; panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
  finally { $("moreCheck").disabled = false; }
}
// Report It To The Developer: the crash report zip first (shown in its folder), then the project's new-issue page saying
// which file to attach. A crash report that can't be made doesn't stop the report.
async function reportBug(folder, exit) {
  const zip = await window.buddy.bugBundle(folder).catch(() => null);
  window.buddy.openExternal(await window.buddy.bugUrl(folder, exit, zip?.name));
}
async function fixRuntimes() {
  panelState("Installing the missing Windows runtimes - Windows may ask for permission…");
  try { const r = await window.buddy.runtimesFix(moreGame?.folder); panelState(r.installed.length ? `Installed ${r.installed.join(", ")}.${r.failed.length ? ` Couldn't install: ${r.failed.join(", ")}.` : ""}` : "Nothing needed installing.", r.failed.length ? "bad" : "ok"); }
  catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
}
async function renderMoreSync(g) {
  const st = await window.buddy.syncStatus();
  if (!st.dir) { $("moreSync").innerHTML = `<p class="sub">Off. Turn it on in Settings → Save Sync to keep this game's saves in step with your other computers.</p>`; return; }
  if (!g.runsHere) { $("moreSync").innerHTML = `<p class="sub">This copy is for another computer - sync its saves from the one that plays it.</p>`; return; }
  const list = await window.buddy.syncList(g.folder).catch(() => []);
  $("moreSync").innerHTML = `<p class="sub">Syncing through ${esc(st.dir)} as ${esc(st.machine)}. Saves go up automatically when the game closes.</p>
    <div class="srcList">${list.length ? list.map((c) => `<div class="srcRow"><span></span><div><div class="lab">${esc(c.machine)}</div><div class="u">${esc(c.at ? fmtDate(c.at) + " " + c.at.slice(11, 16) : c.name)}</div></div>${c.machine === st.machine ? `<span class="sub">this computer</span>` : `<button class="small" type="button" data-pull="${esc(c.file)}">Use This Save</button>`}</div>`).join("") : `<p class="sub">Nothing synced for this game yet.</p>`}</div>
    <div class="row" style="margin-top:6px"><span style="flex:1"></span><button id="moreSyncNow" type="button">Sync Now</button></div>`;
  $("moreSyncNow").onclick = async () => { try { const r = await window.buddy.syncPush(g.folder); panelState(`Saves synced (${r.file}).`, "ok"); renderMoreSync(g); } catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); } };
  $("moreSync").querySelectorAll("[data-pull]").forEach((b) => (b.onclick = () => pullSave(g.folder, b.dataset.pull, () => renderMoreSync(g))));
}
async function pullSave(folder, file, after) {
  if (!confirm("Replace this computer's saves with the synced one? The saves here now are backed up first (Saves → Restore brings them back).")) return;
  try { await window.buddy.syncPull(folder, file); $("libStatus").textContent = "Save restored from your sync folder."; $("libStatus").className = "status ok"; }
  catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); $("libStatus").className = "status bad"; }
  after?.();
}

// ---- Newer saves waiting from another computer
async function renderSyncBanner() {
  const list = await window.buddy.syncCheck().catch(() => []);
  $("syncBanner").hidden = !list.length;
  $("syncBanner").innerHTML = list.length ? `<strong>Newer Saves From Another Computer</strong><div class="srcList" style="margin-top:6px">${list.map((x) => `<div class="srcRow"><span></span><div><div class="lab" translate="no">${esc(x.title)}</div><div class="u">from ${esc(x.machine)}, ${esc(fmtDate(x.at))}</div></div><button class="small primary" type="button" data-bpull="${esc(x.file)}" data-folder="${esc(x.folder)}">Use It</button></div>`).join("")}</div>` : "";
  $("syncBanner").querySelectorAll("[data-bpull]").forEach((b) => (b.onclick = () => pullSave(b.dataset.folder, b.dataset.bpull, renderSyncBanner)));
}

// ---- Adopt A Folder: a game you set up by hand becomes a Library game.
$("libAdopt").onclick = async () => {
  try {
    const r = await window.buddy.gameAdoptPick(); if (!r) return;
    if (!catalog.games.length) await loadCatalog({ refresh: false }).catch(() => {});
    $("gamePanel").hidden = false; $("gamePanelTitle").textContent = "Adopt A Folder"; panelState("");
    const opts = (list) => list.map((x) => `<option value="${esc(x.id)}">${esc(x.title)} - ${esc(x.console || "")} (${esc(x.repo)})</option>`).join("");
    $("gamePanelBody").innerHTML = `<p class="sub">${esc(r.folder)}</p>
      <div class="cfgrow"><label for="adoptGame">Which Game Is This?</label><select id="adoptGame">${r.guesses.length ? opts(r.guesses) : ""}<option value="">Search the catalog…</option></select></div>
      <div class="cfgrow" id="adoptSearchRow" ${r.guesses.length ? "hidden" : ""}><label for="adoptSearch">Search</label><input id="adoptSearch" type="text" placeholder="Game or project name" spellcheck="false"></div>
      <div class="cfgrow"><label for="adoptTarget">Built For</label><select id="adoptTarget">${Object.entries(TARGET_LABEL).map(([k, v]) => `<option value="${k}" ${k === (r.target || "windows") ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
      <p class="sub">${r.target ? "Worked out from the files in the folder." : "Couldn't tell from the files - pick the right one."} Nothing in the folder is moved or changed; Decomp Buddy only adds its small decomp-buddy.json note.</p>
      <button id="adoptGo" class="primary" type="button">Adopt</button>`;
    $("adoptGame").onchange = () => { $("adoptSearchRow").hidden = !!$("adoptGame").value; if (!$("adoptGame").value) $("adoptSearch").focus(); };
    $("adoptSearch").oninput = () => {
      const q = normTitle($("adoptSearch").value); if (q.length < 2) return;
      const hits = catalog.games.filter((g) => g.owner && normTitle(`${g.title}${g.project || ""}${g.repo}`).includes(q)).slice(0, 20).map((g) => ({ id: g.id, title: g.title, console: g.console, repo: `${g.owner}/${g.repo}` }));
      $("adoptGame").innerHTML = opts(hits) + `<option value="">Search the catalog…</option>`;
    };
    $("adoptGo").onclick = async () => {
      const gameId = $("adoptGame").value; if (!gameId) { panelState("Pick the game this folder holds.", "bad"); return; }
      try { const a = await window.buddy.gameAdopt({ folder: r.folder, gameId, target: $("adoptTarget").value }); panelState(`Adopted as ${a.title}. It's on your shelf now - Update brings it to the latest release.`, "ok"); renderLibrary(); }
      catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
    };
  } catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); $("libStatus").className = "status bad"; }
};

// ---- Settings → Save Sync
async function renderSyncSettings() {
  const st = await window.buddy.syncStatus();
  $("syncState").textContent = st.dir ? `On: ${st.dir} (this computer is ${st.machine}).` : st.candidates.length ? "Off. Pick your cloud drive or NAS, or choose another folder:" : "Off. No cloud drive or NAS found on this computer - choose any synced folder, or a folder on your NAS.";
  $("syncOff").hidden = !st.dir;
  $("syncPicks").innerHTML = st.dir ? "" : st.candidates.map((c) => `<button type="button" data-syncdir="${esc(c.path)}" title="${esc(c.path)}">${esc(c.label)}</button>`).join("");
  $("syncPicks").querySelectorAll("[data-syncdir]").forEach((b) => (b.onclick = async () => { await window.buddy.syncSet({ dir: b.dataset.syncdir }); renderSyncSettings(); }));
}
$("syncChoose").onclick = async () => { await window.buddy.syncSet({ choose: true }); renderSyncSettings(); };
$("syncOff").onclick = async () => { await window.buddy.syncSet({ off: true }); renderSyncSettings(); };
document.querySelector('nav.side button[data-nav="settings"]')?.addEventListener("click", renderSyncSettings);

// The first time a game saves (and Save Sync is off): ask, once, whether to keep saves on every computer.
// Uses the How Did It Run card's spot, after that card closes.
async function savesFound({ folder, title }) {
  if (settings.syncAsked) return;
  const el = $("ranAsk"); if (!el.hidden) { setTimeout(() => savesFound({ folder, title }), 1500); return; }
  const st = await window.buddy.syncStatus(); if (st.dir) return;
  const pick = st.candidates[0];
  el.innerHTML = `<h3 id="ranTitle">Keep Your Saves On All Your Computers?</h3>
    <p style="margin:0"><strong translate="no">${esc(title)}</strong> <span>just saved.</span></p>
    <p class="sub" style="margin:0">${pick ? `<span>Decomp Buddy can copy your saves to</span> <span translate="no">${esc(pick.label)}</span> <span>every time you close a game, and offer the newest one on your other computers.</span>` : "Decomp Buddy can copy your saves to a folder your cloud drive syncs every time you close a game, and offer the newest one on your other computers."} <span>Nothing goes anywhere else.</span></p>
    <div class="row">${pick ? `<button type="button" class="primary" id="syncAskYes"><span>Yes, Use</span> <span translate="no">${esc(pick.label)}</span></button>` : ""}<button type="button" id="syncAskChoose" ${pick ? "" : `class="primary"`}>Choose A Folder</button><button type="button" id="syncAskNo">No Thanks</button></div>
    <p class="sub" id="syncAskState" role="status" aria-live="polite"></p>`;
  const done = (msg) => { settings.syncAsked = true; window.buddy.setSettings({ syncAsked: true }); $("syncAskState").textContent = msg; el.querySelectorAll("button").forEach((b) => (b.disabled = true)); setTimeout(() => { el.hidden = true; el.innerHTML = ""; }, 4000); };
  const turnOn = async (x) => {
    const dir = await window.buddy.syncSet(x); if (!dir) return;
    const where = st.candidates.find((c) => c.path === dir)?.label || dir;
    try { await window.buddy.syncPush(folder); done(`Done. Your saves are in ${where}. Turn this off any time in Settings → Save Sync.`); }
    catch (err) { done(`Save Sync is on. ${err.message.replace(/^.*Error: /, "")}`); }
  };
  if ($("syncAskYes")) $("syncAskYes").onclick = () => turnOn({ dir: pick.path });
  $("syncAskChoose").onclick = () => turnOn({ choose: true });
  $("syncAskNo").onclick = () => done("OK. You can turn it on any time in Settings → Save Sync.");
  el.hidden = false; // no focus grab: it came up by itself
}
window.buddy.onSavesFound(savesFound);

// ---- Settings → Windows Games On This Mac (Wine)
async function renderProton() {
  const runners = await window.buddy.compatRunners();
  $("protonSection").hidden = settings.platform !== "linux"; if (settings.platform !== "linux") return;
  $("protonState").textContent = runners.length ? `Found: ${runners.map((r) => r.label).join(", ")}. Windows copies in Installed Games get a Play With Proton button.` : "No Proton or Wine found yet. Install Proton from your Steam Library, then come back here.";
}
async function renderWine() {
  renderProton();
  const st = await window.buddy.wineStatus();
  $("wineSection").hidden = !st.supported;
  if (!st.supported) return;
  $("wineState").textContent = st.installed ? `Wine ${st.tag} is set up. Windows copies in Installed Games get a Play With Wine button.` : !st.rosetta ? "Needs Rosetta 2 first: open Terminal and run  softwareupdate --install-rosetta  (it asks for your password), then come back." : "Not set up. About 190 MB from Gcenx's macOS Wine builds on GitHub.";
  $("wineInstall").hidden = st.installed; $("wineInstall").disabled = !st.rosetta; $("wineRemove").hidden = !st.installed; $("wineCancel").hidden = true;
}
$("wineInstall").onclick = async () => {
  $("wineInstall").disabled = true; $("wineCancel").hidden = false; $("wineState").textContent = "Downloading Wine…";
  const onLog = (m) => { if (/Wine|Unpacking|Downloading|%/.test(m)) $("wineState").textContent = m; };
  window.buddy.onLog(onLog);
  try { await window.buddy.wineInstall(); } catch (err) { $("wineState").textContent = err.message.replace(/^.*Error: /, ""); $("wineInstall").disabled = false; $("wineCancel").hidden = true; return; }
  renderWine();
};
$("wineCancel").onclick = () => window.buddy.wineCancel();
$("wineRemove").onclick = async () => { if (!confirm("Remove Wine? It goes to the Trash; your games aren't touched.")) return; await window.buddy.wineRemove(); renderWine(); };
document.querySelector('nav.side button[data-nav="settings"]')?.addEventListener("click", renderWine);

// ---- Offline Pack
$("libPack").onclick = () => {
  $("gamePanel").hidden = false; $("gamePanelTitle").textContent = "Offline Pack"; panelState("");
  $("gamePanelBody").innerHTML = `<p class="sub">Everything a computer with no internet needs, in one folder on any drive: the games you tick (without old versions), an install.html explaining each, the Windows runtimes they need, and - if you like - Decomp Buddy for Windows itself.</p>
    <div class="srcList">${library.map((g) => `<label class="srcRow"><input type="checkbox" data-packg="${esc(g.folder)}" aria-label="Include ${esc(g.title)}"><div><div class="lab" translate="no">${esc(g.title)}</div><div class="u">${esc(TARGET_LABEL[g.target] || g.target)}${g.tag ? ` · ${esc(g.tag)}` : ""}</div></div><span></span></label>`).join("") || `<p class="sub">Nothing set up yet.</p>`}</div>
    <label class="check"><input id="packRuntimes" type="checkbox" checked> Include the Windows runtimes these games need (from Microsoft)</label>
    <label class="check"><input id="packApp" type="checkbox"> Include Decomp Buddy for Windows (portable, about 120 MB)</label>
    <div class="row" style="margin-top:8px"><span class="sub" id="packSize" style="flex:1"></span><button id="packGo" class="primary" type="button">Choose Where And Make It…</button></div>`;
  const picked = () => [...$("gamePanelBody").querySelectorAll("[data-packg]:checked")].map((c) => c.dataset.packg);
  $("gamePanelBody").querySelectorAll("[data-packg]").forEach((c) => (c.onchange = async () => { const f = picked(); $("packSize").textContent = f.length ? `${f.length} game(s), about ${fmtSize(await window.buddy.packSize(f))} before runtimes.` : ""; }));
  $("packGo").onclick = async () => {
    const folders = picked(); if (!folders.length) { panelState("Tick at least one game.", "bad"); return; }
    $("packGo").disabled = true; panelState("Making the pack… big games take a few minutes.");
    try { const r = await window.buddy.packMake({ folders, includeApp: $("packApp").checked, includeRuntimes: $("packRuntimes").checked }); if (r) { panelState(`Done: ${r.games} game(s)${r.runtimes.length ? `, ${r.runtimes.join(", ")}` : ""}${r.app ? ", Decomp Buddy for Windows" : ""}. Open START HERE.txt in the pack.`, "ok"); window.buddy.open(r.dir); } else panelState(""); }
    catch (err) { panelState(err.message.replace(/^.*Error: /, ""), "bad"); }
    finally { $("packGo").disabled = false; }
  };
};

// ---- Patch A ROM (standalone): the patched copy goes next to the original, which is never changed.
$("libPatch").onclick = async () => {
  try {
    const r = await window.buddy.patchStandalone(); if (!r) return;
    $("libStatus").textContent = `Made ${r.out.split(/[\\/]/).pop()} - ${r.summary}.`; $("libStatus").className = "status ok";
    window.buddy.open(r.out.replace(/[\\/][^\\/]+$/, ""));
  } catch (err) { $("libStatus").textContent = err.message.replace(/^.*Error: /, ""); $("libStatus").className = "status bad"; }
};

// Randomizer card on a game's page (feature "randomizer", src/features.js): the README's own words, and for ports where
// we checked how it's done, the steps. No one-click "New Seed And Play": no port we checked documents a command that
// starts a new seed (Ship of Harkinian makes seeds from its own menu), so the player starts one in the game.
const RANDO_STEPS = {
  // shipofharkinian.com/randomizer, checked 30 Nov 2026.
  "harbourmasters/shipwright": "In the game, open the menu (F1 on a keyboard), choose Randomizer, then Randomizer Settings, and press Generate Randomizer. Then start a new save file and pick the Randomizer quest. Seeds are kept in the Randomizer folder beside the game; drop a seed file onto the game window to play someone else's.",
};
function randomizerBlock(g) {
  const quote = g.facts?.features?.randomizer; if (!quote) return "";
  const steps = RANDO_STEPS[`${g.owner}/${g.repo}`.toLowerCase()];
  return `<hr class="sep"><h3 style="margin:0 0 6px">Randomizer</h3><p class="sub" style="margin:0 0 6px">This port can shuffle where items are, so every playthrough is different. From the project: “${esc(quote)}”</p>`
    + (steps ? `<p class="sub" style="margin:0 0 6px"><strong>How:</strong> ${esc(steps)}</p>` : `<p class="sub" style="margin:0 0 6px">The project's page explains how to start a randomized game.</p>`)
    + (g.repoUrl ? `<button type="button" class="small" data-ext="${esc(g.repoUrl)}">Randomizer Instructions On The Project Page</button>` : "");
}

// ---- Settings → Free Up Space: one ticked list across every game and Decomp Buddy's own folders. Nothing is ticked
// to start with; the main process works the list out again before anything moves.
async function renderCleanup() {
  $("cleanState").textContent = "Looking…"; $("cleanState").className = "status";
  const list = await window.buddy.cleanupList().catch((err) => { $("cleanState").textContent = err.message.replace(/^.*Error: /, ""); return null; }); if (!list) return;
  $("cleanList").innerHTML = list.map((x) => `<label class="srcRow"><input type="checkbox" data-clean="${esc(x.id)}" aria-label="${esc(`${x.label}, ${fmtSize(x.bytes)}`)}"><div><div class="lab">${esc(x.label)}</div><div class="u">${esc(x.why)}</div></div><span class="sub">${fmtSize(x.bytes)}</span></label>`).join("");
  $("cleanGo").hidden = !list.length;
  $("cleanState").textContent = list.length ? `Found ${list.length} thing(s) that can go, ${fmtSize(list.reduce((n, x) => n + x.bytes, 0))} in all. Tick what should go.` : "Nothing to clear.";
}
$("cleanFind").onclick = renderCleanup;
$("cleanGo").onclick = async () => {
  const ids = [...$("cleanList").querySelectorAll("[data-clean]:checked")].map((c) => c.dataset.clean);
  if (!ids.length) { $("cleanState").textContent = "Tick at least one item first."; $("cleanState").className = "status bad"; return; }
  $("cleanGo").disabled = true;
  try { const r = await window.buddy.cleanupRun(ids); await renderCleanup(); $("cleanState").textContent = `Moved ${fmtSize(r.freed)} to the Trash.${r.failed.length ? ` Some couldn't move: ${r.failed.join("; ")}` : ""}`; $("cleanState").className = `status ${r.failed.length ? "bad" : "ok"}`; }
  catch (err) { $("cleanState").textContent = err.message.replace(/^.*Error: /, ""); $("cleanState").className = "status bad"; }
  finally { $("cleanGo").disabled = false; }
};

// ---- Settings → Back Up Everything / Restore From Backup (src/backupall.js)
const backupSay = (m, cls = "") => { $("backupState").textContent = m; $("backupState").className = `status ${cls}`; };
$("backupMake").onclick = async () => {
  $("backupMake").disabled = true; backupSay("Backing up every game's saves… a big library takes a minute.");
  try { const r = await window.buddy.backupMake(); backupSay(r ? `Saved ${r.file.split(/[\\/]/).pop()}: ${r.games} game(s), with saves for ${r.withSaves}.` : ""); if (r) $("backupState").className = "status ok"; }
  catch (err) { backupSay(err.message.replace(/^.*Error: /, ""), "bad"); } finally { $("backupMake").disabled = false; }
};
async function restoreFromBackup(x) {
  const r = await window.buddy.backupRestore(x); if (!r) return backupSay("");
  backupSay([r.restored.length && `Saves put back for ${r.restored.length} game(s).`, r.parked.length && `${r.parked.length} game(s) aren't set up here yet; their saves go in when you set them up.`, r.failed.length && `Couldn't: ${r.failed.join("; ")}.`].filter(Boolean).join(" ") || "Restored your settings. No saves needed putting back.", r.failed.length ? "bad" : "ok");
  // Newer saves here are only replaced on a yes (what's here now is backed up first either way).
  if (r.newer.length && confirm(`These games have newer saves on this computer than the backup: ${r.newer.map((n) => n.title).join(", ")}. Replace them with the backup's saves? The ones here now are backed up first (Saves → Restore brings them back).`))
    await restoreFromBackup({ again: true, force: r.newer.map((n) => n.key) });
  await refresh(); renderLibrary();
}
$("backupRestore").onclick = async () => { $("backupRestore").disabled = true; try { await restoreFromBackup(); } catch (err) { backupSay(err.message.replace(/^.*Error: /, ""), "bad"); } finally { $("backupRestore").disabled = false; } };
