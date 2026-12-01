// Settings → Free Up Space: what can go across every game and Decomp Buddy's own folders, with sizes. The player ticks
// what goes and it goes to the Trash. Never listed: a running game's folder, anything in use (the current logs,
// manifests, Chromium's own cache, a temporary folder younger than a day, the Windows setup of an installed game).
import fs from "node:fs";
import path from "node:path";
import { folderUsage, dirSize } from "./gametools.js";
import { numbered, LAUNCH_KEEP } from "./logs.js";

// Decomp Buddy's saved reads (src/main/core.js diskCache kinds). userData/cache also holds Chromium's live cache
// (Cache_Data, No_Vary_Search on a Mac, where Cache and cache are one folder), so only these are ever listed.
export const CACHE_KINDS = ["detail", "funding", "gamebanana", "repo", "thunderstore", "trending", "waiting"];
// Our temporary folders in the system's temp folder (src/saves.js, src/main/devices.js, the Back Up Everything stage).
const TEMP = /^db-(saves|restore|device|backup)-/;
const DAY = 24 * 3600e3;
const ls = (d) => { try { return fs.readdirSync(d).map((n) => path.join(d, n)); } catch { return []; } };

// games: [{ folder, title }] installed; running: folders of games that are open; prefixes: the Wine/Proton setups folder
// (null when a game folder's drive is unplugged: its games' setups can't be told apart from removed ones);
// livePrefixes: the setups of installed games. Returns [{ id, label, why, paths, bytes }].
export function findLeftovers({ games = [], running = [], userData, tmp, prefixes = null, livePrefixes = [], appLog, now = Date.now() }) {
  const out = [];
  const add = (id, label, why, paths) => { paths = paths.filter((p) => fs.existsSync(p)); if (paths.length) out.push({ id, label, why, paths, bytes: paths.reduce((n, p) => n + dirSize(p), 0) }); };
  const idle = games.filter((g) => !running.includes(g.folder));
  for (const g of idle) for (const r of folderUsage(g.folder).reclaim) add(`game:${r.kind}:${g.folder}`, `${g.title}: ${r.label}`, r.why, r.paths);
  add("cache", "Saved Game Pages And Project Reads", "Read again from the internet next time. Until then those pages are empty when you're offline.", CACHE_KINDS.map((k) => path.join(userData, "cache", k)));
  add("temp", "Leftover Temporary Folders", "Left behind by a save backup or restore that didn't finish.", ls(tmp).filter((p) => TEMP.test(path.basename(p)) && now - fs.statSync(p).mtimeMs > DAY));
  if (prefixes) {
    const live = new Set(livePrefixes.map((p) => path.resolve(p)));
    add("wine", "Windows Setups Of Removed Games", "Each Windows game played through Wine or Proton had its own setup. These games aren't installed any more; saves they kept inside it go too.", ls(prefixes).filter((p) => !live.has(path.resolve(p))));
  }
  const launchOld = idle.flatMap((g) => Array.from({ length: LAUNCH_KEEP - 1 }, (_, i) => numbered(path.join(g.folder, "decomp-buddy-launch.log"), i + 1)));
  add("logs", "Old Logs", "Older copies of Decomp Buddy's log and of each game's launch log (Collect Crash Report uses those). The newest of each stays.", [numbered(appLog, 1), ...launchOld]);
  return out;
}
