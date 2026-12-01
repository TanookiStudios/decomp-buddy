// Texture Packs tab on the Mods screen: the hand-picked list (served locally), Install / Open Page buttons, and
// GameBanana's Textures section for the matched game (live, after the click). Run by scripts/smoke/texturepacks.sh.
const out = {};
await refresh(); await wait(500);
showView("library"); await renderLibrary(); await wait(800);
const g = library.find((x) => /Ship/.test(x.title)); out.found = !!g;
await openMods(g); await wait(600);
out.tabButton = $("modsTexBtn").textContent;
$("modsTexBtn").click(); await wait(1500);
const t = $("modsTex").textContent;
out.picks = [...$("modsTex").querySelectorAll(".srcRow .lab")].map((x) => x.textContent);
out.install = $("modsTex").querySelectorAll("[data-texpick]").length; out.pages = $("modsTex").querySelectorAll("[data-texpage]").length;
for (let i = 0; i < 60 && !/GameBanana Textures|no texture section|GameBanana:/.test($("modsGb").textContent); i++) await wait(250);
out.gb = $("modsGb").querySelector("h4")?.textContent.replace(/\s+/g, " ").trim() || $("modsGb").textContent.slice(0, 120);
out.gbMods = $("modsGb").querySelectorAll(".gbmod").length;
return { ok: out.found && out.tabButton === "Texture Packs" && out.picks.join("|") === "HD Pack|Page Only" && out.install === 1 && out.pages === 2 && /Texture Packs/.test(t) && /GameBanana Textures/.test(out.gb) && out.gbMods > 0, ...out };
