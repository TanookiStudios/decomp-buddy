// Where does a game keep its saves, when its README doesn't say? After a play session, look for
// save-looking files written during it: in the game folder, and in the usual per-user places
// (AppData, Saved Games, Application Support, ~/.local/share...) under a folder named after the game
// or created while it ran. What it finds is stored as the game's own save paths, in the same shape
// as a README's (facts.save_paths), so backups, restores and sync all use it unchanged.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOST = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";

// Folders that hold saves: the whole folder is the save. Kept tight on purpose (no "user", "profiles"),
// so a whole emulator or settings folder is never swallowed.
const SAVE_DIR = /^(saves?|save[ _-]?data|saved[ _-]?games?|savegames?|save[ _-]?states?|states|memcards?|memory[ _-]?cards?|eeprom|sram)$/i;
// Save files by name or by the extensions consoles and ports use.
const SAVE_FILE = /(^|[^a-z])(save|sav|slot\d|eep|eeprom|sram|memcard|progress)(?![a-z])|\.(sav|srm|eep|fla|sra|mpk|save|dsv|mcd|mcr|gci|state\d*|ss\d)$/i;
// Never saves: logs, caches, crash dumps, screenshots, settings, and Decomp Buddy's own files.
const SKIP = /^(logs?|cache|caches|shaders?|shader[ _-]?cache|pipelines?|crash(es|dumps|reports)?|dumps?|temp|tmp|screenshots?|mods|source|game files|saves backup|node_modules)$/i;
const SKIP_FILE = /\.(log|ini|cfg|toml|lock|tmp|dmp|txt|md)$|^decomp-buddy/i;

// The usual per-user save places on each computer. Only their subfolders that match the game (or were
// made during play) are looked inside, never the whole of AppData.
export function saveRoots({ platform = HOST, home = os.homedir(), env = process.env } = {}) {
  const docs = path.join(home, "Documents");
  if (platform === "windows") {
    const roaming = env.APPDATA || path.join(home, "AppData", "Roaming"), local = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return [roaming, local, path.join(path.dirname(local), "LocalLow"), path.join(home, "Saved Games"), docs, path.join(docs, "My Games")];
  }
  const xdg = [env.XDG_DATA_HOME || path.join(home, ".local", "share"), env.XDG_CONFIG_HOME || path.join(home, ".config")];
  if (platform === "macos") return [path.join(home, "Library", "Application Support"), ...xdg, docs];
  return [...xdg, home, docs];
}

// "Ship of Harkinian", "HarbourMasters/Shipwright", "soh.exe" -> ["shipofharkinian", "shipwright", "soh"...]:
// names a game's own folder is likely to carry. Port words ("recomp", "pc", "port") come off the end.
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
export function nameHints(...names) {
  const out = new Set();
  for (const n of names.flat()) {
    const base = norm(path.basename(String(n || "")).replace(/\.(exe|app|x86_64|appimage|sh|bat)$/i, ""));
    for (const h of [base, base.replace(/(recompiled|recomp|decompiled|decomp|port|native|pc|ex)+$/, "")]) if (h.length >= 4) out.add(h);
  }
  return [...out];
}
const matches = (name, hints) => { const n = norm(name); return n.length >= 4 && hints.some((h) => n.includes(h) || (n.length >= 5 && h.includes(n))); };

const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const stat = (p) => { try { return fs.statSync(p); } catch { return null; } };

// Folders inside the roots worth looking in: named after the game (one or two levels down, for
// "Company/Game"), or made during the session.
export function candidateDirs(roots, hints, since) {
  const out = [];
  for (const root of roots) for (const e of ls(root)) {
    if (!e.isDirectory() || SKIP.test(e.name)) continue;
    const p = path.join(root, e.name), st = stat(p);
    if (matches(e.name, hints) || (st?.birthtimeMs && st.birthtimeMs >= since)) { out.push(p); continue; }
    for (const e2 of ls(p)) if (e2.isDirectory() && matches(e2.name, hints)) out.push(path.join(p, e2.name));
  }
  return [...new Set(out)];
}

// Save files written since `since` under base: [{ unit, file }]. unit = the outermost save-named folder
// between base and the file, or the file itself.
function changedSaves(base, since, { maxDepth = 5, budget = { left: 20000 } } = {}) {
  const hits = [];
  const walk = (d, depth, saveDir) => {
    for (const e of ls(d)) {
      if (--budget.left < 0) return;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP.test(e.name) && depth < maxDepth) walk(p, depth + 1, saveDir || (SAVE_DIR.test(e.name) ? p : null)); continue; }
      if (!e.isFile() || SKIP_FILE.test(e.name)) continue;
      const st = stat(p); if (!st || st.mtimeMs < since) continue;
      if (saveDir || SAVE_FILE.test(e.name)) hits.push({ unit: saveDir || p, file: p });
    }
  };
  walk(base, 0, null);
  return hits;
}

const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep);

// The save paths a session wrote, ready to store: [{ platform, path }], game-folder ones as "./x"
// (the same on every computer), home ones as "~/x". since = when the game started (ms).
export function learnSaves({ gameDir, since, names = [], platform = HOST, home = os.homedir(), env = process.env, roots = saveRoots({ platform, home, env }) }) {
  since -= 2000; // file systems round times; a save written in the first moment still counts
  const budget = { left: 40000 };
  const hits = changedSaves(gameDir, since, { budget });
  for (const d of candidateDirs(roots, nameHints(names), since)) if (!inside(gameDir, d)) hits.push(...changedSaves(d, since, { budget }));
  // Each save folder or file once, at most 8.
  return [...new Set(hits.map((h) => h.unit))].sort().slice(0, 8).map((u) => inside(u, gameDir) ? { platform: "any", path: "./" + path.relative(gameDir, u).split(path.sep).join("/") }
    : { platform, path: inside(u, home) ? "~" + path.sep + path.relative(home, u) : u });
}
