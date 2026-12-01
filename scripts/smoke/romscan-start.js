// Scan My Game Files, run 2 (scripts/smoke/romscan.sh): the folder is already set and the player added disc 2 while the
// app was closed. Starting again rescans quietly (no file browser, nothing announced) and Two Disc Game moves from
// Almost Ready to Ready With Your Files.
const out = {};
const until = async (f, n = 100) => { for (let i = 0; i < n && !f(); i++) await wait(100); return f(); };
showView("foryou");
await until(() => catalog.games.length >= 3);
await until(() => $("romShelves").querySelectorAll('[data-rs="setup"]').length >= 2, 150);
await wait(500);
out.ready = [...$("romShelves").querySelectorAll('[data-rs="setup"]')].map((b) => b.getAttribute("aria-label"));
out.almostShown = /Almost Ready/.test($("romShelves").textContent);
out.result = $("romScanResult").textContent;
out.said = $("romScanSay").textContent;
out.picker = !$("padPicker").hidden;
out.offer = !$("scanAsk").hidden;
return { ok: out.ready.length === 2 && out.ready.includes("Set Up Two Disc Game") && !out.almostShown && out.result === "You can set up 2 games right now with your files." && !out.said && !out.picker && !out.offer, ...out };
