// Game-file library: point the app at folders of your dumps once. Every file is fingerprinted
// (header identity, sha1/md5/crc32) into an index, and after Read Repos each Choose… that the index
// can answer with confidence is filled in for you. Nothing is moved; set-up copies out of the library.

import fs from "node:fs";
import path from "node:path";
import { identify, hashFile } from "./verify.js";
import { PLAN_FALLBACK } from "./targets.js";
import { slug } from "./expand.js";

export const ROM_EXT = /\.(z64|n64|v64|gba|gb|gbc|nds|3ds|nes|fds|sfc|smc|md|gen|sms|gg|32x|pce|iso|gcm|bin|cue|chd|rvz|ciso|gcz|wbfs|wia|pbp|cso|img|ccd|mds|xiso|xex|xci|nsp)$/i;

export function readIndex(file) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return { files: {} }; } }
function writeIndex(file, idx) { fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(idx)); fs.renameSync(tmp, file); }

export function listRomFiles(folders, { maxDepth = 6 } = {}) {
  const out = [];
  const walk = (d, depth) => {
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < maxDepth) walk(p, depth + 1); }
      else if (e.isFile() && ROM_EXT.test(e.name)) out.push(p);
    }
  };
  for (const f of folders) if (f && fs.existsSync(f)) walk(f, 0);
  return out;
}

// Incremental: unchanged files (same size + mtime) keep their entry; gone files drop out.
export async function scanLibrary(folders, indexFile, { onProgress = () => {}, state = {}, hash = hashFile } = {}) {
  const idx = readIndex(indexFile);
  const files = listRomFiles(folders);
  const keep = {}; let fresh = 0, i = 0, bytes = 0;
  for (const p of files) {
    if (state.cancelled) break;
    i++;
    if (i % 200 === 0) await new Promise((r) => setImmediate(r)); // a big unchanged library mustn't freeze the app while it's checked
    let st; try { st = fs.statSync(p); } catch { continue; }
    const old = idx.files[p];
    if (old && old.size === st.size && old.mtimeMs === st.mtimeMs) { keep[p] = old; continue; }
    let id = null; try { id = identify(p); } catch {}
    const h = await hash(p, ["sha1", "md5", "crc32"]);
    keep[p] = { size: st.size, mtimeMs: st.mtimeMs, system: id?.system || null, serial: id?.gameCode || null, region: id?.region || null, title: id?.title || null, ...h };
    fresh++; bytes += st.size;
    if (fresh % 20 === 0) writeIndex(indexFile, { ...idx, files: { ...idx.files, ...keep } });
    onProgress({ done: i, total: files.length, file: path.basename(p) });
  }
  // A cancelled scan keeps what it had for the files it didn't reach; so does a folder that isn't there right now (an
  // unplugged drive at the scan on start), so plugging it back in doesn't mean fingerprinting all of it again.
  const away = folders.filter((f) => f && !fs.existsSync(f)).map((f) => path.resolve(f) + path.sep);
  const files2 = state.cancelled ? { ...idx.files, ...keep } : { ...Object.fromEntries(Object.entries(idx.files).filter(([p]) => away.some((f) => p.startsWith(f)))), ...keep };
  const out = { folders, scannedAt: new Date().toISOString(), files: files2 };
  writeIndex(indexFile, out);
  return { total: Object.keys(files2).length, hashed: fresh, bytes, cancelled: !!state.cancelled };
}

const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// Only confident matches auto-fill: a published hash, the disc serial, or the exact expected file name
// with a matching format. A title that merely looks similar never picks a file for you.
// entries: the index's files that still exist, when the caller already listed them (checking many games at once).
const liveEntries = (idx) => Object.entries(idx.files || {}).filter(([p]) => fs.existsSync(p));

export function findInLibrary(idx, gameFile, entries = liveEntries(idx)) {
  if (gameFile.kind === "bios" || gameFile.kind === "companion") return null;
  for (const h of gameFile.expected_hashes || []) {
    const v = String(h.value || "").toLowerCase().trim();
    const hit = entries.find(([, e]) => e[h.algo] === v);
    if (hit) return { path: hit[0], why: `${h.algo} matches the published hash` };
  }
  if (gameFile.expected_serial) {
    const want = norm(gameFile.expected_serial);
    const hits = entries.filter(([p, e]) => e.serial && norm(e.serial) === want && !/\.bin$/i.test(p));
    const cue = hits.find(([p]) => /\.cue$/i.test(p)) || hits[0];
    if (cue) return { path: cue[0], why: `disc serial ${gameFile.expected_serial}` };
  }
  if (gameFile.expected_filename) {
    const hit = entries.find(([p]) => path.basename(p).toLowerCase() === String(gameFile.expected_filename).toLowerCase());
    if (hit) return { path: hit[0], why: `named ${gameFile.expected_filename}` };
  }
  return null;
}

// Every published game for one target that needs some of your own game files (BIOS and add-ons aside), with what the
// library found for each (null = not found). ids are the catalog's card ids (collections get "#<game slug>").
function* libraryMatches(published, idx, target) {
  const entries = liveEntries(idx);
  if (!entries.length) return;
  for (const [key, e] of Object.entries(published?.plans || {})) {
    const t = e.targets?.[target] || (PLAN_FALLBACK[target] ? e.targets?.[PLAN_FALLBACK[target]] : null);
    const games = t?.games || [];
    for (const g of games) {
      const need = (g.game_files || []).filter((f) => (f.kind || "game") === "game");
      if (!need.length) continue;                      // needs none of your files: nothing for the library to unlock
      yield { id: games.length > 1 ? `${key}#${slug(g.game_title)}` : key, title: g.game_title, need, found: need.map((f) => findInLibrary(idx, f, entries)) };
    }
  }
}
const matched = (m) => m.need.map((f, i) => m.found[i] && { label: f.label, file: path.basename(m.found[i].path), why: m.found[i].why }).filter(Boolean);

// Game File Finder: every published game whose own game files are all in the library, for one target.
export function playableFromLibrary(published, idx, target) {
  const out = [];
  for (const m of libraryMatches(published, idx, target)) if (m.found.every(Boolean)) out.push({ id: m.id, title: m.title, files: matched(m) });
  return out;
}

// Almost Ready: games that need several of your files and the library has some of them but not all.
// missing: the plan's own labels for what's still needed.
export function almostFromLibrary(published, idx, target) {
  const out = [];
  for (const m of libraryMatches(published, idx, target)) {
    const n = m.found.filter(Boolean).length;
    if (n && n < m.need.length) out.push({ id: m.id, title: m.title, files: matched(m), missing: m.need.filter((_, i) => !m.found[i]).map((f) => f.label || "A game file") });
  }
  return out;
}
