// Play Without Internet (UI): the switch in More turns it on, the manifest keeps it, and Play (a dry run here) then
// starts the program inside the .app under sandbox-exec; turned off, Play is the ordinary `open -a`. Run by offline.sh.
const out = {};
await refresh(); await wait(800);
showView("library"); await renderLibrary(); await wait(800);
const g = library.find((x) => /Alpha/.test(x.title)); out.found = !!g;
await openMore(g); await wait(800);
const box = $("moreOffline"); out.box = !!box && box.getAttribute("aria-disabled") === "false";
box.click(); await wait(800);
out.saved = (await window.buddy.offlineStatus(g.folder)).on;
const on = await window.buddy.gamePlay(g.folder); out.onCmd = on.cmd; out.onProgram = on.argv[2];
box.click(); await wait(800);
const off = await window.buddy.gamePlay(g.folder); out.offCmd = off.cmd;
out.savedOff = (await window.buddy.offlineStatus(g.folder)).on;
return { ok: out.found && out.box && out.saved && out.onCmd === "/usr/bin/sandbox-exec" && /Alpha\.app\/Contents\/MacOS\/x$/.test(out.onProgram) && out.offCmd === "open" && !out.savedOff, ...out };
