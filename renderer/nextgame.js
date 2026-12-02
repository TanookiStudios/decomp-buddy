// Finding your next game (Wave 2): Surprise Me, Today's Pick and Uses A Game You Have Installed on For You, and on a
// game's page the screenshot viewer, the gameplay video and the Scan Report.
// Shares app.js's globals ($, esc, catalog, installedFor, coverArt, iconCache, portCard, showDetail, fmtDate, storeIds).

// ---- Surprise Me: one game from What Should I Play?'s picker (src/pick.js), never one already installed here.
$("surpriseBtn").onclick = async () => {
  if (!catalog.games.length) await loadCatalog({ refresh: false }).catch(() => {});
  const id = await window.buddy.pickSurprise(catalog.games.filter((g) => installedFor(g)).map((g) => g.id)).catch(() => null);
  const g = id && catalog.games.find((x) => x.id === id);
  if (g) showDetail(g); else { $("catalogStatus").textContent = "Nothing to pick from yet. Try again once the games have loaded."; $("catalogStatus").className = "status"; }
};

// ---- For You: Today's Pick (src/pick.js dailyPick, the player's own date) and the installed-games shelf on top.
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
let daily = null, dailyFor = null, storeAsked = false;
function forYouTop() {
  const key = `${localDay()}|${catalog.games.length}`;
  if (dailyFor !== key && catalog.games.length) { dailyFor = key; window.buddy.pickDaily(localDay()).then((d) => { daily = d; renderForYou(); }).catch(() => {}); }
  if (!storeAsked && catalog.games.length) { storeAsked = true; loadStoreMatches().then((m) => { if (m.size) renderForYou(); }); }
  const g = daily && catalog.games.find((x) => x.id === daily.id);
  const card = !g ? "" : `<section class="dailycard" aria-labelledby="dailyTitle"><div class="cover" data-cat="detail" data-id="${esc(g.id)}"><div data-icon="${esc(g.id)}">${coverArt(g)}</div></div>
    <div><p class="sub" style="margin:0">Today's Pick · ${esc(g.console)}</p><h2 id="dailyTitle" translate="no">${esc(g.title)}</h2>${daily.why.map((q) => `<q>${esc(q)}</q>`).join("")}
    <p class="sub" style="margin:6px 0">In its own project's words. A new game every day.</p><button class="small primary" type="button" data-cat="detail" data-id="${esc(g.id)}">See It</button></div></section>`;
  const mine = storeIds ? catalog.games.filter((x) => storeIds.has(x.id)) : [];
  const shelf = !mine.length ? "" : `<h2 class="group-head">Uses A Game You Have Installed<span class="n">${mine.length}</span></h2>
    <p class="sub">These run on the files of a game that Steam, GOG or Epic installed on this computer. Games you own but haven't installed aren't counted: Decomp Buddy never signs in to a store.</p><div class="tiles">${mine.map(portCard).join("")}</div>`;
  return card + shelf;
}

// ---- Screenshots: up to 12 from the README, each opening a viewer (arrow keys move, Escape closes).
let shots = [], shotAt = 0, shotGame = "", shotFrom = null;
const shotAlt = (i) => `Screenshot ${i + 1} of ${shots.length} of ${shotGame}`;
function showShots(g, list) {
  shots = (list || []).slice(0, 12); shotGame = g.title;
  $("detailShots").innerHTML = shots.map((u, i) => `<button type="button" class="shot" data-shot="${i}" aria-label="${esc(`View ${shotAlt(i)}`)}"><img src="${esc(u)}" alt="${esc(shotAlt(i))}" loading="lazy"></button>`).join("");
}
function openShot(i) {
  shotAt = (i + shots.length) % shots.length;
  $("shotImg").src = shots[shotAt]; $("shotImg").alt = shotAlt(shotAt); $("shotCount").textContent = `${shotAt + 1} of ${shots.length}`;
  $("shotPrev").hidden = $("shotNext").hidden = shots.length < 2;
  if ($("shotBox").hidden) { shotFrom = document.activeElement; for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = true; $("shotBox").hidden = false; $("shotClose").focus(); }
}
function closeShot() { $("shotBox").hidden = true; $("shotImg").removeAttribute("src"); for (const el of document.querySelectorAll("body > nav, body > main")) el.inert = false; shotFrom?.focus(); }
$("detailShots").onclick = (e) => { const b = e.target.closest("[data-shot]"); if (b) openShot(Number(b.dataset.shot)); };
$("shotPrev").onclick = () => openShot(shotAt - 1);
$("shotNext").onclick = () => openShot(shotAt + 1);
$("shotClose").onclick = closeShot;
$("shotBox").onclick = (e) => { if (e.target === $("shotBox")) closeShot(); };
$("shotBox").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeShot(); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); openShot(shotAt - 1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); openShot(shotAt + 1); }
});

