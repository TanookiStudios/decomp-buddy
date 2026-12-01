// Keeping published install steps on a game's newest release.
// A newer release becomes what Decomp Buddy installs as soon as it was uploaded by someone who has uploaded this
// project's releases before (or its owner) and its file scanned clean. Until then everyone keeps getting the version
// that already passed. No waiting period (removed 26 Oct 2026): it goes live when the checks are done.
// scripts/follow.mjs runs this on the admin's machine.
import { assetMismatch, armTwin } from "./targets.js";

// "Game-v0.3.0-win64.zip" in release v0.3.0 is "Game-v0.6.2-win64.zip" in release v0.6.2. Same name when it has no
// version in it. Otherwise numbers are compared loosely; only a single match counts.
export function matchAsset(oldName, oldTag, assets) {
  const names = (assets || []).map((a) => a.name);
  if (names.includes(oldName)) return assets.find((a) => a.name === oldName);
  const bare = String(oldTag || "").replace(/^[^0-9]*/, "");
  if (bare && oldName.includes(bare)) {
    const [pre, ...rest] = oldName.split(bare), post = rest.join(bare);
    const hits = assets.filter((a) => a.name.startsWith(pre) && a.name.endsWith(post) && /^[0-9][0-9A-Za-z.+_-]*$/.test(a.name.slice(pre.length, a.name.length - post.length)));
    if (hits.length === 1) return hits[0];
  }
  // Commit ids in names ("_0.8.7-50-09b5b644_windows.zip", "+g174f2c0eba1b") count as version numbers too.
  const loose = (n) => n.toLowerCase().replace(/(?<![0-9a-z])g?(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}(?![0-9a-z])/g, "#").replace(/\d+([._-]\d+)*/g, "#");
  const hits = assets.filter((a) => loose(a.name) === loose(oldName));
  if (hits.length === 1) return hits[0];
  // Codename releases ("SoH-Ackbar-Delta-Win64.zip" -> "SoH-Blair-Alfa-Win64.zip"): same first and last part.
  const ends = (n) => { const p = n.toLowerCase().split("-"); return p.length >= 3 ? `${p[0]}|${p[p.length - 1]}` : null; };
  const want = ends(oldName), byEnds = want ? assets.filter((a) => ends(a.name) === want) : [];
  return byEnds.length === 1 ? byEnds[0] : null;
}

// An installer ("Setup.exe", "Game-installer.msi", a bare "Game.Setup-linux") leaves the game outside Decomp Buddy's
// folder, so it can't find or manage it. When the same release also has a plain download for that platform (a
// portable .zip, an AppImage), that's the one to install. Only a single clear pick counts.
const INSTALLERISH = /(setup|install(er)?)[^/\\]*\.(exe|msi)$|\.(pkg|flatpak|flatpakref)$|(^|[^a-z])(setup|installer)([^a-z][^.]*)?$/i;
const PLAIN = /\.(zip|7z|tar\.gz|tgz|tar\.xz|tar\.bz2|tar\.zst|appimage)$/i;
const NAMES_OS = { windows: /win/i, "windows-arm64": /win/i, linux: /linux|appimage/i, "linux-arm64": /linux|appimage/i, "macos-arm64": /mac|darwin|osx/i, "macos-x64": /mac|darwin|osx/i };
export function portableTwin(name, assets, target) {
  if (!target || !NAMES_OS[target] || !INSTALLERISH.test(String(name || ""))) return null;
  const ok = (assets || []).filter((a) => PLAIN.test(a.name) && !INSTALLERISH.test(a.name) && !/source|symbols|debug|pdb|server|tool|builder|sdk|setup|install|recomplauncher/i.test(a.name) && !assetMismatch(a.name, target) && (/portable/i.test(a.name) || NAMES_OS[target].test(a.name)));
  const pick = ok.length > 1 ? ok.filter((a) => /portable/i.test(a.name)) : ok;
  return pick.length === 1 ? pick[0] : null;
}

