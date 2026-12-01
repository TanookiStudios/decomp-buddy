// Run twice by scripts/smoke/yourdata.sh: phase 1 checks the Settings screens and makes the backup; phase 2 restores it.
const T = "__T__", PHASE = __PHASE__, out = { phase: PHASE };
const text = (id) => $(id).textContent.replace(/\s+/g, " ").trim();
await refresh();
if (PHASE === 1) {
  showView("settings"); await wait(800);
  // Library Folders: both, with free space, the Install Folder the default.
  out.folders = [...$("libFolders").querySelectorAll(".srcRow")].map((r) => r.textContent.replace(/\s+/g, " ").trim());
  // A game's own folder is refused.
  out.badFolder = await window.buddy.setSettings({ libraryFolders: [...settings.libraryFolders, `${T}/lib/Zelda - N64`] }).then(() => "accepted", (e) => e.message.replace(/^.*Error: /, ""));
  // Where Should This Go? shows on the simple Set Up screen with both folders.
  setSimple(true); out.setupRow = !$("setupFolderRow").hidden; out.setupOptions = [...$("setupFolder").options].map((o) => o.value);
  out.setupLabel = document.querySelector('label[for="setupFolder"]').textContent; setSimple(false);
  // Make Default moves the default; the old one stays on the list. Then back.
  $("libFolders").querySelector("[data-folderdefault]").click(); await wait(1000);
  out.madeDefault = settings.installDir === `${T}/lib2` && settings.gameFolders.some((f) => f.path === `${T}/lib`);
  $("libFolders").querySelector("[data-folderdefault]").click(); await wait(1000);
  out.backToLib = settings.installDir === `${T}/lib`;
  // Free Up Space: nothing ticked to start; pressing with nothing ticked says why; then two ticked go.
  $("cleanFind").click(); await wait(1500);
  out.cleanRows = [...$("cleanList").querySelectorAll(".lab")].map((x) => x.textContent);
  out.tickedAtStart = $("cleanList").querySelectorAll("[data-clean]:checked").length;
  $("cleanGo").click(); await wait(300); out.noneTicked = text("cleanState");
  for (const c of $("cleanList").querySelectorAll("[data-clean]")) if (/^game:versions:.*Zelda/.test(c.dataset.clean) || c.dataset.clean === "cache") c.checked = true;
  $("cleanGo").click(); await wait(2500); out.afterClean = text("cleanState");
  out.leftAfter = (await window.buddy.cleanupList()).map((x) => x.label);
  // Collect Crash Report from the game's More… panel, and the bug report text naming it.
  showView("library"); await wait(1200);
  const g = library.find((x) => x.title === "Zelda"); await openMore(g); await wait(600);
  $("moreCrash").click(); await wait(2500); out.crash = text("gamePanelState");
  out.bugText = decodeURIComponent(await window.buddy.bugUrl(g.folder, "exit code 1", "Crash Report - Zelda - 2026-11-30-10-00.zip"));
  // Back Up Everything.
  showView("settings"); await wait(500);
  $("backupMake").click(); await wait(4000); out.backup = text("backupState");
  out.ok = out.folders.length === 2 && /Free/.test(out.folders[0]) && /Default/.test(out.folders[0]) && /one game's own folder/.test(out.badFolder)
    && out.setupRow && out.setupOptions.length === 2 && out.madeDefault && out.backToLib
    && out.cleanRows.some((x) => /Zelda: Old Versions/.test(x)) && out.cleanRows.includes("Saved Game Pages And Project Reads") && out.cleanRows.includes("Old Logs") && out.tickedAtStart === 0 && /Tick at least one/.test(out.noneTicked)
    && /Moved .* to the Trash/.test(out.afterClean) && !out.leftAfter.includes("Saved Game Pages And Project Reads") && !out.leftAfter.some((x) => /Zelda: Old Versions/.test(x)) && out.leftAfter.includes("Old Logs")
    && /^Saved Crash Report - Zelda/.test(out.crash) && /drag Crash Report - Zelda - 2026-11-30-10-00\.zip/.test(out.bugText)
    && /2 game\(s\), with saves for 2/.test(out.backup);
} else {
  showView("settings"); await wait(500);
  $("backupRestore").click(); await wait(4000); out.restore = text("backupState");
  const s = await window.buddy.getSettings(); out.wishlistBack = !!s.wishlist?.w1;
  showView("library"); await wait(1200);
  const z = library.find((x) => x.title === "Zelda"); out.zelda = { tags: z?.tags, playMinutes: z?.playMinutes };
  out.ok = /Saves put back for 1 game/.test(out.restore) && /1 game\(s\) aren't set up here yet/.test(out.restore) && out.wishlistBack && out.zelda.tags?.includes("Couch") && out.zelda.playMinutes === 90;
}
return out;