// ---- Gameplay Video: the README's own YouTube link (facts.video). Until play is pressed the page shows the game's own
// art and nothing is asked of YouTube; then the privacy-enhanced player loads.
function showVideo(g) {
  const id = g.facts?.video, el = $("detailVideo");
  if (!/^[\w-]{11}$/.test(id || "")) { el.innerHTML = ""; return; }
  const art = iconCache.get(g.id);
  el.innerHTML = `<h3 style="margin:16px 0 6px">Gameplay Video</h3><button type="button" class="vplay" aria-label="${esc(`Play Gameplay Video: ${g.title}`)}">${typeof art === "string" && art !== "pending" ? `<img src="${art}" alt="">` : ""}<span class="vlabel"><b aria-hidden="true">▶</b>Play Video</span></button>
    <p class="sub">From the project's own page. Nothing loads from YouTube until you press play; then the video plays in YouTube's privacy-enhanced mode.</p>`;
  el.querySelector(".vplay").onclick = () => {
    el.querySelector(".vplay").outerHTML = `<iframe class="vframe" src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${esc(`Gameplay Video: ${g.title}`)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    el.querySelector("iframe").focus();
  };
}

// ---- Scan Report: each file this computer would install, with what the malware scan said (src/scan.js scanFiles).
const SCAN_STATE = {
  clean: "No Known Malware Found",
  hand: "Checked By Hand: the scanner flagged this file or couldn't finish checking it, so it was looked at by hand and released. No scanner result says it's clean.",
  flagged: "Flagged By The Malware Scan. Decomp Buddy won't install it unless it's looked at by hand and cleared.",
  waiting: "Not Scanned Yet. Decomp Buddy won't install it until it has passed the scan.",
};
async function showScanReport(g) {
  const el = $("detailScan"); el.innerHTML = "";
  const r = await window.buddy.scanReport(g.id).catch(() => null);
  if (detailGame !== g || !r?.files.length) return;
  const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
  const file = (f) => `<dl class="facts"><dt>File</dt><dd><span translate="no">${esc(f.name)}</span>${f.size ? ` · ${mb(f.size)}` : ""}${f.tag ? ` · <span translate="no">${esc(f.tag)}</span>` : ""}</dd>
    <dt>Result</dt><dd>${esc(SCAN_STATE[f.state])}${f.signature ? ` <span translate="no">(${esc(f.signature)})</span>` : ""}</dd>
    ${f.at && f.state !== "waiting" ? `<dt>Scanned</dt><dd>${esc(fmtDate(f.at))}${f.engine ? ` with <span translate="no">${esc(f.engine.split("/")[0])}</span>` : ""}</dd>` : ""}
    ${f.dev ? `<dt>Developer</dt><dd>${f.dev.signed ? "Signed By The Developer: the project's own checksum list names this exact file, and it's signed with a key on the developer's account." : "Matches The Developer's Checksum: the project's own checksum list names this exact file."}</dd>` : ""}
    ${f.sha256 ? `<dt>SHA-256</dt><dd><code translate="no" style="word-break:break-all">${esc(f.sha256)}</code> <button type="button" class="small" data-copysha="${esc(f.sha256)}" aria-label="${esc(`Copy SHA-256 Of ${f.name}`)}">Copy</button></dd>` : ""}</dl>`;
  el.innerHTML = `<hr class="sep"><h3 style="margin:0 0 6px">Scan Report</h3><p class="sub">${r.here ? "The files Decomp Buddy installs on this computer, and what the malware scan found. Setup only installs a file with exactly this SHA-256 fingerprint." : "There's no download for this computer. These are the files for the others."}</p>
    ${r.files.map(file).join("")}${g.slug ? `<p class="sub"><a href="#" data-scanext="https://decompbuddy.com/games/${encodeURIComponent(g.slug)}#scan-report">See The Full Scan Report On decompbuddy.com</a></p>` : ""}`;
  el.querySelectorAll("[data-copysha]").forEach((b) => (b.onclick = async () => { await window.buddy.copyText(b.dataset.copysha); b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); }));
  el.querySelector("[data-scanext]")?.addEventListener("click", (e) => { e.preventDefault(); window.buddy.openExternal(e.currentTarget.dataset.scanext); });
}
