// Full Controller Setup: with a controller in use, Choose Folder / Choose File / Save open the app's own file browser
// (never the system window), the controller drives it (D-pad, A, B), and the answer goes back to whoever asked.
// Also: every modal is what the controller reaches while it's open. Run by scripts/smoke/picker.sh.
const out = {};
await refresh(); await wait(600);
out.wantedIdle = padPickerWanted();
padUsedAt = Date.now(); out.wantedPad = padPickerWanted();
const open = () => !$("padPicker").hidden;
const until = async (f) => { for (let i = 0; i < 40 && !f(); i++) await wait(100); return f(); };
const go = async (dir) => { await pickGo(dir); await wait(200); };
// 1. A folder, picked by browsing with the controller.
let p = window.buddy.chooseFolder(); out.folderOpened = await until(open);
await go(SMOKE_DIR);
out.reach = padTargets().every((el) => $("padPicker").contains(el)); // only the file browser is reachable
const zelda = [...$("padPickerList").querySelectorAll("[data-pick]")].find((b) => /Zelda/.test(b.textContent));
zelda.focus(); padAction("a"); await wait(400); out.inZelda = $("padPickerPath").textContent.endsWith("Zelda");
$("padPickerChoose").focus(); padAction("a");
out.folder = await p; out.closed = !open();
// 2. A file (its "All Files" filter lists everything, like the system window would); A on one picks it.
p = window.buddy.pickFile({ label: "Your Game", formats: [".z64"] }); await until(open); await go(SMOKE_DIR);
out.listed = [...$("padPickerList").querySelectorAll("[data-pick] .lab")].map((b) => b.textContent);
[...$("padPickerList").querySelectorAll("[data-pick]")].find((b) => /\.z64/.test(b.textContent)).focus(); padAction("a");
out.file = await p;
// 3. B cancels.
p = window.buddy.chooseFolder(); await until(open); padAction("b"); out.cancelled = await p;
// 4. Save: a typed name in the folder on screen.
p = window.buddy.chooseFile({ title: "Save Finds" }); await until(open); await go(SMOKE_DIR);
out.saveName = $("padPickerName").value; $("padPickerName").value = "mine.json"; $("padPickerChoose").click();
out.saved = await p;
// 5. Another modal (What's New) is what the controller reaches, and B closes it.
$("whatsNew").hidden = false; await wait(100);
out.modalReach = padTargets().length > 0 && padTargets().every((el) => $("whatsNew").contains(el));
padAction("b"); await wait(100); out.modalClosed = $("whatsNew").hidden;
// 6. In Big Picture Mode the file browser sits on top and the controller drives it: B cancels it, not Big Picture Mode.
await openCouch(); await wait(300); p = window.buddy.chooseFolder(); await until(open);
couchAction("b"); out.couchCancel = await p; out.couchStill = couchOn; closeCouch();
const D = SMOKE_DIR;
return { ok: !out.wantedIdle && out.wantedPad && out.folderOpened && out.reach && out.inZelda && out.folder === `${D}/Zelda` && out.closed
  && out.listed.join("|") === "Zelda|game.z64|notes.txt" && out.file === `${D}/game.z64` && out.cancelled === null && out.saveName === "finds.json" && out.saved === `${D}/mine.json`
  && out.modalReach && out.modalClosed && out.couchCancel === null && out.couchStill, ...out };
