// Bring games over from other launchers (Quiver Launcher, RecompLauncher) without starting fresh: read their own
// library files (plain JSON, written whole by both, so safe to read while they run), and hand back one plain list
// the main process adopts in place. Nothing here writes anywhere or touches the network.
// Formats read from their source, Dec 2026: RecompLauncher 0.90-0.95 (library.json format 4), Quiver 4.0 (library.json +
// installs.json) and Quiver 3.x (apps.json / games.json).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addPlay } from "./playtime.js";

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return null; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const iso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
// A Windows path written on Windows, read anywhere: only the program's own name is kept as a hint.
const exeName = (e) => (typeof e === "string" && e && !/[*?]/.test(e) ? e.split(/[\\/]/).pop() : null);

// Where each launcher keeps its data on this computer, most likely first.
export function launcherDirs({ platform = process.platform, home = os.homedir(), env = process.env } = {}) {
  const roaming = platform === "win32" ? env.APPDATA || path.join(home, "AppData", "Roaming") : null;
  const local = platform === "win32" ? env.LOCALAPPDATA || path.join(home, "AppData", "Local") : null;
  const share = env.XDG_DATA_HOME || path.join(home, ".local", "share");
  const base = platform === "win32" ? roaming : platform === "darwin" ? path.join(home, "Library", "Application Support") : share;
  return {
    recomplauncher: [path.join(base, "com.recomplauncher.app"), ...(platform === "linux" ? [path.join(home, ".var", "app", "com.recomplauncher.RecompLauncher", "data", "com.recomplauncher.app")] : [])],
    quiver: [...(env.QUIVER_DATA ? [env.QUIVER_DATA] : []), path.join(base, "com.quiverlauncher.app"), path.join(platform === "win32" ? local : base, "QuiverLauncher")],
  };
}

// "owner/repo", "gitlab:group/project", "https://github.com/o/r" ... -> "github.com/o/r" (lowercase), or null.
export function repoKey(r, { provider = null, host = null } = {}) {
  if (!r || typeof r !== "string") return null;
  let s = r.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const url = s.match(/^https?:\/\/([^/]+)\/(.+)$/i);
  if (url) return `${url[1]}/${url[2]}`.toLowerCase().replace(/^www\./, "");
  const pre = s.match(/^(github|gitlab|forgejo|gitea|codeberg|sourceforge):(.+)$/i);
  let p = (provider || "github").toLowerCase();
  if (pre) { p = pre[1].toLowerCase(); s = pre[2]; }
  if (p === "sourceforge") return null; // we don't list SourceForge projects
  if (p === "forgejo" || p === "gitea") return s.includes("/") ? s.toLowerCase() : null; // host/owner/name
  if (p === "codeberg") return `codeberg.org/${s}`.toLowerCase();
  const h = host || (p === "gitlab" ? "gitlab.com" : "github.com");
  return s.split("/").length >= 2 ? `${h}/${s}`.toLowerCase() : null;
}

// RecompLauncher: one library.json; favorites, hidden games and renames live in settings.ui.
export function readRecompLauncher(dir) {
  const lib = readJson(path.join(dir, "library.json"));
  if (!lib || typeof lib.installed !== "object" || !lib.installed) return null;
  const ui = lib.settings?.ui || {}, favs = new Set(ui.favs || []), hidden = new Set(ui.hidden || []);
  return Object.entries(lib.installed).map(([id, g]) => {
    let byDay = {};
    for (const s of Array.isArray(g.sessions) ? g.sessions : []) if (Array.isArray(s) && s[0] > 0 && s[1] > 0) byDay = addPlay(byDay, s[0] * 1000, (s[0] + s[1]) * 1000);
    return {
      launcher: "RecompLauncher", id, name: ui.names?.[id] || g.name || id, displayName: ui.names?.[id] || null,
      repo: repoKey(g.repo), folder: typeof g.path === "string" ? g.path : null, exe: exeName(g.exe), tag: g.tag || null,
      playMinutes: Math.round((g.played_secs || 0) / 60), lastPlayed: iso((g.last_played || 0) * 1000), playByDay: byDay,
      favorite: favs.has(id), hidden: hidden.has(id), launchArgs: typeof g.args === "string" ? g.args.trim() : "", tags: [],
    };
  });
}

