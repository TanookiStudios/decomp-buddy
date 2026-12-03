// Add-ons in the main process: where they live, installing and removing them, serving their files over dbaddon://,
// their own small storage, and DecompBuddy.net.fetch. The rules themselves are in src/addons.js.
//
// userData/addons/<id>/        an installed add-on (copied in; the original file or download isn't kept)
// userData/addons/state.json   { off: [ids], dev: [folders] }: switched-off add-ons, and folders loaded for developing
// userData/addon-data/<id>.json  what the add-on saved with DecompBuddy.storage
import { app, ipcMain, protocol, dialog, shell, BrowserWindow, Notification } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import AdmZip from "adm-zip";
import crypto from "node:crypto";
import { parseManifest, checkFiles, addonCsp, fetchAllowed, cleanHeaders, githubRepo, MIME, LIMITS, mbOf, extOf, safeRel, ID_RE } from "../addons.js";
import { kiosk } from "./window.js";
import { here } from "./core.js";

// Before the app is ready: dbaddon:// is a real web origin (so the frame's own scripts and pictures load), and nothing more.
protocol.registerSchemesAsPrivileged([{ scheme: "dbaddon", privileges: { standard: true, secure: true } }]);

const root = () => path.join(app.getPath("userData"), "addons");
const dataDir = () => path.join(app.getPath("userData"), "addon-data");
const stateFile = () => path.join(root(), "state.json");
// sources: id -> where it was installed from (a GitHub/GitLab link, or the official list), for Add-On Updates.
const readState = () => { try { const s = JSON.parse(fs.readFileSync(stateFile(), "utf8")); return { off: Array.isArray(s.off) ? s.off : [], dev: Array.isArray(s.dev) ? s.dev : [], sources: s.sources && typeof s.sources === "object" ? s.sources : {} }; } catch { return { off: [], dev: [], sources: {} }; } };
const writeState = (s) => { fs.mkdirSync(root(), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(s, null, 1)); };

// Every add-on this computer has: installed ones, then folders loaded for developing (those win, so a developer can
// work on a copy of something installed). A broken one is listed with its problem instead of vanishing.
export function allAddons() {
  const st = readState(), out = new Map();
  const add = (dir, dev) => {
    try { const m = parseManifest(fs.readFileSync(path.join(dir, "addon.json"), "utf8")); out.set(m.id, { ...m, dir, dev, on: !st.off.includes(m.id) }); }
    catch (err) { const id = `broken-${path.basename(dir)}`; out.set(id, { id, name: path.basename(dir), dir, dev, on: false, error: err.message }); }
  };
  if (fs.existsSync(root())) for (const e of fs.readdirSync(root(), { withFileTypes: true })) if (e.isDirectory() && ID_RE.test(e.name)) add(path.join(root(), e.name), false);
  for (const d of st.dev) if (fs.existsSync(path.join(d, "addon.json"))) add(d, true);
  return [...out.values()];
}
const byId = (id) => allAddons().find((a) => a.id === id && !a.error);
// Where an installed add-on came from: "list" (the Official Add-On List), a GitHub/GitLab link, or null (a folder).
export const installedFrom = (id) => readState().sources[id] ?? null;

// dbaddon://<id>/<file>: only files inside that add-on's folder, only web types, always with its walls (addonCsp).
// /__db/sdk.js is the SDK every add-on loads, served from the app itself so it can't be swapped.
const SDK = path.join(here, "renderer", "addon-sdk.js");
export function registerAddonProtocol() {
  protocol.handle("dbaddon", async (req) => {
    const u = new URL(req.url), a = byId(u.hostname);
    const no = (code = 404) => new Response("", { status: code });
    if (!a || !a.on) return no();
    let rel = decodeURIComponent(u.pathname.replace(/^\/+/, "")) || a.entry;
    const headers = { "Content-Security-Policy": addonCsp(a), "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" };
    if (rel === "__db/sdk.js") return new Response(fs.readFileSync(SDK), { headers: { ...headers, "Content-Type": MIME.js } });
    if (!safeRel(rel) || !MIME[extOf(rel)]) return no();
    const file = path.join(a.dir, rel);
    if (!file.startsWith(path.resolve(a.dir) + path.sep)) return no();
    try {
      const real = fs.realpathSync(file); // a link pointing outside the add-on is refused too
      if (!real.startsWith(fs.realpathSync(a.dir) + path.sep)) return no();
      return new Response(fs.readFileSync(real), { headers: { ...headers, "Content-Type": MIME[extOf(rel)] } });
    } catch { return no(); }
  });
}

