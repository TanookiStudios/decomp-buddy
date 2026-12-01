// Full Controller Setup: the in-app file browser that stands in for the system's Open / Save windows when a controller
// is being used or Big Picture Mode is on (a native window can't be driven with a pad). These are the parts that
// don't need Electron: listing a folder, the places to start from, and checking what the page picked.
import fs from "node:fs";
import path from "node:path";

const MAX = 600; // a folder with thousands of files lists the first 600 (folders first), with a note

// The file types an Open window's filters allow, lower case, or null for any ("*", or no filters).
export function extsOf(filters) {
  const all = (filters || []).flatMap((f) => f.extensions || []).map((e) => String(e).toLowerCase());
  return !all.length || all.includes("*") ? null : new Set(all);
}

// One folder: its sub-folders, then the files that fit (none when only a folder can be picked). Hidden ones are skipped.
export function listFolder(dir, { foldersOnly = false, exts = null } = {}) {
  const abs = path.resolve(dir), want = exts && new Set([...exts].map((e) => String(e).toLowerCase()));
  const entries = [];
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name.startsWith(".") || /^(\$RECYCLE\.BIN|System Volume Information)$/i.test(e.name)) continue;
    const p = path.join(abs, e.name);
    let folder = e.isDirectory();
    if (e.isSymbolicLink()) { try { folder = fs.statSync(p).isDirectory(); } catch { continue; } }
    if (!folder && (foldersOnly || (want && !want.has(path.extname(e.name).slice(1).toLowerCase())))) continue;
    entries.push({ name: e.name, path: p, folder });
  }
  entries.sort((a, b) => (b.folder - a.folder) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  const parent = path.dirname(abs);
  return { dir: abs, parent: parent === abs ? null : parent, entries: entries.slice(0, MAX), more: Math.max(0, entries.length - MAX) };
}

// Where browsing can start: home, Desktop / Downloads / Documents if they exist, removable drives, and on Windows
// every drive letter.
export function pickerRoots({ platform = process.platform, home, drives = [], exists = fs.existsSync }) {
  const out = [{ label: "Home", path: home }];
  for (const n of ["Desktop", "Downloads", "Documents", "Games"]) { const p = path.join(home, n); if (exists(p)) out.push({ label: n, path: p }); }
  if (platform === "win32") for (const l of "CDEFGHIJKLMNOPQRSTUVWXYZ") { const p = `${l}:\\`; if (exists(p)) out.push({ label: `Drive ${l}:`, path: p }); }
  else out.push({ label: "Whole Computer", path: "/" });
  for (const d of drives) if (!out.some((o) => o.path === d.path)) out.push({ label: d.label, path: d.path });
  return out;
}

// What the page picked, checked and shaped like Electron's dialog result. Anything that doesn't fit is a cancel.
export function checkPicked(kind, props = [], picked) {
  const list = (Array.isArray(picked) ? picked : []).filter((p) => typeof p === "string" && path.isAbsolute(p));
  if (kind === "save") {
    const p = list[0];
    return p && fs.existsSync(path.dirname(p)) && !(fs.existsSync(p) && fs.statSync(p).isDirectory()) ? { canceled: false, filePath: p } : { canceled: true, filePath: undefined };
  }
  const wantDir = props.includes("openDirectory");
  const ok = list.filter((p) => { try { return fs.statSync(p).isDirectory() === wantDir; } catch { return false; } });
  const paths = props.includes("multiSelections") ? ok : ok.slice(0, 1);
  return paths.length ? { canceled: false, filePaths: paths } : { canceled: true, filePaths: [] };
}
