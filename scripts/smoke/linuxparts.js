// Linux Parts Installer: a Check that finds missing Linux libraries lists them and shows the install command with a
// Copy button (Ubuntu), or the plain read-only answer (SteamOS). ldd's output comes from a file (DECOMP_FAKE_LDD) so
// this runs on any computer. Run by scripts/smoke/linuxparts.sh, once per system.
const out = {};
await refresh(); await wait(800);
showView("library"); await renderLibrary(); await wait(800);
const g = library.find((x) => /Broken/.test(x.title)); out.found = !!g;
await openMore(g); await wait(300); await runCheck(g); await wait(1500);
const text = $("moreCheckOut").textContent;
out.lists = /libSDL2-2\.0\.so\.0/.test(text) && /libGLEW/.test(text);
out.command = $("morePartsCmd")?.textContent || null; out.copy = !!$("morePartsCopy");
out.readOnly = /doesn't let you add system parts/.test(text);
return { ok: out.found && out.lists && (SMOKE_DECK ? out.readOnly && !out.command : out.command === "sudo apt install libsdl2-2.0-0 libglew2.2" && out.copy), ...out };
