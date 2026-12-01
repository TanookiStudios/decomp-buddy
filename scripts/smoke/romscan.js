// Scan My Game Files, run 1 (scripts/smoke/romscan.sh): the first-run offer, the folder picked in the app's own file
// browser, a scan with progress, "1 game right now", the two shelves, controller reach, Big Picture Mode's row, and
// Set Up landing on the set-up screen with the file already filled in from the library.
const out = {}, GAMES = "__GAMES__";
const until = async (f, n = 100) => { for (let i = 0; i < n && !f(); i++) await wait(100); return f(); };
await refresh(); showView("browse");
await until(() => catalog.games.length >= 3);
out.catalog = catalog.games.length;
out.offer = !$("scanAsk").hidden;
out.rescanDefault = $("romRescan").checked;
let progress = 0; window.buddy.onRomProgress(() => progress++);
$("scanAskGo").click();
out.picker = await until(() => !$("padPicker").hidden);
await pickGo(GAMES); await wait(300); $("padPickerChoose").click();
await until(() => /right now|match/.test($("romScanResult").textContent), 150);
await wait(300);
out.view = document.querySelector("main > section.view.active")?.dataset.view;
out.progressEvents = progress;
out.result = $("romScanResult").textContent;
out.said = $("romScanSay").textContent;
out.offerGone = $("scanAsk").hidden && (await window.buddy.getSettings()).romScanAsked;
out.button = $("romScanGo").textContent;
out.credit = /Idea from RecompLauncher - thanks! And thanks to thespieler11 for asking\./.test($("romScanCard").textContent);
out.privacy = $("romScanCard").textContent.includes("Your files never leave this computer.");
const shelf = (h) => { const head = [...$("romShelves").querySelectorAll("h2")].find((x) => x.textContent.startsWith(h)); return head ? [...head.nextElementSibling.matches(".tiles") ? head.nextElementSibling.querySelectorAll(".gtile") : head.nextElementSibling.nextElementSibling.querySelectorAll(".gtile")].map((t) => t.innerText.replace(/\s+/g, " ").trim()) : []; };
out.ready = shelf("Ready With Your Files"); out.almost = shelf("Almost Ready");
const setUp = $("romShelves").querySelector('[data-rs="setup"]');
out.setUpName = setUp?.getAttribute("aria-label");
// Controller: the card and the shelf are what the D-pad reaches on this screen.
out.padReach = ["romScanGo", "romScanMore"].every((id) => padTargets().includes($(id))) && padTargets().includes(setUp);
// Big Picture Mode: a Ready With Your Files row.
await openCouch(); await wait(300);
out.couchRow = [...$("couchRows").querySelectorAll(".crow")].map((r) => r.getAttribute("aria-label"));
out.couchTile = $("couchRows").querySelector("[data-couchsetup]")?.getAttribute("aria-label");
closeCouch(); await wait(200);
// One click to set it up: the set-up screen, the published steps read, the file already chosen from the library.
setUp.click();
await until(() => document.querySelector("#games .file"), 150);
await until(() => [...document.querySelectorAll("#games .verify")].some((v) => /game-file library/.test(v.textContent)), 100);
out.setupView = document.querySelector("main > section.view.active")?.dataset.view;
out.links = $("urls").value;
out.rows = [...document.querySelectorAll("#games .file")].map((f) => ({ chosen: f.querySelector(".chosen")?.textContent, note: [...f.querySelectorAll(".verify")].map((v) => v.textContent).join(" | ").slice(0, 140) }));
return {
  ok: out.offer && out.rescanDefault && out.picker && out.view === "foryou" && out.progressEvents >= 2
    && out.result === "You can set up 1 game right now with your files." && out.said === out.result && out.offerGone && out.button === "Scan Again" && out.credit && out.privacy
    && out.ready.length === 1 && /Mario Kart 64/.test(out.ready[0]) && /Uses Your File: mk64\.us\.z64/.test(out.ready[0])
    && out.almost.length === 1 && /Two Disc Game/.test(out.almost[0]) && /Uses Your File: twodisc-1\.cue/.test(out.almost[0]) && /Still Missing: Disc 2/.test(out.almost[0])
    && !JSON.stringify([out.ready, out.almost]).includes("Not Yours")
    && out.setUpName === "Set Up Mario Kart 64" && out.padReach
    && out.couchRow.includes("Ready With Your Files") && /Set Up Mario Kart 64/.test(out.couchTile || "")
    && out.setupView === "setup" && out.links.includes("https://github.com/smoke/mk64") && out.rows.length === 1 && out.rows[0].chosen === "mk64.us.z64" && /game-file library/.test(out.rows[0].note),
  ...out,
};
