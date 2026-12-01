// Wave 2: Finding Your Next Game, on the made-up catalog from scripts/smoke/nextgame.sh.
const out = {}, shown = () => [...document.querySelectorAll("#catalogList .gtile h4")].map((h) => h.textContent).sort();
await refresh(); await loadCatalog({ refresh: false }); await wait(500);
out.games = catalog.games.length;
showView("browse");
const search = async (q) => { $("catSearch").value = q; renderCatalog(); await wait(700); return shown(); };
out.search60n64 = await search("60 fps n64");
out.searchPlain = await search("doom");
out.searchNone = await search("60 fps snes");
await search("");
out.genres = [...$("catGenre").options].map((o) => o.value).filter(Boolean);
$("catGenre").value = "Racing"; renderCatalog(); out.genreRacing = shown(); $("clearFilters").click();
$("catStoreGames").checked = true; await $("catStoreGames").oninput(); out.storeGames = shown(); $("clearFilters").click();
out.cleared = shown().length;
// Runs Great On Steam Deck: 3 of 4 Deck reports say it runs.
reports.counts.byGame["github:smoke/doom-port"] = { deck: [3, 0, 1] }; reports.counts.byGame["github:smoke/zelda"] = { deck: [1, 0, 2] }; renderCatalog();
out.deckBadges = [...document.querySelectorAll("#catalogList .gtile")].filter((t) => /Runs Great On Steam Deck/.test(t.textContent)).map((t) => t.querySelector("h4").textContent);
// For You: Today's Pick and the installed-games shelf.
showView("foryou"); renderForYou(); await wait(1200);
out.daily = $("forYouList").querySelector(".dailycard h2")?.textContent || null;
out.dailyWhy = $("forYouList").querySelector(".dailycard q")?.textContent || null;
out.storeShelf = [...$("forYouList").querySelectorAll(".group-head")].some((h) => /Uses A Game You Have Installed/.test(h.textContent));
// Surprise Me opens one game's page.
showView("browse"); $("surpriseBtn").click(); await wait(800); out.surprise = document.querySelector("main > section.view.active").dataset.view === "detail" ? $("detailTitle").textContent : null;
// Doom's page: ports table, Scan Report, video (not loaded), screenshots viewer.
const doom = catalog.games.find((g) => g.id === "github:smoke/doom-port");
showDetail(doom); await wait(2000);
out.portRows = [...document.querySelectorAll("#detailPorts table.ports tbody tr")].map((r) => r.querySelector("th").textContent.replace(/\s+/g, " ").trim());
out.portHeads = [...document.querySelectorAll("#detailPorts table.ports thead th")].map((h) => h.textContent);
out.scan = $("detailScan").textContent.replace(/\s+/g, " ").trim().slice(0, 400);
out.scanSha = $("detailScan").querySelector("code")?.textContent === "__SHA__";
out.deckRow = /Runs Great On Steam Deck/.test($("detailFacts").textContent);
out.videoButton = !!$("detailVideo").querySelector("button.vplay"); out.iframesBefore = document.querySelectorAll("iframe").length;
const px = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
showShots(doom, [px, px, px]); const first = $("detailShots").querySelector("button.shot"); first.focus(); first.click(); await wait(200);
out.lightbox = { open: !$("shotBox").hidden, alt: $("shotImg").alt, count: $("shotCount").textContent };
$("shotBox").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); out.lightbox.afterRight = $("shotImg").alt;
$("shotBox").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); $("shotBox").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); out.lightbox.wrapped = $("shotImg").alt;
$("shotBox").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); out.lightbox.closed = $("shotBox").hidden; out.lightbox.focusBack = document.activeElement === first;
out.shotAlts = [...$("detailShots").querySelectorAll("img")].map((i) => i.alt);
await wait(1500); // let anything the page might load on its own happen before Play
out.clickAt = Date.now(); $("detailVideo").querySelector("button.vplay").click(); await wait(1500);
out.iframe = $("detailVideo").querySelector("iframe")?.getAttribute("src") || null;
return { ok: out.games === 5 && JSON.stringify(out.search60n64) === '["Mario Kart 64"]' && out.searchPlain.length === 2 && !out.searchNone.length
  && out.genres.includes("Racing") && JSON.stringify(out.genreRacing) === '["Mario Kart 64"]' && JSON.stringify(out.storeGames) === '["Doom","Doom (Other Port)"]' && out.cleared === 5
  && JSON.stringify(out.deckBadges) === '["Doom"]' && !!out.daily && !!out.dailyWhy && out.storeShelf && !!out.surprise
  && out.portRows.length === 2 && out.portHeads.length === 8 && /No Known Malware Found/.test(out.scan) && out.scanSha && out.deckRow
  && out.videoButton && out.iframesBefore === 0 && out.lightbox.open && out.lightbox.alt === "Screenshot 1 of 3 of Doom" && out.lightbox.afterRight === "Screenshot 2 of 3 of Doom"
  && out.lightbox.wrapped === "Screenshot 3 of 3 of Doom" && out.lightbox.closed && out.lightbox.focusBack && /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/.test(out.iframe || ""), ...out };
