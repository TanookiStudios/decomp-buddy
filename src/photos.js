// Photo Mode Folder: after a play session, the pictures a game saved during it (screenshots, photo mode shots) are
// copied into Pictures/Decomp Buddy/<Game>/, so they're all in one place. Only ever copied: the originals stay
// exactly where the game put them. Looks in the game's own folder and its known user folders (the per-user places
// savelearn.js knows, under a folder named after the game), at files written since the session started.
import fs from "node:fs";
import path from "node:path";
import { saveRoots, nameHints, candidateDirs } from "./savelearn.js";

export const PHOTO_EXT = /\.(png|jpe?g|bmp|webp|tga|tiff?)$/i;
// Never photos: texture packs and dumps, mods, shader and other caches, and Decomp Buddy's own art and backups.
const SKIP_DIR = /^(node_modules|mods?|shaders?|shader[ _-]?cache|cache|caches|textures?|hires[ _-]?textures?|texture[ _-]?(packs?|dumps?)|dumps?|packs?|assets|resources|game files|saves backup|\.git)$/i;
const SKIP_FILE = /^(artwork|folder|icon|decomp-buddy)/i;
const MAX_FILES = 200, MAX_BYTES = 60 * 1024 * 1024;

const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const stat = (p) => { try { return fs.statSync(p); } catch { return null; } };

// Pictures written since `since` (ms) under each folder, newest last. A loop-proof walk with a budget.
export function newPhotos(dirs, since, { maxDepth = 5, budget = { left: 20000 } } = {}) {
  const hits = [];
  const walk = (d, depth) => {
    for (const e of ls(d)) {
      if (--budget.left < 0 || hits.length >= MAX_FILES) return;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIR.test(e.name) && depth < maxDepth) walk(p, depth + 1); continue; }
      if (!e.isFile() || !PHOTO_EXT.test(e.name) || SKIP_FILE.test(e.name)) continue;
      const st = stat(p); if (st && st.mtimeMs >= since && st.size > 0 && st.size <= MAX_BYTES) hits.push({ file: p, at: st.mtimeMs, size: st.size });
    }
  };
  for (const d of [...new Set(dirs)]) walk(d, 0);
  return [...new Map(hits.map((h) => [h.file, h])).values()].sort((a, b) => a.at - b.at);
}

// Where to look for one game: its folder, and user folders named after it (never a folder just because it's new).
export function photoDirs({ gameDir, names, roots = saveRoots() }) {
  return [gameDir, ...candidateDirs(roots, nameHints(...names), Infinity)];
}

// Copy each picture into dest. One already there with the same name and size is the same picture (not copied
// twice); a different one with the same name gets " (2)", " (3)"... Returns the files copied.
export function copyPhotos(hits, dest) {
  const copied = [];
  for (const h of hits) {
    const ext = path.extname(h.file), base = path.basename(h.file, ext);
    let target = path.join(dest, base + ext), n = 1, same = false;
    while (fs.existsSync(target)) { if (stat(target)?.size === h.size) { same = true; break; } target = path.join(dest, `${base} (${++n})${ext}`); }
    if (same) continue;
    fs.mkdirSync(dest, { recursive: true });
    fs.copyFileSync(h.file, target, fs.constants.COPYFILE_EXCL);
    copied.push(target);
  }
  return copied;
}