// Quiver 4: library.json (what's on the shelf) + installs.json (what's installed, keyed by the shelf item's id).
// Catalog apps don't record their repository on disk: `slug` is kept so the caller can look it up.
function readQuiver4(dir) {
  const lib = readJson(path.join(dir, "library.json")), installs = readJson(path.join(dir, "installs.json"));
  if (!Array.isArray(lib) || !installs || typeof installs !== "object") return null;
  const cat = readJson(path.join(dir, "catalog.json")) || {};
  const apps = readJson(path.join(dir, "apps-folder.json"))?.path || path.join(dir, "apps");
  const out = [];
  for (const item of lib) {
    const ins = item && !item.removed ? installs[item.id] : null;
    if (!ins || !(ins.dir || ins.folder)) continue;
    const folder = ins.dir || path.join(apps, ins.folder);
    const repo = item.custom ? repoKey(item.custom.repository, { provider: item.custom.provider, host: item.custom.host }) : /^(github|gitlab|gitea|forgejo|codeberg):/.test(item.id || "") ? repoKey(item.id) : null;
    let tag = ins.version || null;
    if (!tag) try { tag = fs.readFileSync(path.join(folder, ".quiver-version"), "utf8").trim() || null; } catch {}
    const cmd = typeof ins.launch?.command === "string" ? ins.launch.command : "";
    out.push({
      launcher: "Quiver Launcher", id: item.id, slug: item.slug || cat[item.id]?.slug || null, name: item.overrides?.name || item.custom?.name || cat[item.id]?.name || item.slug || item.id,
      displayName: item.overrides?.name || null, repo, folder, exe: exeName(ins.launch?.executable || ins.executables?.[0]), tag,
      playMinutes: Math.round((ins.playTime || 0) / 60), lastPlayed: iso(ins.lastPlayed), playByDay: {}, favorite: false, hidden: false,
      // Steam-style "wrapper %command% args": only what comes after %command% is arguments to the game itself.
      launchArgs: cmd.includes("%command%") ? cmd.split("%command%").pop().trim() : "", tags: Array.isArray(item.overrides?.tags) ? item.overrides.tags.filter((t) => typeof t === "string") : [],
    });
  }
  return out;
}

// Quiver 3.x: apps.json (older: games.json), camelCase or PascalCase keys; the version is in each folder's version.txt.
function readQuiver3(dir) {
  const list = readJson(path.join(dir, "apps.json")) || readJson(path.join(dir, "games.json"));
  const arr = Array.isArray(list) ? list : Array.isArray(list?.apps) ? list.apps : Array.isArray(list?.Apps) ? list.Apps : null;
  if (!arr) return null;
  const set = readJson(path.join(dir, "settings.json")) || {};
  const pick = (o, k) => o?.[k] ?? o?.[k[0].toUpperCase() + k.slice(1)];
  const appsPath = pick(set, "appsPath") || path.join(dir, "Apps");
  return arr.map((a) => {
    const folder = pick(a, "installPath") || (pick(a, "folderName") ? path.join(path.isAbsolute(appsPath) ? appsPath : path.join(dir, appsPath), pick(a, "folderName")) : null);
    let tag = null; try { tag = fs.readFileSync(path.join(folder, "version.txt"), "utf8").trim(); } catch {}
    const src = String(pick(a, "repositorySource") || "github").toLowerCase();
    return { launcher: "Quiver Launcher", id: pick(a, "catalogEntryId") || pick(a, "name"), name: pick(a, "name") || "", displayName: null,
      repo: repoKey(pick(a, "repository"), { provider: src.includes("lab") ? "gitlab" : "github" }), folder, exe: null, tag: tag && tag !== "0.0.0" ? tag : null,
      playMinutes: 0, lastPlayed: null, playByDay: {}, favorite: false, hidden: false, launchArgs: "", tags: Array.isArray(pick(a, "tags")) ? pick(a, "tags") : [] };
  }).filter((g) => g.folder);
}

export const readQuiver = (dir) => readQuiver4(dir) || readQuiver3(dir);

// Which launcher a data folder belongs to (a portable copy keeps it next to its program, so the player may point at it).
export function readAny(dir) {
  const rl = readRecompLauncher(dir); if (rl) return { launcher: "RecompLauncher", dir, games: rl };
  const q = readQuiver(dir); if (q) return { launcher: "Quiver Launcher", dir, games: q };
  for (const sub of ["data", "Data"]) if (isDir(path.join(dir, sub)) && path.basename(dir) !== sub) { const r = readAny(path.join(dir, sub)); if (r) return r; }
  return null;
}

// Every launcher found on this computer with at least one installed game.
export function findLaunchers(opts) {
  const out = [];
  for (const [key, dirs] of Object.entries(launcherDirs(opts))) {
    for (const d of dirs) {
      if (!isDir(d)) continue;
      const games = key === "recomplauncher" ? readRecompLauncher(d) : readQuiver(d);
      if (games?.length) { out.push({ key, launcher: games[0].launcher, dir: d, games }); break; }
    }
  }
  return out;
}

// Our catalog game for one of theirs: by repository, and when one repository holds several games, the closest title.
const words = (t) => new Set(String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w.length > 1));
export function matchCatalog(game, catalogGames) {
  if (!game.repo) return null;
  const hits = catalogGames.filter((g) => g.repoUrl && repoKey(g.repoUrl) === game.repo);
  if (hits.length < 2) return hits[0] || null;
  const mine = words(game.name);
  const score = (g) => [...words(`${g.title} ${g.project || ""}`)].filter((w) => mine.has(w)).length;
  return hits.slice().sort((a, b) => score(b) - score(a))[0];
}
