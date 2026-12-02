// Malware scans of published downloads (scripts/scan.mjs runs them on the admin's machine with ClamAV).
// scans.json: { updatedAt, files: { "<planKey>/<release_tag or *>/<asset>": { sha256, size, tag, at, engine, clean, signature? } } }
//   ...plus, since the second scanner: engines: { clamav: { clean, signature? }, yara: { hits: [rule names], rules } }.
// scans-reviewed.json: { "<sha256>": { reason, at } } - a flagged file looked at by hand and found to be a false alarm.
// A YARA hit on a file needs its own review: { ..., yara: true } (a ClamAV false alarm cleared by hand says nothing
// about a YARA rule).
// It is per file, never per signature: a real piece of malware can trip the same over-broad signature.
// A clean (or reviewed-and-cleared) result is copied onto the published plan as build.scanned, and setup
// then insists the download matches that exact file - so a file swapped after the scan is never installed.
import { devBadge } from "./devsig.js";

// An ARM Linux build copied from the x64 one (follow.js addArmLinux) waits for its own scan without holding the game
// back: until it scans clean it is left out everywhere (no platform, no install), and a flagged one never counts.
export const pendingArm = (target, game) => !!target?.fromLinux && !game?.build?.scanned?.sha256;

export const scanKey = (planKey, build) => `${planKey}/${build.release_tag || "*"}/${build.release_asset}`.toLowerCase();

// The release + asset setup installs for this build: the plan's tag if it has the file, else any release that does.
export function pickRelease(releases, build) {
  const has = (r) => r.assets.some((a) => a.name === build.release_asset);
  const release = (releases || []).find((r) => (build.release_tag ? r.tag === build.release_tag : true) && has(r)) || (releases || []).find(has) || null;
  return { release, asset: release?.assets.find((a) => a.name === build.release_asset) || null };
}

// Every downloadable build in plans.json: [{ planKey, target, game, build }] - plus, with { next: true }, the newer
// release each one is waiting to move to (build.next, written by scripts/follow.mjs), so it gets scanned first.
export function releaseBuilds(plans, { next = false } = {}) {
  const out = [];
  for (const [planKey, e] of Object.entries(plans?.plans || {}))
    for (const [target, t] of Object.entries(e.targets || {}))
      for (const game of t?.games || [])
        if (game.build?.method === "release" && game.build.release_asset) {
          out.push({ planKey, target, game, build: game.build });
          if (next && game.build.next?.release_asset) out.push({ planKey, target, game, build: game.build.next, isNext: true });
        }
  return out;
}

// YARA's output ("RuleName /path/file" per hit): the rules that hit, once each. Warnings and errors aren't hits.
export const parseYara = (out) => [...new Set(String(out || "").split("\n").map((l) => l.trim()).filter((l) => l && !/^(warning|error)\b/i.test(l)).map((l) => l.split(/\s+/)[0]).filter((r) => /^\w+$/.test(r)))].sort();

// The YARA hits that count against a file: none in shadow mode (logged and recorded, never gating - the first weeks,
// while every hit is read by hand), and none once a person cleared that file's YARA hits in scans-reviewed.json.
export const yaraBlocks = (r, reviewed = {}, { yaraGate = false } = {}) => (yaraGate && !reviewed[r?.sha256]?.yara ? r?.engines?.yara?.hits || [] : []);

// Writes build.scanned from the scan records (and removes stale ones). Returns how many builds carry a result.
// yaraGate: YARA hits block a file too (off = shadow mode, scripts/scan.mjs --yara-gate turns it on).
export function applyScans(plans, scans, reviewed = {}, { yaraGate = false } = {}) {
  let n = 0;
  for (const { planKey, build } of releaseBuilds(plans, { next: true })) {
    const r = scans?.files?.[scanKey(planKey, build)];
    delete build.scanned;
    // A scan that ran out of time or size limits isn't a verdict: the file counts as not scanned yet, unless checked by hand.
    if (!r || ((r.incomplete || /^Heuristics\.Limits\.Exceeded/.test(r.signature || "")) && !reviewed[r.sha256])) continue;
    const yara = yaraBlocks(r, reviewed, { yaraGate });
    build.scanned = (r.clean || reviewed[r.sha256]) && !yara.length
      ? { sha256: r.sha256, size: r.size, at: r.at, engine: r.engine, ...(reviewed[r.sha256]?.unproven ? { handChecked: true } : {}), ...(devBadge(r.dev) ? { dev: devBadge(r.dev) } : {}) }
      : { flagged: true, signature: r.clean || reviewed[r.sha256] ? `YARA ${yara.join(", ")}` : r.signature || "unknown", at: r.at, engine: r.engine };
    n++;
  }
  return n;
}

// One line for a whole repo's published plan: every download scanned clean -> { at, engine, files }; any flagged -> { flagged };
// anything not scanned yet (or no downloads at all) -> null. A build whose file left every release (build.gone,
// scripts/follow.mjs) can't be installed, so it doesn't count either way.
export function scanSummary(entry) {
  const builds = releaseBuilds({ plans: { x: entry || {} } }).filter((b) => !pendingArm(entry.targets[b.target], b.game)).map((b) => b.build).filter((b) => !b.gone || b.mirror); // ours to serve even if the host lost it
  if (!builds.length) return null;
  if (builds.some((b) => b.scanned?.flagged)) return { flagged: true };
  if (!builds.every((b) => b.scanned?.sha256)) return null;
  // Released by hand without proof it's clean: no date, so neither the app nor the site can print "no known malware".
  if (builds.some((b) => b.scanned.handChecked)) return { handChecked: true };
  const at = builds.map((b) => b.scanned.at).sort()[0];
  // Developer's own checksum (and signature): only when every download carries it.
  const dev = builds.every((b) => b.scanned.dev?.signed) ? "signed" : builds.every((b) => b.scanned.dev?.checksum) ? "checksum" : null;
  return { at, engine: builds[0].scanned.engine, files: new Set(builds.map((b) => b.scanned.sha256)).size, ...(dev ? { dev } : {}) };
}

// Scan Report on a game's page in the app: every download this computer would install, one row per file, with what
// the scanner said about it. target falls back the way setup does (an Intel Mac uses the Apple Silicon plan when it
// has none of its own). gameTitle: one game of a collection. No file for this computer: the other computers' files.
const SCAN_FALLBACK = { "macos-x64": "macos-arm64", "windows-arm64": "windows", "linux-arm64": "linux" };
export function scanFiles(entry, { target, gameTitle = "" } = {}) {
  const rows = (only) => releaseBuilds({ plans: { x: entry || {} } }).filter((b) => (!only || b.target === only) && (!gameTitle || b.game.game_title === gameTitle) && !pendingArm(entry.targets[b.target], b.game))
    .map(({ target: t, build: b }) => ({ target: t, name: b.release_asset, tag: b.release_tag || null, size: b.scanned?.size || null, sha256: b.scanned?.sha256 || null, at: b.scanned?.at || null,
      engine: b.scanned?.engine || null, state: !b.scanned ? "waiting" : b.scanned.flagged ? "flagged" : b.scanned.handChecked ? "hand" : "clean", signature: b.scanned?.flagged ? b.scanned.signature : null, dev: b.scanned?.dev || null }));
  const mine = rows(target), fb = !mine.length && SCAN_FALLBACK[target] ? rows(SCAN_FALLBACK[target]) : [];
  return mine.length || fb.length ? { files: mine.length ? mine : fb, here: true } : { files: rows(null), here: false };
}
