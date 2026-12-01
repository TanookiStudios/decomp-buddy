// Run by scripts/smoke/photos.sh after afterPlay copied the fake game's pictures.
const out = {};
await refresh(); showView("library"); await wait(1200);
const lib = library.find((x) => x.title === "Zqx Photo Game"); out.count = lib?.photos;
showView("settings"); await wait(300); out.switchOn = $("copyPhotos").checked;
// The game's page (not in the catalog: shown from what the Library knows).
await showDetail({ id: "x/zqxphotogame", owner: "x", repo: "zqxphotogame", title: "Zqx Photo Game", console: "Nintendo 64" }); await wait(1500);
const btn = document.querySelector('#detailActions [data-det="photos"]'); out.button = btn?.textContent;
out.opened = await window.buddy.photosOpen(lib.folder);
btn?.click(); await wait(600); out.toast = $("toast").textContent;
$("copyPhotos").click(); await wait(400); out.savedOff = (await window.buddy.getSettings()).copyPhotos; $("copyPhotos").click(); await wait(400);
return { ok: out.count === 3 && out.switchOn && out.button === "Photos" && /Pictures\/Decomp Buddy\/Zqx Photo Game$/.test(out.opened) && out.toast === "Opened the game's Photos folder." && out.savedOff === false, ...out };
