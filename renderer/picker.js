// Full Controller Setup: the app's own Open / Save window (src/main/picker.js asks for it), used instead of the
// system's whenever a controller is in use or Big Picture Mode is on. Drives like any other screen: the D-pad moves,
// A opens a folder or picks a file, B cancels (pad.js treats it as a modal). Mouse and keyboard work too.
// Shares app.js / pad.js / couch.js globals ($, esc, couchOn, padUsedAt, padTargets).

// Asked by the main process before every Open / Save window.
function padPickerWanted() { return !!couchOn || Date.now() - padUsedAt < 120_000; }

let pickReq = null, pickDir = null, pickReturn = null;
const pickDone = (paths) => { const r = pickReq; pickReq = null; $("padPicker").hidden = true; pickReturn?.focus?.(); if (r) window.buddy.pickerDone(r.id, paths); };
async function pickGo(dir) {
  $("padPickerState").textContent = "";
  try {
    const r = await window.buddy.pickerList(dir, pickReq.folders, pickReq.exts);
    pickDir = r.dir; $("padPickerPath").textContent = r.dir; $("padPickerUp").disabled = !r.parent; $("padPickerUp").dataset.to = r.parent || "";
    $("padPickerList").innerHTML = r.entries.length ? r.entries.map((x) => `<button type="button" class="srcRow" data-pick="${esc(x.path)}" data-folder="${x.folder ? 1 : ""}" aria-label="${esc(x.folder ? `Folder ${x.name}` : `File ${x.name}`)}"><span aria-hidden="true">${x.folder ? "📁" : "📄"}</span><span class="lab" translate="no">${esc(x.name)}</span></button>`).join("")
      + (r.more ? `<p class="sub">And ${r.more} more - open a folder closer to what you want.</p>` : "")
      : `<p class="sub">${pickReq.folders ? "No folders in here." : "Nothing in here that fits."}</p>`;
    (padTargets().find((b) => b.closest("#padPickerList")) || $("padPickerChoose")).focus();
  } catch (err) { $("padPickerState").textContent = err.message.replace(/^.*Error: /, ""); }
}
window.buddy.onPickerOpen?.(async (req) => {
  if (pickReq) window.buddy.pickerDone(pickReq.id, null); // a new request replaces one left open
  pickReq = req; pickReturn = document.activeElement;
  $("padPickerTitle").textContent = req.title;
  $("padPickerSave").hidden = req.kind !== "save";
  $("padPickerName").value = req.kind === "save" && req.defaultPath ? req.defaultPath.split(/[\\/]/).pop() : "";
  $("padPickerChoose").textContent = req.kind === "save" ? (req.buttonLabel || "Save Here") : req.folders ? (req.buttonLabel || "Choose This Folder") : "Choose";
  $("padPickerChoose").hidden = req.kind === "open" && !req.folders; // a file is picked by pressing it
  const roots = await window.buddy.pickerRoots().catch(() => []);
  $("padPickerRoots").innerHTML = roots.map((r) => `<button type="button" class="small" data-root="${esc(r.path)}">${esc(r.label)}</button>`).join("");
  $("padPicker").hidden = false;
  if (typeof padHint === "function") $("padPickerHint").textContent = `Move with the D-pad or stick, ${padHint("a")} opens a folder or picks a file, ${padHint("b")} cancels.`;
  const start = req.defaultPath && /[\\/]/.test(req.defaultPath) ? req.defaultPath.replace(/[\\/][^\\/]*$/, "") : roots[0]?.path;
  await pickGo(start).catch(() => pickGo(roots[0]?.path));
});
$("padPickerList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick]"); if (!b) return;
  if (b.dataset.folder) return pickGo(b.dataset.pick);
  if (pickReq.kind === "save") { $("padPickerName").value = b.dataset.pick.split(/[\\/]/).pop(); return $("padPickerName").focus(); }
  pickDone([b.dataset.pick]);
});
$("padPickerRoots").addEventListener("click", (e) => { const b = e.target.closest("[data-root]"); if (b) pickGo(b.dataset.root); });
$("padPickerUp").onclick = () => $("padPickerUp").dataset.to && pickGo($("padPickerUp").dataset.to);
$("padPickerChoose").onclick = () => {
  if (pickReq?.kind !== "save") return pickDone([pickDir]);
  const name = $("padPickerName").value.trim();
  if (!name || /[\\/]/.test(name)) { $("padPickerState").textContent = "Type a file name first (no slashes)."; return $("padPickerName").focus(); }
  pickDone([`${pickDir}${/[\\/]$/.test(pickDir) ? "" : pickDir.includes("\\") ? "\\" : "/"}${name}`]);
};
$("padPickerCancel").onclick = () => pickDone(null);
$("padPicker").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); pickDone(null); } });