// ---- installing: look first (the player sees what it is and which websites it uses), then install ----
const staged = new Map(); // token -> { dir, manifest }
function filesIn(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name), rel = path.relative(base, p).split(path.sep).join("/");
    if (e.isSymbolicLink()) throw new Error(`"${rel}" is a link; add-ons can't contain links.`);
    if (e.isDirectory()) filesIn(p, base, out); else out.push({ path: rel, size: fs.statSync(p).size });
  }
  return out;
}
// A zip may hold the add-on at its top or inside one folder (GitHub's own zips do that).
function unzipTo(buf, dest) {
  const zip = new AdmZip(buf), entries = zip.getEntries().filter((e) => !e.isDirectory && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.entryName));
  const top = entries.some((e) => e.entryName === "addon.json") ? "" : (entries.find((e) => /^[^/]+\/addon\.json$/.test(e.entryName))?.entryName.split("/")[0] ?? "") + "/";
  if (top === "/") throw new Error("There's no addon.json in this zip.");
  const files = entries.filter((e) => e.entryName.startsWith(top)).map((e) => ({ e, path: e.entryName.slice(top.length), size: e.header.size }));
  checkFiles(files);
  for (const f of files) { const to = path.join(dest, ...f.path.split("/")); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, f.e.getData()); }
}
// The official list's install: a zip at a known address, refused unless its SHA-256 is exactly the one the list was
// scanned with (the list is built by Decomp Buddy's own publish run, src/addonlist.js).
const TEST_LIST = process.env.DECOMP_HEADLESS && process.env.DECOMP_ADDONS_LIST; // test harness: a local list file
const LIST_HOSTS = /^(github\.com|codeload\.github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com|gitlab\.com|files\.decompbuddy\.com)$/;
async function listedZip({ url, sha256 }) {
  const u = new URL(url), testServer = TEST_LIST && u.protocol === "http:" && u.hostname === "127.0.0.1"; // test harness only
  if ((!testServer && (u.protocol !== "https:" || !LIST_HOSTS.test(u.hostname))) || !/^[0-9a-f]{64}$/.test(sha256 || "")) throw new Error("That isn't an add-on from the official list.");
  const r = await fetch(url, { headers: { "User-Agent": "Decomp-Buddy" }, signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw new Error(`The download answered ${r.status}.`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > LIMITS.bytes * 2) throw new Error("This add-on's download is too big.");
  if (crypto.createHash("sha256").update(buf).digest("hex") !== sha256) throw new Error("This download isn't the one that was checked for the list, so it wasn't installed.");
  return buf;
}
async function stageFrom(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "db-addon-"));
  try {
    const gh = typeof source === "string" && githubRepo(source);
    if (source && typeof source === "object") unzipTo(await listedZip(source), dir);
    else if (gh) unzipTo(await githubZip(gh), dir);
    else if (fs.statSync(source).isDirectory()) { const files = filesIn(source); checkFiles(files); for (const f of files) { const to = path.join(dir, f.path); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(source, f.path), to); } }
    else if (/\.zip$/i.test(source)) { if (fs.statSync(source).size > LIMITS.bytes * 2) throw new Error("This zip is too big for an add-on."); unzipTo(fs.readFileSync(source), dir); }
    else throw new Error("Choose an add-on's folder or its .zip file.");
    const manifest = parseManifest(fs.readFileSync(path.join(dir, "addon.json"), "utf8"));
    if (!fs.existsSync(path.join(dir, manifest.entry))) throw new Error(`addon.json names ${manifest.entry}, but it isn't in the add-on.`);
    return { dir, manifest };
  } catch (err) { fs.rmSync(dir, { recursive: true, force: true }); throw err; }
}
// The latest release's .zip with "addon" in its name, else the project's main branch as GitHub zips it.
async function githubZip({ owner, repo }) {
  const h = { "User-Agent": "Decomp-Buddy", Accept: "application/vnd.github+json" };
  const get = async (url, opts) => { const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(600000), ...opts }); if (!r.ok) throw new Error(r.status === 404 ? "GitHub has no such project (or it's private)." : `GitHub answered ${r.status}.`); return r; };
  let url = `https://api.github.com/repos/${owner}/${repo}/zipball`;
  try { const rel = await (await get(`https://api.github.com/repos/${owner}/${repo}/releases/latest`)).json(); const a = (rel.assets || []).find((x) => /addon.*\.zip$|\.dbaddon\.zip$/i.test(x.name)); if (a) url = a.browser_download_url; } catch {}
  const r = await get(url, { headers: { ...h, Accept: "application/octet-stream" } });
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > LIMITS.bytes * 2) throw new Error("This add-on's download is too big.");
  return buf;
}

