// Full Controller Setup: every Open / Save window in the app goes through showOpen / showSave. With a controller in
// use or Big Picture Mode on (the page says, padPickerWanted() in renderer/picker.js), the page's own file browser
// answers instead of the system window, which a controller can't drive. Results are shaped like Electron's dialog.
import { BrowserWindow, dialog, ipcMain, app } from "electron";
import { listFolder, pickerRoots, checkPicked, extsOf } from "../picker.js";
import { removableDrives } from "../sdcard.js";

const waiting = new Map();
let next = 0;
// The test harness never gets a system window (it would land on screen): always the page's own.
const inApp = (wc) => process.env.DECOMP_HEADLESS ? Promise.resolve(true)
  : wc.executeJavaScript("typeof padPickerWanted === 'function' && padPickerWanted()", true).then(Boolean, () => false);
function askPage(wc, kind, opts) {
  const id = ++next;
  return new Promise((resolve) => {
    const gone = () => { waiting.delete(id); resolve(checkPicked(kind, [], null)); };
    waiting.set(id, { kind, props: opts.properties || [], resolve: (r) => { wc.off("destroyed", gone); resolve(r); } });
    wc.once("destroyed", gone);
    wc.send("picker:open", { id, kind, title: opts.title || (kind === "save" ? "Save As" : "Choose"), buttonLabel: opts.buttonLabel || null,
      folders: (opts.properties || []).includes("openDirectory"), exts: [...(extsOf(opts.filters) || [])], defaultPath: opts.defaultPath || null });
  });
}
export async function showOpen(e, opts = {}) { return (await inApp(e.sender)) ? askPage(e.sender, "open", opts) : dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), opts); }
export async function showSave(e, opts = {}) { return (await inApp(e.sender)) ? askPage(e.sender, "save", opts) : dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), opts); }

ipcMain.handle("picker:done", (_e, { id, paths }) => { const w = waiting.get(id); if (!w) return false; waiting.delete(id); w.resolve(checkPicked(w.kind, w.props, paths)); return true; });
ipcMain.handle("picker:list", (_e, { dir, folders, exts }) => listFolder(String(dir || app.getPath("home")), { foldersOnly: !!folders, exts: exts?.length ? exts : null }));
ipcMain.handle("picker:roots", async () => pickerRoots({ home: app.getPath("home"), drives: await removableDrives().catch(() => []) }));
