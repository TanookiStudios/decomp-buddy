// Executes a plan: downloads the Windows build (or source), lays out the
// game folder, and writes the manifest install.html is built from.

import { isStaged } from "./companion.js";
import { hashFile } from "./verify.js";
import { isStoreInstallPath } from "./stores.js";
import { keepVersion, stashPlaced } from "./versions.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import AdmZip from "adm-zip";
import { applyFolderArtwork } from "./icons.js";
import { targetOf, assetMismatch, armSibling, CONSOLES } from "./targets.js";
import { pickRelease } from "./scan.js";
import { FILES, fileUrl } from "./mirror.js";
import { upgradeManifest } from "./installhtml.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// Manifest fields owned by the player (or stamped after set-up): an update copies them over.
export const USER_FIELDS = ["lastPlayed", "steamAppId", "launchArgs", "modOrder", "modSources", "adopted", "saveSync", "displayName", "tags", "hidden", "runner", "autoUpdate", "skipTag", "device", "playMinutes", "playByDay", "thanked", "learnedSaves", "offline", "photos"];
export const MANIFEST = "decomp-buddy.json";

export function safeName(s) {
  return String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, "").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "") || "Untitled";
}

export function gameFolderName(plan) {
  if (plan.folder_name) return safeName(plan.folder_name); // chosen in Review
  return `${safeName(plan.game_title)} - ${safeName(plan.console)}`;
}