const locked = () => { if (kiosk.locked) throw new Error("Add-ons can't be changed while Kiosk Mode is locked."); };
ipcMain.handle("addons:list", () => { const src = readState().sources; return allAddons().map(({ dir, ...a }) => ({ ...a, folder: a.dev ? dir : undefined, source: src[a.id] || null })); });

// ---- Official Add-On List (tanookistudios.com/decomp-buddy/addons.json), and Add-On Updates ----
// The list: reviewed by Maddie, virus-scanned and pinned to one file each by the publish run.
ipcMain.handle("addons:official", async () => {
  const j = TEST_LIST ? JSON.parse(fs.readFileSync(TEST_LIST, "utf8"))
    : await fetch("https://tanookistudios.com/decomp-buddy/addons.json", { signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return Array.isArray(j?.addons) ? j.addons.filter((a) => ID_RE.test(a.id || "") && /^[0-9a-f]{64}$/.test(a.sha256 || "")) : [];
});
// Newer versions for add-ons installed from a GitHub link: the newest release's tag, once a day at most per add-on.
const updateSeen = new Map();
ipcMain.handle("addons:github-latest", async () => {
  const out = {}, src = readState().sources;
  for (const a of allAddons().filter((x) => !x.dev && !x.error && githubRepo(src[x.id] || ""))) {
    const hit = updateSeen.get(a.id); if (hit && Date.now() - hit.at < 86400000) { if (hit.version) out[a.id] = hit.version; continue; }
    const { owner, repo } = githubRepo(src[a.id]);
    const rel = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, { headers: { "User-Agent": "Decomp-Buddy", Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const version = String(rel?.tag_name || "").replace(/^v/i, "") || null;
    updateSeen.set(a.id, { at: Date.now(), version }); if (version) out[a.id] = version;
  }
  return out;
});
ipcMain.handle("addons:pick", async (e, { folder }) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), folder ? { properties: ["openDirectory"] } : { properties: ["openFile"], filters: [{ name: "Add-on", extensions: ["zip"] }] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("addons:inspect", async (_e, { source }) => {
  locked();
  const { dir, manifest } = await stageFrom(source), token = Math.random().toString(36).slice(2);
  for (const [t, s] of staged) { fs.rmSync(s.dir, { recursive: true, force: true }); staged.delete(t); } // one at a time
  staged.set(token, { dir, manifest, source: source && typeof source === "object" ? "list" : githubRepo(source) ? String(source).trim() : null });
  const have = byId(manifest.id);
  return { token, manifest, replaces: have ? { version: have.version, dev: have.dev } : null };
});
ipcMain.handle("addons:install", (_e, { token }) => {
  locked();
  const s = staged.get(token); if (!s) throw new Error("Look at the add-on again first.");
  staged.delete(token);
  const dest = path.join(root(), s.manifest.id);
  fs.mkdirSync(root(), { recursive: true });
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(s.dir, dest, { recursive: true }); fs.rmSync(s.dir, { recursive: true, force: true });
  const st = readState(); st.off = st.off.filter((x) => x !== s.manifest.id);
  if (s.source) st.sources[s.manifest.id] = s.source; else delete st.sources[s.manifest.id];
  writeState(st);
  return s.manifest;
});
ipcMain.handle("addons:cancel", () => { for (const [t, s] of staged) { fs.rmSync(s.dir, { recursive: true, force: true }); staged.delete(t); } return true; });
ipcMain.handle("addons:toggle", (_e, { id, on }) => { locked(); const st = readState(); st.off = st.off.filter((x) => x !== id); if (!on) st.off.push(id); writeState(st); return true; });
// Remove: an installed add-on goes to the Trash (with what it saved); a developer's folder is only forgotten, never touched.
ipcMain.handle("addons:remove", async (_e, { id }) => {
  locked();
  const a = allAddons().find((x) => x.id === id); if (!a) return false;
  const st = readState();
  if (a.dev) st.dev = st.dev.filter((d) => d !== a.dir);
  else { await shell.trashItem(a.dir); const d = path.join(dataDir(), `${id}.json`); if (fs.existsSync(d)) await shell.trashItem(d); }
  st.off = st.off.filter((x) => x !== id); writeState(st);
  return true;
});

// ---- developers: load a folder in place, and reload it when its files change ----
const watchers = new Map();
function watchDev(win) {
  for (const w of watchers.values()) w.close(); watchers.clear();
  for (const a of allAddons().filter((x) => x.dev && !x.error)) {
    let t; try { watchers.set(a.id, fs.watch(a.dir, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => { if (!win.isDestroyed()) win.webContents.send("addons:changed", { id: a.id }); }, 250); })); } catch {}
  }
}
ipcMain.handle("addons:dev-add", (e, { folder }) => {
  locked();
  parseManifest(fs.readFileSync(path.join(folder, "addon.json"), "utf8")); // a clear error now, not a broken entry later
  checkFiles(filesIn(folder));
  const st = readState(); if (!st.dev.includes(folder)) st.dev.push(folder); writeState(st);
  watchDev(BrowserWindow.fromWebContents(e.sender));
  return true;
});
ipcMain.handle("addons:dev-watch", (e) => { watchDev(BrowserWindow.fromWebContents(e.sender)); return true; });

// ---- DecompBuddy.storage: a small JSON box per add-on ----
const dataOf = (id) => { try { return JSON.parse(fs.readFileSync(path.join(dataDir(), `${id}.json`), "utf8")); } catch { return {}; } };
ipcMain.handle("addons:storage-get", (_e, { id, key }) => (byId(id) ? dataOf(id)[String(key)] ?? null : null));
ipcMain.handle("addons:storage-set", (_e, { id, key, value }) => {
  if (!byId(id)) throw new Error("No such add-on.");
  const d = dataOf(id); if (value === null || value === undefined) delete d[String(key)]; else d[String(key).slice(0, 200)] = value;
  const text = JSON.stringify(d);
  if (Buffer.byteLength(text) > LIMITS.storage) throw new Error(`This add-on's storage is full (${mbOf(LIMITS.storage)}).`);
  fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(path.join(dataDir(), `${id}.json`), text);
  return true;
});

// ---- DecompBuddy.net.fetch: only the websites the add-on named, GET or POST, text back ----
ipcMain.handle("addons:fetch", async (_e, { id, url, method = "GET", headers, body, as = "text" }) => {
  const a = byId(id);
  if (!a || !a.on) throw new Error("No such add-on.");
  if (!fetchAllowed(a, url)) throw new Error(`${a.name} can only reach ${a.hosts.join(", ") || "no websites"}.`);
  if (!["GET", "POST"].includes(method)) throw new Error("Only GET and POST.");
  const r = await fetch(url, { method, headers: cleanHeaders(headers), body: method === "POST" && typeof body === "string" ? body.slice(0, LIMITS.postBytes) : undefined, redirect: "manual", signal: AbortSignal.timeout(LIMITS.fetchSeconds * 1000) });
  if (r.status >= 300 && r.status < 400) { const to = r.headers.get("location"); return { status: r.status, headers: { location: to || "" }, body: "" }; } // a redirect is the add-on's to follow, through the same check
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > LIMITS.fetchBytes) throw new Error(`That answer is bigger than ${mbOf(LIMITS.fetchBytes)}.`);
  return { status: r.status, headers: { "content-type": r.headers.get("content-type") || "" }, body: buf.toString(as === "base64" ? "base64" : "utf8") };
});

// ---- files the player picks: DecompBuddy.files.open / .save. The player chooses every file in the system's own
// window; an add-on never sees a path or anything else on the disk. Each one it opened or saved gets a ref (a random
// name, this session only, for that add-on only): a Game Setup panel can offer that file for a row (setup.attach),
// and the app, never the add-on, turns the ref back into the file after the player says yes.
const fileRefs = new Map(); // ref -> { id, path }
function refFor(id, file) {
  if (fileRefs.size >= 500) fileRefs.delete(fileRefs.keys().next().value);
  const ref = crypto.randomBytes(16).toString("hex"); fileRefs.set(ref, { id, path: file }); return ref;
}
ipcMain.handle("addons:file-ref", (_e, { id, ref }) => {
  const r = fileRefs.get(String(ref || "")); if (!r || r.id !== id || !byId(id)?.on) return null;
  try { const st = fs.statSync(r.path); return st.isFile() ? { path: r.path, name: path.basename(r.path), size: st.size } : null; } catch { return null; }
});
// Test harness only: a ref for a file the smoke made (a real one comes from the player's own file window).
if (process.env.DECOMP_HEADLESS && process.env.DECOMP_TEST_FILE_REFS) ipcMain.handle("addons:test-ref", (_e, { id, file }) => refFor(id, String(file)));
const addonWin = (e) => BrowserWindow.fromWebContents(e.sender);
ipcMain.handle("addons:file-open", async (e, { id, accept = [], as = "text" }) => {
  const a = byId(id); if (!a || !a.on) throw new Error("No such add-on.");
  const exts = (Array.isArray(accept) ? accept : []).map((x) => String(x).replace(/^\./, "").toLowerCase()).filter((x) => /^[a-z0-9]{1,10}$/.test(x)).slice(0, 20);
  const r = await dialog.showOpenDialog(addonWin(e), { title: `${a.name} would like a file`, properties: ["openFile"], filters: exts.length ? [{ name: "Files", extensions: exts }] : [] });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0], size = fs.statSync(f).size;
  if (size > LIMITS.fileOpen) throw new Error(`That file is bigger than ${mbOf(LIMITS.fileOpen)}.`);
  const buf = fs.readFileSync(f);
  return { name: path.basename(f), size, data: buf.toString(as === "base64" ? "base64" : "utf8"), ref: refFor(id, f) };
});
ipcMain.handle("addons:file-save", async (e, { id, name, data, encoding = "text", withRef = false }) => {
  const a = byId(id); if (!a || !a.on) throw new Error("No such add-on.");
  const buf = Buffer.from(String(data ?? ""), encoding === "base64" ? "base64" : "utf8");
  if (buf.length > LIMITS.fileSave) throw new Error(`That file is bigger than ${mbOf(LIMITS.fileSave)}.`);
  const r = await dialog.showSaveDialog(addonWin(e), { title: `Save from ${a.name}`, defaultPath: path.join(app.getPath("downloads"), path.basename(String(name || "file.txt")).replace(/[\\/:*?"<>|]/g, "_").slice(0, 120)) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, buf);
  return withRef ? { name: path.basename(r.filePath), ref: refFor(id, r.filePath) } : path.basename(r.filePath);
});
// A desktop notification, at most one every 10 seconds per add-on.
const lastNote = new Map();
ipcMain.handle("addons:notify", (_e, { id, title, body }) => {
  const a = byId(id); if (!a || !a.on) throw new Error("No such add-on.");
  if (Date.now() - (lastNote.get(id) || 0) < LIMITS.noteSeconds * 1000) throw new Error(`One notification every ${LIMITS.noteSeconds} seconds.`);
  lastNote.set(id, Date.now());
  if (!process.env.DECOMP_HEADLESS && Notification.isSupported()) new Notification({ title: `${a.name}: ${String(title || "").slice(0, 60)}`, body: String(body || "").slice(0, 200), silent: false }).show();
  return true;
});

// A frame that has held an add-on can only ever show that same add-on: it can't navigate itself to another add-on's
// page or to any website and keep the first one's place (the page answers questions by which frame asks).
app.on("web-contents-created", (_e, wc) => {
  const owner = new Map(); // frame -> the add-on id it was first opened for
  wc.on("will-frame-navigate", (ev) => {
    let to; try { to = new URL(ev.url); } catch { ev.preventDefault(); return; }
    if (ev.isMainFrame) { if (to.protocol === "dbaddon:") ev.preventDefault(); return; }
    const key = ev.frame?.frameTreeNodeId, was = owner.get(key);
    if (was && (to.protocol !== "dbaddon:" || to.hostname !== was)) { ev.preventDefault(); return; }
    if (to.protocol === "dbaddon:") owner.set(key, to.hostname);
  });
});