// What to do with one published build, given the repo's releases (newest first, as GitHub lists them).
// -> { action: "current" } | { action: "advance", release, asset } | { action: "wait", why, release } | { action: "replan", why }
// collection: the repo ships several games, one release each - a newer release without this game's file is another game.
export function nextStep(build, releases, { owner, knownUploaders = [], collection = false, target = null } = {}) {
  const all = releases || [], at = all.findIndex((r) => r.tag === build.release_tag);
  // Only releases newer than the one installed now (GitHub lists newest first), stable, with files. A project that only
  // ever publishes pre-releases (betas, alphas) would otherwise stay on its first one forever (Savage Wind, 30 Nov 2026):
  // once the installed build is a pre-release, newer numbered pre-releases count too - never a rolling "nightly" tag.
  const onPre = at >= 0 && !!all[at].prerelease, ROLLING = /^(nightly|latest|continuous|rolling|dev|canary|tip|edge)([-_.].*)?$/i;
  const newer = (at < 0 ? all : all.slice(0, at)).filter((r) => !r.draft && (r.assets || []).length && (!r.prerelease || (onPre && !ROLLING.test(r.tag))));
  // The newest of those with this build's file: a collection that ships one game per release only moves when this game's file does.
  let newest = null, asset = null;
  for (const r of newer) { asset = matchAsset(build.release_asset, build.release_tag, r.assets); if (asset) { newest = r; break; } }
  // A rolling release ("rolling-pre-release", "nightly") keeps its tag and swaps its files for renamed ones.
  const current = at >= 0 ? all[at] : null;
  if (!newest && current && !(current.assets || []).some((a) => a.name === build.release_asset)) {
    asset = matchAsset(build.release_asset, build.release_tag, current.assets);
    if (asset) newest = current;
    else if (!newer.length) return { action: "replan", why: `${build.release_tag} no longer has ${build.release_asset} or a renamed copy of it` };
  }
  // An installer gets swapped for the release's portable download: in a newer release, or the one installed now.
  if (newest && asset) asset = portableTwin(asset.name, newest.assets, target) || asset;
  else if (!newest && current) { const twin = portableTwin(build.release_asset, current.assets, target); if (twin) { newest = current; asset = twin; } }
  if (!newest && !newer.length) return { action: "current" };
  if (!newest) {
    if (at < 0) return { action: "replan", why: `${build.release_tag} is gone and no release has a file matching ${build.release_asset}` };
    return collection ? { action: "current" } : { action: "replan", why: `${newer[0].tag} has no file matching ${build.release_asset}` };
  }
  const who = asset.uploader;
  // The repo's own GitHub Actions can only upload with the project's write access, like the owner.
  const trusted = !who || who === "github-actions[bot]" || who.toLowerCase() === String(owner || "").toLowerCase() || knownUploaders.some((u) => u.toLowerCase() === who.toLowerCase());
  if (!trusted) return { action: "wait", why: `${asset.name} was uploaded by ${who}, who hasn't uploaded this project's releases before - needs a look`, review: true, release: newest, asset };
  return { action: "advance", release: newest, asset };
}

// ARM Linux install steps, made from a game's x64 Linux ones: same game files and steps, with the release's ARM file in
// place of the x64 one (armTwin). Added once per game; after that the ARM file is followed, scanned and kept in our
// copy like any other (scripts/follow.mjs, scan.mjs, mirror.mjs). Steps written for ARM by hand or by the planner are
// never touched. Returns the builds it added, so the caller can follow them in the same pass.
export function addArmLinux(entry, releases) {
  const linux = entry?.targets?.linux; if (!linux?.games?.length) return [];
  const arm = entry.targets["linux-arm64"]; if (arm && !arm.fromLinux) return [];
  const added = [];
  for (const game of linux.games) {
    const b = game.build;
    if (b?.method !== "release" || !b.release_asset || (arm?.games || []).some((g) => g.game_title === game.game_title)) continue;
    const release = (releases || []).find((r) => r.tag === b.release_tag && r.assets.some((a) => a.name === b.release_asset));
    const twin = release && armTwin(release.assets, b.release_asset);
    if (!twin) continue;
    const swap = (x) => typeof x === "string" ? x.split(b.release_asset).join(twin.name) : Array.isArray(x) ? x.map(swap) : x;
    const copy = JSON.parse(JSON.stringify(game));
    // Everything about the x64 file (its scan, our copy of it, older versions, the next release) belongs to that file.
    copy.build = { ...Object.fromEntries(Object.entries(copy.build).filter(([k]) => !["scanned", "mirror", "next", "previous", "gone", "versions"].includes(k))), release_asset: twin.name };
    if (copy.build.executable) copy.build.executable = swap(copy.build.executable).replace(/x86[-_]64|amd64/gi, (m) => (m.toLowerCase() === "amd64" ? "arm64" : "aarch64"));
    copy.first_run = swap(copy.first_run); copy.notes = swap(copy.notes);
    added.push(copy);
  }
  if (!added.length) return [];
  entry.targets["linux-arm64"] = { ...(arm || {}), redirect_repo: linux.redirect_repo ?? null, fromLinux: true, games: [...(arm?.games || []), ...added] };
  return added.map((game) => ({ game, build: game.build, target: "linux-arm64" }));
}