// Pause / resume / cancel for every download in a set-up run. Pausing aborts the request in flight;
// resuming continues from the bytes already on disk (HTTP Range), so nothing is fetched twice.
export class DownloadCtrl {
  constructor() { this.paused = false; this.cancelled = false; this.inflight = new Set(); this.waiters = []; }
  pause() { this.paused = true; for (const ac of this.inflight) ac.abort(); }
  resume() { this.paused = false; this.waiters.splice(0).forEach((r) => r()); }
  cancel() { this.cancelled = true; this.resume(); for (const ac of this.inflight) ac.abort(); }
  waitIfPaused() { return this.paused ? new Promise((r) => this.waiters.push(r)) : Promise.resolve(); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Streams to <dest>.part, resuming after a dropped connection (up to `retries` times, backing off),
// then checks the digest ("sha256:…", what GitHub publishes per asset) over the whole file: a mismatch
// deletes it and throws. Returns { verified: true|false|null }.
export async function download(url, dest, log, { digest = null, fetchImpl = fetch, ctrl = null, retries = 4, backoff = 1000, scanned = false, onProgress } = {}) {
  const part = `${dest}.part`;
  const [algo, want] = digest && /^(sha256|sha1|md5):([0-9a-f]+)$/i.test(digest) ? digest.split(":") : [null, null];
  let failures = 0, lastPct = -1, total = 0;
  fs.rmSync(part, { force: true });
  for (;;) {
    if (ctrl?.cancelled) { fs.rmSync(part, { force: true }); throw new Error("Cancelled."); }
    await ctrl?.waitIfPaused();
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    const ac = new AbortController(); ctrl?.inflight.add(ac);
    try {
      onProgress?.({ stage: "connecting" });
      const res = await fetchImpl(url, { headers: { "User-Agent": "decomp-buddy", ...(have ? { Range: `bytes=${have}-` } : {}) }, signal: ac.signal });
      if (!res.ok || !res.body) throw Object.assign(new Error(`Download failed (${res.status}): ${url}`), { fatal: res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429 });
      const resumed = have && res.status === 206;
      if (have && !resumed) fs.truncateSync(part, 0); // server ignored the Range: start over
      const length = Number(res.headers.get("content-length"));
      const encoding = res.headers.get("content-encoding");
      total = Number.isSafeInteger(length) && length > 0 && (!encoding || encoding === "identity") ? (resumed ? have : 0) + length : 0;
      if (resumed) log(`  resuming at ${Math.round(have / 1_048_576)} MB`);
      let got = resumed ? have : 0;
      let nextReport = 0;
      const report = () => onProgress?.({ stage: "downloading", received: got, total: total || null });
      report();
      const progress = new TransformStream({
        transform(chunk, controller) {
          got += chunk.length;
          if (got > total) total = 0;
          if (onProgress && Date.now() >= nextReport) {
            report();
            nextReport = Date.now() + 250;
          }
          const pct = total ? Math.floor((got / total) * 100) : -1;
          if (pct !== lastPct && pct % 10 === 0) { lastPct = pct; log(`  ${pct}% of ${Math.round(total / 1_048_576)} MB`); }
          controller.enqueue(chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body.pipeThrough(progress)), fs.createWriteStream(part, { flags: resumed ? "a" : "w" }));
      report();
      break;
    } catch (err) {
      if (ctrl?.cancelled) { fs.rmSync(part, { force: true }); throw new Error("Cancelled."); }
      if (ctrl?.paused) { log("  paused"); continue; }
      if (err.fatal || ++failures > retries) { fs.rmSync(part, { force: true }); throw err; }
      const wait = backoff * 2 ** (failures - 1);
      onProgress?.({ stage: "retrying" });
      log(`  connection dropped (${err.message.slice(0, 80)}) - trying again in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    } finally { ctrl?.inflight.delete(ac); }
  }
  if (!algo) { fs.renameSync(part, dest); if (digest === null) log("  (no checksum published for this file)"); return { verified: null }; }
  onProgress?.({ stage: "verifying" });
  const got = await hashFile(part, [algo.toLowerCase()]);
  if (got[algo.toLowerCase()] !== want.toLowerCase()) {
    fs.rmSync(part, { force: true });
    throw new Error(scanned
      ? `${path.basename(dest)} has changed since Decomp Buddy scanned it for malware, so it was deleted instead of installed. It will install again once the new file has been scanned.`
      : `Download of ${path.basename(dest)} didn't match GitHub's ${algo} checksum - deleted it. Try again.`);
  }
  fs.renameSync(part, dest);
  log(scanned ? "  matches the file Decomp Buddy scanned for malware" : `  checksum verified (${algo})`);
  return { verified: true };
}

// The same file from several places, in order: Decomp Buddy's own copy first (files.decompbuddy.com), then the
// project's original download. Each one is held to the same checksum, so whichever answers installs the same bytes.
export async function downloadFrom(urls, dest, log, opts = {}) {
  let last;
  for (const [i, url] of urls.entries()) {
    const ours = url.startsWith(FILES);
    if (ours) log("  from Decomp Buddy's copy");
    else if (i) log("  from the project's own download instead");
    try { return { ...(await download(url, dest, log, opts)), from: url }; }
    catch (err) {
      if (/^Cancelled/.test(err.message) || i === urls.length - 1) throw err;
      last = err; log(`  ${ours ? "Decomp Buddy's copy" : new URL(url).hostname} didn't work (${err.message.slice(0, 80)})`);
    }
  }
  throw last;
}

// Free bytes on the volume holding dir (stdlib). null when the platform can't say.
export function freeBytes(dir, statfs = fs.statfsSync) {
  try { const st = statfs(dir); return Number(st.bavail) * Number(st.bsize); } catch { return null; }
}
const fmtGB = (n) => `${(n / 1e9).toFixed(n >= 10e9 ? 0 : 1)} GB`;

// Extract an archive into dir with 7-Zip (keeps Unix permission bits, so Mac/Linux
// builds stay executable). A single top-level folder is hoisted away.
// Every file under dir, relative to it (a .app bundle counts as its files).
export function listFiles(dir) {
  const out = []; const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) walk(path.join(d, e.name), r); else out.push(r); } };
  walk(dir, ""); return out;
}
// A .dmg: on a Mac, mount it read-only and copy what's inside; elsewhere 7-Zip reads most of them.
// Release files setup can open itself. A single program (an AppImage, or an .exe that isn't an installer) counts:
// it's simply put in the folder. Installers are downloaded and left for you to run.
export const INSTALLER = /(setup|install(er)?)[^/\\]*\.(exe|msi)$|\.(pkg|flatpak|flatpakref)$/i;
export const unpackable = (name, platform = process.platform) =>
  /\.(zip|7z|tar|tgz|tar\.gz|tar\.xz|tar\.bz2|tar\.zst|dmg|deb|appimage)$/i.test(name) || (/\.exe$/i.test(name) && !INSTALLER.test(name))
  || (/\.run$/i.test(name) && platform !== "win32") || (/\.msi$/i.test(name) && platform === "win32");
// Some projects publish a portable program or an archive without a filename extension.
function releaseFormat(file, target) {
  const name = path.basename(file);
  if (unpackable(name)) return "archive";
  if (target.kind !== "desktop" || INSTALLER.test(name)) return null;
  const header = Buffer.alloc(64);
  const fd = fs.openSync(file, "r");
  let bytes;
  try { bytes = fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
  if (bytes >= 6 && (header.readUInt32BE(0) === 0x504b0304 || header.toString("hex", 0, 6) === "377abcaf271c")) return "archive";
  if (target.os === "macos" && bytes >= 32 && header.readUInt32LE(0) === 0xfeedfacf
    && header.readUInt32LE(4) === (target.arch === "arm64" ? 0x0100000c : 0x01000007)
    && header.readUInt32LE(12) === 2) return "program"; // 64-bit Mach-O, MH_EXECUTE
  return null;
}
// The members of a Unix "ar" archive (what a .deb is): "!<arch>\n", then a 60-byte header per file.
export function readAr(buf) {
  if (buf.subarray(0, 8).toString("latin1") !== "!<arch>\n") throw new Error("Not an ar archive.");
  const out = []; let o = 8;
  while (o + 60 <= buf.length) {
    const name = buf.subarray(o, o + 16).toString("latin1").trim().replace(/\/$/, ""), size = Number(buf.subarray(o + 48, o + 58).toString("latin1").trim());
    if (!Number.isFinite(size) || o + 60 + size > buf.length) throw new Error("Damaged ar archive.");
    let body = buf.subarray(o + 60, o + 60 + size), real = name;
    // BSD-style long name ("#1/<length>"): the name is the first bytes of the body.
    if (/^#1\/\d+$/.test(name)) { const n = Number(name.slice(3)); real = body.subarray(0, n).toString("latin1").replace(/\0+$/, ""); body = body.subarray(n); }
    out.push([path.basename(real), body]); o += 60 + size + (size % 2);
  }
  return out;
}
// Unpacking runs as child processes the app waits on without blocking: a synchronous unpack of a large release froze
// the whole window until it finished.
const zstd = (buf) => promisify(require("node:zlib").zstdDecompress)(buf);
const run = (cmd, args) => promisify(execFile)(cmd, args, { maxBuffer: 64 * 1024 * 1024 });
async function unpackDmg(dmg, tmp, seven) {
  if (process.platform !== "darwin") { await run(seven, ["x", "-y", "-bd", `-o${tmp}`, dmg]); return; }
  const mnt = fs.mkdtempSync(path.join(os.tmpdir(), "db-dmg-"));
  try { await run("hdiutil", ["attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mnt, dmg]); }
  catch { fs.rmSync(mnt, { recursive: true, force: true }); throw new Error(`${path.basename(dmg)} wouldn't open - if it asks you to accept a license, open it once in Finder, then Update.`); }
  try { for (const n of fs.readdirSync(mnt)) if (!/^\.|^Applications$/.test(n)) await run("cp", ["-R", path.join(mnt, n), tmp]); }
  finally { await run("hdiutil", ["detach", mnt, "-force"]).catch(() => {}); fs.rmSync(mnt, { recursive: true, force: true }); }
}
export async function extractZip(archive, dir, { entries: record } = {}) {
  const tmp = `${dir}.extracting-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const seven = require("7zip-bin").path7za.replace("app.asar", "app.asar.unpacked");
  let input = archive;
  if (/\.zst$/i.test(archive)) {
    // 7-Zip has no zstd; Node does. .tar.zst -> .tar, then 7-Zip unpacks the tar.
    input = path.join(tmp, path.basename(archive).replace(/\.zst$/i, ""));
    await fs.promises.writeFile(input, await zstd(await fs.promises.readFile(archive)));
  }
  // System tar keeps Unix modes (7-Zip's tar reader doesn't); gz/xz/bz2 tars go straight through it.
  const untar = (file) => run("tar", ["-xf", file, "-C", tmp]);
  if (/\.dmg$/i.test(input)) await unpackDmg(input, tmp, seven);
  else if (/\.appimage$/i.test(input) || (/\.exe$/i.test(input) && !INSTALLER.test(input))) {
    const to = path.join(tmp, path.basename(input)); fs.copyFileSync(input, to); if (!/\.exe$/i.test(to)) fs.chmodSync(to, 0o755);
  } else if (/\.deb$/i.test(input)) {
    // A .deb is an ar archive holding data.tar.*: the files it would install, unpacked here instead (nothing is installed).
    const ar = path.join(tmp, ".deb-parts"); fs.mkdirSync(ar);
    for (const [name, bytes] of readAr(fs.readFileSync(input))) if (/^data\.tar/.test(name)) fs.writeFileSync(path.join(ar, name), bytes);
    let data = fs.readdirSync(ar).find((n) => /^data\.tar/.test(n)); if (!data) throw new Error(`${path.basename(input)} has no data.tar inside.`);
    if (/\.zst$/i.test(data)) { await fs.promises.writeFile(path.join(ar, "data.tar"), await zstd(await fs.promises.readFile(path.join(ar, data)))); data = "data.tar"; }
    await untar(path.join(ar, data)); fs.rmSync(ar, { recursive: true, force: true });
  } else if (/\.run$/i.test(input)) await run("sh", [input, "--noexec", "--target", tmp]); // makeself: unpack only
  else if (/\.msi$/i.test(input)) await run("msiexec", ["/a", input, "/qn", `TARGETDIR=${tmp}`]); // administrative unpack, no install
  else if (/\.tar$/i.test(input) || /\.(tar\.(gz|xz|bz2)|tgz|txz|tbz2?)$/i.test(input)) await untar(input);
  else {
    await run(seven, ["x", "-y", "-bd", `-o${tmp}`, input]);
    for (const inner of fs.readdirSync(tmp).filter((n) => /\.tar$/i.test(n))) { await untar(path.join(tmp, inner)); fs.rmSync(path.join(tmp, inner)); }
  }
  if (input !== archive) fs.rmSync(input, { force: true });
  fs.rmSync(path.join(tmp, "__MACOSX"), { recursive: true, force: true });
  let entries = fs.readdirSync(tmp).filter((n) => n !== ".DS_Store");
  let root = tmp;
  // A single top-level folder is a wrapper - unless it's a .app, which is the game itself.
  if (entries.length === 1 && !/\.app$/i.test(entries[0]) && fs.statSync(path.join(tmp, entries[0])).isDirectory()) { root = path.join(tmp, entries[0]); entries = fs.readdirSync(root); }
  if (!entries.length) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error(`Empty archive: ${path.basename(archive)}`); }
  fs.mkdirSync(dir, { recursive: true });
  let count = 0;
  // Merge, file by file: a folder the release ships may already hold your game files (a ROM dropped
  // into "assets"), so folders are never replaced wholesale - only the release's own files are.
  const merge = (from, to, rel) => {
    if (fs.lstatSync(from).isDirectory() && fs.existsSync(to) && fs.lstatSync(to).isDirectory()) {
      for (const n of fs.readdirSync(from)) merge(path.join(from, n), path.join(to, n), path.join(rel, n));
      return;
    }
    fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(from, to);
    if (record) { if (fs.lstatSync(to).isDirectory()) for (const f of listFiles(to)) record.push(path.join(rel, f)); else record.push(rel); }
  };
  for (const name of entries) { merge(path.join(root, name), path.join(dir, name), name); count++; }
  fs.rmSync(tmp, { recursive: true, force: true });
  return count;
}

function writePlaceholder(dir, file) {
  fs.mkdirSync(dir, { recursive: true });
  const lines = [
    `PUT YOUR GAME FILE HERE`,
    ``,
    `${file.label}`,
    file.description,
    ``,
    `Accepted formats: ${file.accepted_formats.join(", ") || "see project docs"}`,
    file.expected_filename ? `Must be named exactly: ${file.expected_filename}` : `Filename: any`,
    file.how_provided === "in_app_picker" ? `\nThen run the app and pick this file when it asks.` : "",
    file.how_provided === "command_line" ? `\nThis file is passed to a setup tool - see install.html.` : "",
    file.notes ? `\nNotes: ${file.notes}` : "",
    ``,
    `You can delete this text file once your game file is in place.`,
  ];
  fs.writeFileSync(path.join(dir, "PUT GAME FILE HERE.txt"), lines.join("\n"));
}

const fmtBytes = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.round(n / 1e3)} KB`;

function sizeOf(p) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.size;
  return fs.readdirSync(p).reduce((sum, name) => sum + sizeOf(path.join(p, name)), 0);
}

// A .cue is a playlist: FILE "track.bin" BINARY lines name the data files that must travel with it.
export function cueCompanions(cuePath) {
  if (!/\.cue$/i.test(cuePath) || !fs.existsSync(cuePath)) return [];
  const dir = path.dirname(cuePath);
  const names = [...fs.readFileSync(cuePath, "latin1").matchAll(/^\s*FILE\s+"([^"]+)"/gim)].map((m) => m[1]);
  return [...new Set(names)].map((n) => path.join(dir, path.basename(n))).filter((f) => fs.existsSync(f));
}

// Move (or copy) a picked game file into its drop folder. Returns { name, bytes }.
export function placeFile(src, destDir, { name, mode = "move", outDir, keep = [] }) {
  if (/[\/\\]bios[\/\\][^\/\\]+$/i.test(src) && fs.existsSync(path.join(path.dirname(src), "vault.json"))) mode = "copy"; // vault files are never moved out
  // Files from the user's own game-file library are never moved out of it either.
  if (keep.some((k) => k && path.resolve(src).startsWith(path.resolve(k) + path.sep))) mode = "copy";
  if (isStoreInstallPath(src)) mode = "copy"; // a Steam / GOG / Epic game folder: moving would break the game there
  const companions = cueCompanions(src);
  const placed = placeOne(src, destDir, { name, mode, outDir });
  for (const c of companions) placed.bytes += placeOne(c, destDir, { mode, outDir }).bytes;
  if (companions.length) placed.companions = companions.map((c) => path.basename(c));
  return placed;
}

function placeOne(src, destDir, { name, mode = "move", outDir }) {
  if (!fs.existsSync(src)) throw new Error(`Picked file no longer exists: ${src}`);
  const staged = outDir && path.resolve(src).startsWith(path.join(path.resolve(outDir), ".decomp-buddy-staging") + path.sep);
  if (outDir && !staged && path.resolve(src).startsWith(path.resolve(outDir) + path.sep)) throw new Error(`Pick a file outside the output folder: ${src}`);
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, name || path.basename(src));
  const bytes = sizeOf(src);
  const isDir = fs.statSync(src).isDirectory();
  if (mode === "move") {
    try { fs.renameSync(src, dest); }
    catch (err) {
      if (err.code !== "EXDEV") throw err; // other volume: copy then delete
      fs.cpSync(src, dest, { recursive: true });
      fs.rmSync(src, { recursive: true, force: true });
    }
  } else {
    isDir ? fs.cpSync(src, dest, { recursive: true }) : fs.copyFileSync(src, dest);
  }
  return { name: path.basename(dest), bytes };
}

export async function setupGame({ plan, ctx, outDir, picks = {}, verifications = {}, artworkPath = null, target = "windows", mode = "move", log = () => {}, keep = [], statfs, ctrl = null } = {}) {
  const T = targetOf(target);
  const dir = path.join(outDir, gameFolderName(plan));
  // Disk space first: the release (zip + its unpacked copy) plus any game files we'll copy in.
  {
    const rel = (ctx.releases || []).flatMap((r) => r.assets).find((a) => a.name === plan.build?.release_asset);
    const pickBytes = Object.values(picks).reduce((n, p) => { try { return n + sizeOf(p); } catch { return n; } }, 0);
    const need = Math.ceil(((rel?.size || 0) * 2 + (mode === "copy" ? pickBytes : 0)) * 1.1);
    const free = freeBytes(fs.existsSync(outDir) ? outDir : path.dirname(outDir), statfs);
    if (free !== null && need > free) throw new Error(`Not enough space for ${plan.game_title}: needs about ${fmtGB(need)}, ${fmtGB(free)} free where ${path.basename(outDir)} lives.`);
  }
  fs.mkdirSync(dir, { recursive: true });
  log(`Folder: ${dir}`);
  let previous = null;
  try { previous = upgradeManifest(JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), "utf8"))); } catch {}
  if (previous) log(`Updating existing set-up${previous.release?.tag ? ` (${previous.release.tag})` : ""} - your game files stay put.`);

  let status = "ready";
  let statusDetail = "";
  const w = plan.build;

  let release = null, apk = null;
  let downloadVerified = null;
  const releaseEntries = [];
  if (w.method === "release") {
    let asset;
    ({ release, asset } = pickRelease(ctx.releases, w));
    // ARM Linux with an x64 plan: the release's aarch64 build of the same file, when there is one.
    const sibling = target === "linux-arm64" && asset && assetMismatch(asset.name, target) ? armSibling(release.assets, asset.name) : null;
    if (sibling) { log(`Using ${sibling.name}, the ARM build of ${asset.name}.`); asset = sibling; }
    const wrong = asset && assetMismatch(asset.name, target);
    // Decomp Buddy's malware scan: a flagged file is never installed, and a scanned one must be that exact file.
    const scannedHere = w.scanned?.sha256 && !sibling;
    const digest = scannedHere ? `sha256:${w.scanned.sha256}` : asset?.digest;
    // Our copy is offered only for the exact scanned file the hourly run confirmed it holds (build.mirror).
    const from = asset ? (scannedHere && w.mirror && asset.name === w.release_asset ? [fileUrl(w.scanned.sha256, asset.name), asset.url] : [asset.url]) : [];
    if (w.scanned?.flagged) {
      status = "unsupported";
      statusDetail = `A virus scanner flagged ${w.release_asset} (${w.scanned.signature}), so Decomp Buddy won't install it until it has been reviewed.`;
      log(`! ${statusDetail}`);
    } else if (wrong) {
      status = "unsupported";
      statusDetail = `The only build the docs point at (${asset.name}) is ${wrong}, not a ${T.label} one.`;
      log(`! ${statusDetail}`);
    } else if (!asset) {
      status = "needs_attention";
      statusDetail = `Claude picked release asset "${w.release_asset}" but it isn't in the release.`;
      log(`! ${statusDetail}`);
    } else if (T.kind === "device") {
      // A phone/headset game: the .apk waits in this folder until it's installed over USB (src/main/devices.js).
      log(`Downloading ${asset.name}…`);
      downloadVerified = (await downloadFrom(from, path.join(dir, asset.name), log, { digest, ctrl, scanned: !!scannedHere })).verified;
      if (previous?.apk && previous.apk !== asset.name) fs.rmSync(path.join(dir, path.basename(previous.apk)), { force: true }); // the old version's app file
      apk = asset.name;
      status = "staged";
      statusDetail = `Ready to copy to ${T.where} - plug it in and open Phones And Headsets.`;
    } else {
      if (!asset.name || /[\\/]/.test(asset.name) || asset.name === "." || asset.name === "..") throw new Error("Invalid release filename.");
      const staging = fs.mkdtempSync(path.join(dir, ".release-"));
      const dest = path.join(staging, asset.name);
      try {
        log(`Downloading ${asset.name}…`);
        downloadVerified = (await downloadFrom(from, dest, log, { digest, ctrl, scanned: !!scannedHere })).verified;
        const format = releaseFormat(dest, T);
        if (format) {
          const placedBefore = (previous?.plan?.game_files || []).filter((f) => f.placed).map((f) => path.join(dir, f.drop_into || "Game Files", f.placed.name));
          const unstash = stashPlaced(dir, placedBefore);
          try {
            if (previous?.release?.tag && previous.release.tag !== release.tag) {
              if (previous.release.files?.length) keepVersion(dir, previous.release.tag, previous.release.files, { log });
              else log(`(${previous.release.tag} was set up before versions were kept - it can't be rolled back to.)`);
            }
            if (format === "program") {
              fs.chmodSync(dest, 0o755);
              fs.renameSync(dest, path.join(dir, asset.name));
              releaseEntries.push(asset.name);
              w.executable = asset.name;
              log(`Installed ${asset.name}.`);
            } else {
              log("Extracting…");
              const n = await extractZip(dest, dir, { entries: releaseEntries });
              log(`Extracted ${n} entries.`);
            }
          } finally { unstash(); }
        } else {
          fs.renameSync(dest, path.join(dir, asset.name));
          status = "needs_attention";
          statusDetail = INSTALLER.test(asset.name)
            ? `Downloaded ${asset.name}, an installer. Run it on ${T.where} to finish - Decomp Buddy doesn't run installers for you.`
            : `Downloaded ${asset.name}. Decomp Buddy couldn't identify a supported build for ${T.label} in this file.`;
        }
        if (T.kind === "console") status = "console";
      } finally { fs.rmSync(staging, { recursive: true, force: true }); }
    }
    if (status === "console") statusDetail = `Ready to copy to ${T.where} - see ${T.buildDoc}.`;
  } else if (w.method === "source" && T.kind === "device") {
    status = "unsupported";
    statusDetail = `No ${T.label} app (.apk) in the releases - Decomp Buddy can't build one.`;
  } else if (w.method === "source" && T.kind === "console") {
    status = "unsupported";
    statusDetail = `No ${T.label} download in the releases - Decomp Buddy can't build console homebrew.`;
  } else if (w.method === "source") {
    const srcDir = path.join(dir, "Source");
    const zipPath = path.join(dir, "source.zip");
    log(`No ${T.label} build published - downloading source…`);
    await download(ctx.zipballUrl, zipPath, log);
    await extractZip(zipPath, srcDir);
    fs.rmSync(zipPath);
    const steps = w.build_steps.map((s, i) => `${i + 1}. ${s}`);
    fs.writeFileSync(path.join(dir, T.buildDoc), [
      `This project has no prebuilt ${T.label} download, so it has to be built on ${T.where}.`,
      ``,
      `Tools needed: ${w.required_tools.join(", ") || "see project docs"}`,
      ``,
      `Source is in the "Source" folder. Steps:`,
      ...steps,
      ``,
      `Project: ${ctx.url}`,
    ].join("\n"));
    status = "needs_build";
    statusDetail = `No prebuilt ${T.label} download - build on ${T.where} first (see ${T.buildDoc}).`;
  } else if (w.method === "web_only") {
    status = "unsupported";
    statusDetail = `Browser-only project${ctx.homepage ? ` - play it at ${ctx.homepage}` : ""}. Nothing to install.`;
  } else {
    status = "unsupported";
    statusDetail = `No ${T.label} path found in the docs.`;
  }

  if (status !== "unsupported") {
    plan.game_files.forEach((file, i) => {
      const target = path.join(dir, file.drop_into || "Game Files");
      if (!path.resolve(target).startsWith(path.resolve(dir))) throw new Error(`Bad drop folder: ${file.drop_into}`);
      const pick = picks[i];
      const v = verifications[i];
      if (v) { file.verification = { status: v.status, summary: v.summary, detected: v.detected || null }; if (v.status === "mismatch") log(`! ${file.label}: ${v.summary}`); }
      else delete file.verification;
      const kept = !pick && previous?.plan?.game_files?.find((o) => o.placed && (o.drop_into || "Game Files") === (file.drop_into || "Game Files") && fs.existsSync(path.join(target, o.placed.name)));
      if (kept) {
        file.placed = kept.placed;
        if (kept.verification && !v) file.verification = kept.verification;
        fs.rmSync(path.join(target, "PUT GAME FILE HERE.txt"), { force: true });
        log(`Kept ${kept.placed.name} in ${path.relative(outDir, target)}`);
      } else if (pick) {
        file.placed = placeFile(pick, target, { name: file.expected_filename, mode: isStaged(pick) ? "move" : mode, outDir, keep }); // a Companion File staged by Decomp Buddy always moves
        fs.rmSync(path.join(target, "PUT GAME FILE HERE.txt"), { force: true });
        log(`Placed ${file.label} → ${path.relative(outDir, path.join(target, file.placed.name))} (${fmtBytes(file.placed.bytes)})`);
      } else {
        delete file.placed;
        writePlaceholder(target, file);
        log(`Drop folder: ${path.relative(outDir, target)}`);
      }
    });
  }

  // A console game: the project's own steps for getting it onto the console, beside the files.
  if (status === "console") fs.writeFileSync(path.join(dir, T.buildDoc), [
    `${plan.game_title} for ${T.label}`,
    ``,
    `This runs on ${CONSOLES[target].how}. Decomp Buddy downloaded and unpacked it here; it can't install onto ${T.where} for you.`,
    ``,
    ...(w.build_steps?.length ? ["How to put it on your console, from the project:", ...w.build_steps.map((x, i) => `${i + 1}. ${x}`)] : CONSOLES[target].steps ? [] : ["The project doesn't spell out how to copy it over - its page (below) says what goes where."]),
    // iPhone, iPad, Vision Pro: the same sideloading steps for every game, from zero.
    ...(CONSOLES[target].steps ? [...(w.build_steps?.length ? [""] : []), `How to put it on ${T.where}, step by step:`, ...CONSOLES[target].steps.map((x, i) => `${i + 1}. ${x}`)] : []),
    ...(plan.game_files.some((f) => f.kind !== "bios") ? ["", "Your game files are in the folders this game asked for (see Game Files) - copy them over with it."] : []),
    ``,
    `Project: ${ctx.url}`,
  ].join("\n"));

  if (status !== "unsupported" && (artworkPath || plan.artwork_url)) {
    try {
      let art = artworkPath && fs.existsSync(artworkPath) ? artworkPath : null;
      if (!art) {
        const url = /^https?:\/\//i.test(plan.artwork_url) ? plan.artwork_url : `${ctx.rawBase || `https://raw.githubusercontent.com/${ctx.fullName}/${ctx.defaultBranch}/`}${plan.artwork_url.replace(/^\.?\//, "")}`;
        art = path.join(dir, ".artwork-download");
        await download(url.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, "https://raw.githubusercontent.com/$1/"), art, () => {});
      }
      await applyFolderArtwork(dir, art, { log, target });
      // Keep a copy in the folder: the Library shelf and Steam grid art read it later.
      fs.copyFileSync(art, path.join(dir, "artwork" + (/\.(jpe?g)$/i.test(art) ? ".jpg" : ".png")));
      if (art.endsWith(".artwork-download")) fs.rmSync(art, { force: true });
    } catch (err) { log(`Folder artwork skipped: ${err.message}`); }
  }

  const manifest = {
    decompBuddyVersion: 1,
    setUpAt: new Date().toISOString(),
    target,
    repo: ctx.fullName,
    repoUrl: ctx.url,
    release: release ? { tag: release.tag, url: release.url, files: releaseEntries.length ? releaseEntries : previous?.release?.files || [] } : null,
    downloadVerified,
    previousTag: previous?.release?.tag && previous.release.tag !== release?.tag ? previous.release.tag : null,
    folder: path.basename(dir),
    status,
    statusDetail,
    plan,
    ...(T.kind === "device" ? { apk, package_id: w.package_id || previous?.package_id || null } : {}),
    // What the player set or earned on the old copy survives the update.
    ...Object.fromEntries(USER_FIELDS.filter((k) => previous?.[k] !== undefined).map((k) => [k, previous[k]])),
  };
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dir, ABOUT), aboutText(manifest));
  return manifest;
}

// A plain-text card in every game folder, so a folder copied to another computer still says what it is,
// which version, who made it and where updates come from.
export const ABOUT = "About This Game.txt";
export function aboutText(m) {
  const day = new Date(m.setUpAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return [
    m.plan?.game_title || m.folder,
    ``,
    `Version: ${m.release?.tag || "not from a release"} (set up ${day})`,
    `Made by: ${m.repo?.split("/")[0] || "unknown"}`,
    `Project page (updates and help): ${m.repoUrl}`,
    m.release?.url ? `This version's page: ${m.release.url}` : "",
    ``,
    `Set up by Decomp Buddy (https://decompbuddy.com). To update, open Decomp Buddy, or look for a newer release on the project page.`,
    `This file is rewritten on every update.`,
  ].filter((l, i, a) => l || a[i - 1]).join("\n") + "\n";
}
