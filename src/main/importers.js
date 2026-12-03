// Import From Another Launcher: games installed by Quiver Launcher or RecompLauncher join Installed Games where they
// are (nothing is copied or moved), with their play time, last played, favorites and version carried over. Each one is
// adopted the same way as Adopt A Folder (gametools.js adoptManifest), so Play, Update, Check and Saves all work.
import { ipcMain } from "electron";
import fs from "node:fs";
import path from "node:path";
import { findLaunchers, readAny, matchCatalog, repoKey } from "../importers.js";
import { adoptManifest, detectTarget } from "../gametools.js";
import { readManifests } from "../installhtml.js";
import { hostTarget } from "../targets.js";
import { MANIFEST } from "../setup.js";
import { logTo, loadSettings, saveSettings, libraryDirs, state } from "./core.js";
import { showOpen } from "./picker.js";

// Quiver's catalog apps don't record their repository on disk: one public list (no player data sent) maps slug -> repo.
async function quiverRepos(fetchImpl = fetch) {
  const out = new Map(); let cursor = null;
  for (let page = 0; page < 30; page++) {
    const r = await fetchImpl(`https://api.quiverlauncher.com/api/v1/release-status?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`Quiver Launcher's app list answered ${r.status}`);
    const d = await r.json();
    for (const i of d.items || []) { const k = repoKey(i.repository, { provider: i.provider, host: i.host }); if (k) for (const id of [i.slug, i.id, i.catalogId]) if (id) out.set(id, k); }
    if (d.isDone || !d.nextCursor) break; cursor = d.nextCursor;
  }
  return out;
}

export async function importGames(found, { log = () => {}, fetchImpl = fetch } = {}) {
  const s = loadSettings(), imported = [], skipped = [];
  const mine = new Set(libraryDirs(s).flatMap((d) => readManifests(d)).map((m) => repoKey(m.repoUrl || m.repo)).filter(Boolean));
  if (found.games.some((g) => !g.repo && g.slug)) {
    try { const map = await quiverRepos(fetchImpl); for (const g of found.games) if (!g.repo) g.repo = map.get(g.slug) || map.get(g.id) || null; }
    catch (e) { log(`Couldn't reach Quiver Launcher's app list (${e.message}); its catalog games can't be matched right now.`); }
  }
  const parents = new Set();
  for (const g of found.games) {
    const name = g.displayName || g.name;
    if (!g.folder || !fs.existsSync(g.folder) || !fs.statSync(g.folder).isDirectory()) { skipped.push({ name, why: "Its folder isn't there - maybe on a drive that's unplugged" }); continue; }
    if (fs.existsSync(path.join(g.folder, MANIFEST))) { skipped.push({ name, why: "Already in Decomp Buddy" }); continue; }
    const cg = matchCatalog(g, state.catalogGames);
    if (!cg) { skipped.push({ name, why: g.repo ? "Decomp Buddy doesn't list this one" : "Its project couldn't be found" }); continue; }
    const key = repoKey(cg.repoUrl);
    if (mine.has(key)) { skipped.push({ name, why: "You already have this game in Decomp Buddy" }); continue; }
    const m = adoptManifest({ folderName: path.basename(g.folder), game: cg, target: detectTarget(g.folder) || hostTarget(), executable: g.exe });
    m.statusDetail = `Imported from ${found.launcher}. Your files stayed where they were.`;
    m.release.tag = g.tag; // so Update knows which version is already here
    if (g.lastPlayed) m.lastPlayed = g.lastPlayed;
    if (g.playMinutes) m.playMinutes = g.playMinutes;
    if (Object.keys(g.playByDay).length) m.playByDay = g.playByDay;
    if (g.launchArgs) m.launchArgs = g.launchArgs;
    if (g.displayName) m.displayName = g.displayName;
    if (g.hidden) m.hidden = true;
    const tags = [...new Set([...(g.favorite ? ["Favorites"] : []), ...g.tags])].slice(0, 20);
    if (tags.length) m.tags = tags;
    try { fs.writeFileSync(path.join(g.folder, MANIFEST), JSON.stringify(m, null, 2)); }
    catch (e) { skipped.push({ name, why: `Couldn't write in its folder (${e.code || e.message})` }); continue; }
    mine.add(key); parents.add(path.dirname(g.folder)); imported.push({ name, title: cg.title });
  }
  // The Library looks one level into each of its folders: add the other launcher's folders it doesn't know yet.
  const s2 = loadSettings(), known = libraryDirs(s2).map((d) => path.resolve(d));
  const add = [...parents].filter((p) => !known.includes(path.resolve(p)));
  if (add.length) { s2.libraryFolders = [...new Set([...(s2.libraryFolders || []), ...add])]; saveSettings(s2); }
  log(`Imported ${imported.length} of ${found.games.length} game(s) from ${found.launcher}${skipped.length ? `; skipped: ${skipped.map((x) => `${x.name} (${x.why})`).join(", ")}` : ""}.`);
  return { launcher: found.launcher, imported, skipped };
}

const summary = (f) => ({ key: f.key, launcher: f.launcher, dir: f.dir, count: f.games.length });
// Launchers on this computer with games, minus ones already imported or waved off (the Installed screen's card).
ipcMain.handle("import:find", () => {
  const asked = loadSettings().importAsked || {};
  return findLaunchers().map((f) => ({ ...summary(f), asked: !!asked[f.key] }));
});
ipcMain.handle("import:run", async (e, { key } = {}) => {
  const f = findLaunchers().find((x) => x.key === key); if (!f) throw new Error("That launcher isn't on this computer any more.");
  const r = await importGames(f, { log: (m) => logTo(e.sender, m) });
  const s = loadSettings(); s.importAsked = { ...(s.importAsked || {}), [key]: true }; saveSettings(s);
  return r;
});
ipcMain.handle("import:notNow", (_e, { key } = {}) => { const s = loadSettings(); s.importAsked = { ...(s.importAsked || {}), [String(key)]: true }; saveSettings(s); return true; });
// A portable copy keeps its data beside its program: the player points at that folder.
ipcMain.handle("import:pick", async (e) => {
  const r = await showOpen(e, { title: "The other launcher's folder (portable copies keep a \"data\" folder beside the program)", properties: ["openDirectory"] });
  if (r.canceled) return null;
  const f = readAny(r.filePaths[0]);
  if (!f) throw new Error("No Quiver Launcher or RecompLauncher games list in that folder.");
  if (!f.games.length) throw new Error(`${f.launcher} has no games installed there.`);
  return importGames(f, { log: (m) => logTo(e.sender, m) });
});
