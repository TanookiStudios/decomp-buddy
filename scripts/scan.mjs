#!/usr/bin/env node
// Scans every published download for malware with ClamAV before it reaches anyone (admin only).
//   node scripts/scan.mjs --site ~/Documents/GitHub/TanookiStudios-Site [--dry] [--limit N] [--only owner/repo] [--repos list.txt] [--rescan]
// Downloads one file at a time into ~/.decomp-buddy-scan/tmp, hashes it, scans it, deletes it, and records the result
// in public/decomp-buddy/scans.json; then copies the results onto plans.json (build.scanned).
// Needs: brew install clamav; virus definitions are refreshed into ~/.decomp-buddy-scan/db on every run.
// Second scanner: YARA (brew install yara) with the curated public rules in scripts/yara, on every new file and on
// what's inside it. Results go in each record's engines: { clamav, yara }. SHADOW MODE is on by default: YARA hits
// are logged and recorded but block nothing until --yara-gate (after two weeks of reading every hit by hand; a
// reviewed file gets { yara: true } in scans-reviewed.json).
//   --yara-backfill N   instead of a normal run: YARA only, on N older clean files that have no YARA result yet,
//                       downloaded from Decomp Buddy's own copy (files.decompbuddy.com) - a small nightly batch.
// GITHUB_TOKEN raises the GitHub limit (one releases call per repo).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { releasesOf, saveReleases } from "./releases-cache.mjs";
import { scanKey, pickRelease, releaseBuilds, applyScans, parseYara } from "../src/scan.js";
import { FILES } from "../src/mirror.js";
import { checksumAssets, signatureFor, parseSums, compareSums } from "../src/devsig.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const DIR = path.join(site, "public", "decomp-buddy");
const PLANS = path.join(DIR, "plans.json"), SCANS = path.join(DIR, "scans.json"), REVIEWED = path.join(DIR, "scans-reviewed.json");
// DECOMP_SCAN_HOME: a test run gets its own folder (and lock), away from the real scanner's.
const HOME = process.env.DECOMP_SCAN_HOME || path.join(os.homedir(), ".decomp-buddy-scan"), TMP = path.join(HOME, "tmp"), DB = path.join(HOME, "db");
const SOCK = path.join(HOME, "clamd.sock"), BREW = "/opt/homebrew";
const dry = process.argv.includes("--dry"), rescan = process.argv.includes("--rescan");
const limit = Number(arg("--limit")) || Infinity, only = arg("--only")?.toLowerCase();
// --repos <file>: one owner/repo per line - scan just those (one GitHub call each, instead of one per catalog repo).
const onlyRepos = arg("--repos") ? new Set(fs.readFileSync(arg("--repos"), "utf8").split("\n").map((l) => l.trim().toLowerCase()).filter(Boolean)) : null;
const YARA_GATE = process.argv.includes("--yara-gate"), backfill = Number(arg("--yara-backfill")) || 0;
const RULES = path.join(path.dirname(new URL(import.meta.url).pathname), "yara"), COMPILED = path.join(HOME, "yara.compiled");
const YARA_RULES = fs.readFileSync(path.join(RULES, "VERSION"), "utf8").trim();

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const writeJSON = (f, v, pretty = true) => { const t = `${f}.tmp`; fs.writeFileSync(t, JSON.stringify(v, null, pretty ? 1 : 0)); fs.renameSync(t, f); };
const gb = (n) => `${(n / 1e9).toFixed(1)} GB`;

// One scan at a time: a daily run finds the long first pass still going and leaves it be.
const LOCK = path.join(HOME, "scan.lock");
try { const pid = Number(fs.readFileSync(LOCK, "utf8")); process.kill(pid, 0); console.log(`another scan is running (pid ${pid}) - not starting a second one`); process.exit(0); } catch {}
fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(LOCK, String(process.pid));
process.on("exit", () => { try { if (fs.readFileSync(LOCK, "utf8") === String(process.pid)) fs.rmSync(LOCK); } catch {} });
// YARA: the rules compiled once per run, then proven to fire on our own marker before anything is trusted to it.
const yaraBin = fs.existsSync(`${BREW}/bin/yara`) ? BREW : "/usr/local";
function setupYara() {
  const rules = fs.readdirSync(path.join(RULES, "reversinglabs"), { recursive: true }).filter((f) => f.endsWith(".yara")).map((f) => path.join(RULES, "reversinglabs", f));
  execFileSync(`${yaraBin}/bin/yarac`, [...rules, path.join(RULES, "decomp-buddy-selftest.yar"), COMPILED], { stdio: "pipe" });
  const marker = path.join(HOME, "yara-self-test.txt");
  fs.writeFileSync(marker, "DECOMP-BUDDY-YARA-" + "SELF-TEST-7f3a19"); // split so this file doesn't match itself
  const hits = parseYara(execFileSync(`${yaraBin}/bin/yara`, ["-C", "-w", COMPILED, marker], { encoding: "utf8" })); fs.rmSync(marker, { force: true });
  if (!hits.includes("DecompBuddy_SelfTest")) { console.log("YARA self-test failed: it did not report the test marker"); process.exit(1); }
  console.log(`second scanner: YARA ${execFileSync(`${yaraBin}/bin/yara`, ["--version"], { encoding: "utf8" }).trim()} with ${YARA_RULES} (${YARA_GATE ? "gating" : "shadow mode: logged, not blocking"})`);
}
// Unpacks a download (bsdtar, else 7-Zip for installers, AppImages and APKs) into dir; false when neither can.
const unpack = async (file, dir) => {
  const run = (cmd, args) => new Promise((res) => spawn(cmd, args, { stdio: "ignore" }).on("close", res));
  fs.mkdirSync(dir, { recursive: true });
  return (await run("/usr/bin/bsdtar", ["-xf", file, "-C", dir]) === 0 && fs.readdirSync(dir).length > 0) || await run(`${BREW}/bin/7zz`, ["x", "-y", "-bso0", `-o${dir}`, file]) === 0;
};
// YARA over the download itself and everything inside it: { hits: [rule names], rules }.
async function yaraScan(file) {
  const dir = `${file}.y`;
  try {
    const targets = [file, ...((await unpack(file, dir)) ? [dir] : [])];
    const out = await Promise.all(targets.map((t) => new Promise((res) => { const p = spawn(`${yaraBin}/bin/yara`, ["-C", "-r", "-w", "-p", "4", COMPILED, t]); let o = ""; p.stdout.on("data", (d) => (o += d)); p.on("close", () => res(o)); })));
    return { hits: parseYara(out.join("\n")).filter((r) => r !== "DecompBuddy_SelfTest"), rules: YARA_RULES };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const plans = readJSON(PLANS, null);
if (!plans) { console.log(`no plans.json at ${PLANS}`); process.exit(1); }
const scans = readJSON(SCANS, { files: {} });

// Backfill: YARA on older files we already hold a copy of, a few per night (re-downloading 1 TB from the hosts over a
// home connection isn't an option). Each copy is checked against the sha256 it was scanned with.
if (backfill) {
  fs.mkdirSync(TMP, { recursive: true }); setupYara();
  const ledger = readJSON(path.join(DIR, "mirror.json"), { files: {} });
  const old = Object.entries(scans.files).filter(([, r]) => r.clean && !r.engines?.yara && ledger.files?.[r.sha256]).slice(0, backfill);
  let hit = 0, failed = 0;
  for (const [k, r] of old) {
    const file = path.join(TMP, `${crypto.randomUUID()}-backfill`);
    try {
      const res = await fetch(`${FILES}/${ledger.files[r.sha256].key.split("/").map(encodeURIComponent).join("/")}`, { headers: { "User-Agent": "decomp-buddy" } });
      if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
      const hash = crypto.createHash("sha256");
      await pipeline(Readable.fromWeb(res.body), async function* (src) { for await (const c of src) { hash.update(c); yield c; } }, fs.createWriteStream(file));
      if (hash.digest("hex") !== r.sha256) throw new Error("our copy didn't match the scanned file's sha256");
      const yara = await yaraScan(file);
      r.engines = { clamav: { clean: r.clean, ...(r.signature ? { signature: r.signature } : {}) }, yara: { ...yara, at: new Date().toISOString() } };
      if (yara.hits.length) { hit++; console.log(`  YARA${YARA_GATE ? "" : " (shadow)"} ${k}: ${yara.hits.join(", ")}`); }
    } catch (err) { failed++; console.log(`  could not YARA-scan ${k}: ${err.message}`); }
    finally { fs.rmSync(file, { force: true }); }
  }
  scans.updatedAt = new Date().toISOString(); writeJSON(SCANS, scans);
  if (YARA_GATE) { const fresh = readJSON(PLANS, plans); applyScans(fresh, scans, readJSON(REVIEWED, {}), { yaraGate: true }); fresh.updatedAt = new Date().toISOString(); writeJSON(PLANS, fresh, false); }
  console.log(`yara backfill: ${old.length - failed} older file(s) scanned, ${hit} with YARA hits, ${failed} failed; ${Object.values(scans.files).filter((r) => r.clean && !r.engines?.yara).length} still to go`);
  process.exit(0);
}

// 1. Which file each published build installs (one releases call per repo).
const builds = releaseBuilds(plans, { next: true }).filter((b) => (!only || b.planKey.endsWith(`:${only}`)) && (!onlyRepos || onlyRepos.has(b.planKey.split(":").slice(1).join(":"))));
const byRepo = new Map();
for (const b of builds) (byRepo.get(b.planKey) || byRepo.set(b.planKey, []).get(b.planKey)).push(b);
const todo = new Map(), devTodo = []; let gone = 0, unreachable = 0, i = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  const keys = [...byRepo.keys()];
  while (i < keys.length) {
    const key = keys[i++], [host, full] = key.split(":"), [owner, repo] = full.split("/");
    let releases;
    try { releases = await releasesOf(host, owner, repo); }
    catch (err) { if (/rate limit/i.test(err.message)) { console.log(err.message); process.exit(1); } unreachable += byRepo.get(key).length; continue; } // retried next run
    for (const b of byRepo.get(key)) {
      const { release, asset } = pickRelease(releases, b.build), k = scanKey(key, b.build);
      if (!asset) { gone++; continue; }
      const had = scans.files[k];
      // Already scanned and GitHub still serves the same bytes (or can't say otherwise): nothing to do.
      const same = had && !/^Heuristics\.Limits\.Exceeded/.test(had.signature || "") && (asset.digest ? asset.digest === `sha256:${had.sha256}` : had.size === asset.size && had.tag === release.tag);
      if (!same || rescan) todo.set(k, { key: k, repo: full, tag: release.tag, asset });
      const lists = checksumAssets(release.assets);
      if (lists.length && (scans.files[k]?.dev?.tag !== release.tag || rescan)) devTodo.push({ key: k, host, owner, tag: release.tag, asset, lists, assets: release.assets });
    }
  }
}));
saveReleases();
const total = [...todo.values()].reduce((n, t) => n + (t.asset.size || 0), 0);
console.log(`${builds.length} published downloads; ${todo.size} file(s) to scan (${gb(total)})${gone ? `; ${gone} no longer in their release` : ""}${unreachable ? `; ${unreachable} skipped (GitHub didn't answer - next run tries again)` : ""}`);
if (dry) { for (const t of [...todo.values()].sort((a, b) => b.asset.size - a.asset.size).slice(0, 15)) console.log(`  ${gb(t.asset.size)}  ${t.repo} ${t.asset.name}`); process.exit(0); }

// 2. Fresh virus definitions, and one clamd for the whole run (loading the database per file takes ~15s).
fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(DB, { recursive: true });
fs.writeFileSync(path.join(HOME, "freshclam.conf"), `DatabaseDirectory ${DB}\nDatabaseMirror database.clamav.net\nCVDCertsDirectory ${BREW}/etc/clamav/certs\n`);
try { execFileSync(`${BREW}/bin/freshclam`, [`--config-file=${path.join(HOME, "freshclam.conf")}`], { stdio: "pipe" }); }
catch (err) { if (!fs.readdirSync(DB).some((f) => /^daily\.c[vl]d$/.test(f))) { console.log(`freshclam failed and there are no definitions yet:\n${err.stderr || err.message}`); process.exit(1); } console.log("freshclam failed - scanning with the definitions already here"); }
// Limits high enough that a big game zip is scanned whole; anything over them, or a password-protected archive, counts as flagged.
fs.writeFileSync(path.join(HOME, "clamd.conf"), [`DatabaseDirectory ${DB}`, `LocalSocket ${SOCK}`, "Foreground yes", "MaxFileSize 4000M", "MaxScanSize 4000M",
  "MaxFiles 200000", "MaxRecursion 40", "AlertExceedsMax yes", "AlertEncrypted yes", "MaxThreads 6", "MaxScanTime 1800000", "ReadTimeout 1800", "CommandReadTimeout 600"].join("\n") + "\n");
fs.rmSync(SOCK, { force: true });
const clamd = spawn(`${BREW}/sbin/clamd`, [`--config-file=${path.join(HOME, "clamd.conf")}`], { stdio: "ignore" });
process.on("exit", () => clamd.kill());
for (let t = 0; !fs.existsSync(SOCK); t++) { if (t > 240) { console.log("clamd didn't start"); process.exit(1); } await new Promise((r) => setTimeout(r, 500)); }
const engine = `ClamAV ${execFileSync(`${BREW}/bin/clamdscan`, [`--config-file=${path.join(HOME, "clamd.conf")}`, "--version"], { encoding: "utf8" }).trim().replace(/^ClamAV /, "")}`;
console.log(`scanner: ${engine}`);

const clamscan = (file) => new Promise((resolve) => {
  const p = spawn(`${BREW}/bin/clamdscan`, [`--config-file=${path.join(HOME, "clamd.conf")}`, "--no-summary", "--fdpass", file]);
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => resolve({ code, out: out.trim() }));
});

// A scanner that can't spot the standard antivirus test file would call everything clean, so prove it catches one first.
// The string is split so this source file doesn't set off a scanner itself.
const selfTest = path.join(TMP, "scanner-self-test.txt");
fs.writeFileSync(selfTest, "X5O!P%@AP[4\\PZX54(P^)7CC)7}$" + "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
const proof = await clamscan(selfTest); fs.rmSync(selfTest, { force: true });
if (proof.code !== 1) { console.log(`scanner self-test failed: it did not catch the test virus (${proof.out || `exit ${proof.code}`})`); process.exit(1); }
setupYara();

// A download too big or slow for one pass is unpacked (bsdtar, else 7-Zip for installers, AppImages and APKs) and every
// file inside is scanned on its own. An inner file that is itself over the limits still leaves the download unscanned.
async function scanUnpacked(file) {
  const dir = `${file}.d`;
  try {
    if (!(await unpack(file, dir))) return null;
    return await clamscan(dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function scanOne(t) {
  const file = path.join(TMP, `${crypto.randomUUID()}-${t.asset.name.replace(/[^\w.-]+/g, "_")}`);
  try {
    // Signed in through the API when we can: GitHub refuses (429) anonymous downloads from busy projects far sooner.
    const api = process.env.GITHUB_TOKEN && t.asset.apiUrl;
    const res = await fetch(api || t.asset.url, { headers: { "User-Agent": "decomp-buddy", ...(api ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/octet-stream" } : {}) } });
    if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
    const hash = crypto.createHash("sha256"); let size = 0;
    await pipeline(Readable.fromWeb(res.body), async function* (src) { for await (const c of src) { hash.update(c); size += c.length; yield c; } }, fs.createWriteStream(file));
    const sha256 = hash.digest("hex");
    if (t.asset.digest && t.asset.digest !== `sha256:${sha256}`) throw new Error("download didn't match GitHub's checksum");
    let { code, out } = await clamscan(file);
    if (code === 1 && /Heuristics\.Limits\.Exceeded/.test(out)) ({ code, out } = (await scanUnpacked(file)) || { code, out });
    if (code === 2) throw new Error(`scanner error: ${out.split("\n").pop()}`);
    const signature = code === 1 ? out.match(/: (.+) FOUND$/m)?.[1] || "unknown" : null;
    const yara = await yaraScan(file);
    if (yara.hits.length) console.log(`  YARA${YARA_GATE ? "" : " (shadow)"} ${t.repo} ${t.asset.name}: ${yara.hits.join(", ")}`);
    scans.files[t.key] = { sha256, size, tag: t.tag, at: new Date().toISOString(), engine, clean: code === 0, ...(signature ? { signature } : {}),
      engines: { clamav: { clean: code === 0, ...(signature ? { signature } : {}) }, yara: { ...yara, at: new Date().toISOString() } } };
    return signature;
  } finally { fs.rmSync(file, { force: true }); }
}

// 3. Four at a time, never filling the disk: wait while free space is under twice the next file plus 3 GB.
const queue = [...todo.values()].slice(0, limit); let done = 0, flagged = 0, failed = 0, inUse = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const t = queue.shift(), need = (t.asset.size || 0);
    const room = () => { const s = fs.statfsSync(TMP); return s.bavail * s.bsize >= need * 2 + inUse + 3e9; };
    while (!room() && inUse) await new Promise((r) => setTimeout(r, 2000));
    if (!room()) { console.log(`not enough disk for ${t.asset.name} (${gb(need)}) - skipped`); failed++; done++; continue; }
    inUse += need;
    try {
      // A dropped connection gets three more tries, a minute apart; anything else is reported once.
      let sig;
      for (let n = 0; ; n++) {
        try { sig = await scanOne(t); break; } catch (err) {
          if (n >= 3 || !/fetch failed|terminated|ECONNRESET|ETIMEDOUT|download (429|5\d\d)|didn't match GitHub's checksum/.test(err.message)) throw err;
          // A file replaced under the same name since the release list was read: read it again for the new checksum.
          if (/checksum/.test(err.message)) { const [host, full] = t.key.split(":"), [owner, repo] = full.split("/"); t.asset = (await releasesOf(host, owner, repo, { fresh: true })).find((r) => r.tag === t.tag)?.assets.find((a) => a.name === t.asset.name) || t.asset; }
          await new Promise((r) => setTimeout(r, 60000));
        }
      }
      if (sig) { flagged++; console.log(`  FLAGGED ${t.repo} ${t.asset.name}: ${sig}`); }
    }
    catch (err) { failed++; console.log(`  could not scan ${t.repo} ${t.asset.name}: ${err.message}`); }
    finally { inUse -= need; }
    if (++done % 10 === 0 || !queue.length) { scans.updatedAt = new Date().toISOString(); writeJSON(SCANS, scans); console.log(`${done}/${todo.size} scanned`); }
  }
}));
scans.updatedAt = new Date().toISOString(); writeJSON(SCANS, scans);

// 3b. The developer's own checksum list (and its signature, when there is one): see src/devsig.js. Small files only,
// and once per release; a file not scanned clean has nothing to vouch for.
const GPG = [`${BREW}/bin/gpg`, "/usr/local/bin/gpg", "/opt/homebrew/bin/gpg"].find((p) => fs.existsSync(p));
const keysOf = new Map(), small = async (url) => { const r = await fetch(url, { headers: { "User-Agent": "decomp-buddy" } }); if (!r.ok) throw new Error(`${r.status}`); return Buffer.from(await r.arrayBuffer()); };
async function devSigned(host, owner, list, listBuf, sigAsset) {
  if (!GPG || !sigAsset || !["github", "gitlab"].includes(host)) return null;
  const home = fs.mkdtempSync(path.join(TMP, "gpg-"));
  try {
    if (!keysOf.has(owner + host)) keysOf.set(owner + host, await small(`https://${host === "gitlab" ? "gitlab.com" : "github.com"}/${owner}.gpg`).catch(() => null));
    const keys = keysOf.get(owner + host); if (!keys || !/BEGIN PGP PUBLIC KEY/.test(keys)) return "no-key";
    const kf = path.join(home, "keys.asc"), lf = path.join(home, "list"), sf = path.join(home, "list.sig");
    fs.writeFileSync(kf, keys); fs.writeFileSync(lf, listBuf); fs.writeFileSync(sf, await small(sigAsset.url));
    execFileSync(GPG, ["--batch", "--homedir", home, "--import", kf], { stdio: "pipe" });
    try { const out = execFileSync(GPG, ["--batch", "--homedir", home, "--status-fd", "1", "--verify", sf, lf], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); return /\[GNUPG:\] VALIDSIG /.test(out) ? "verified" : "bad"; }
    catch { return "bad"; }
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
}
let devMatch = 0, devMismatch = 0, devSigned_ = 0;
for (const d of devTodo.slice(0, 300)) {
  const r = scans.files[d.key]; if (!r?.clean) continue;
  try {
    for (const list of d.lists) {
      const buf = await small(list.url), verdict = compareSums(parseSums(buf.toString("utf8"), list.name), d.asset.name, r.sha256);
      if (!verdict) continue;
      const signed = verdict === "match" ? await devSigned(d.host, d.owner, list.name, buf, signatureFor(list.name, d.assets)) : null;
      r.dev = { tag: d.tag, list: list.name, checksum: verdict, ...(signed ? { signed } : {}) };
      if (verdict === "match") devMatch++; else { devMismatch++; console.log(`  developer's checksum doesn't match: ${d.key} ${d.asset.name} (${list.name})`); }
      if (signed === "verified") devSigned_++; else if (signed === "bad") console.log(`  developer's signature didn't check out: ${d.key} ${list.name}`);
      break;
    }
    if (!r.dev || r.dev.tag !== d.tag) r.dev = { tag: d.tag, checksum: null }; // lists that don't name this file: asked once per release
  } catch (err) { console.log(`  could not read the developer's checksum list for ${d.key}: ${err.message}`); }
}
if (devTodo.length) { scans.updatedAt = new Date().toISOString(); writeJSON(SCANS, scans); console.log(`developer checksums: ${devMatch} match${devSigned_ ? ` (${devSigned_} signed)` : ""}, ${devMismatch} don't${GPG ? "" : " (gpg not installed: signatures not checked)"}`); }

// 4. Results onto the published plans: clean files get their fingerprint, flagged ones are blocked.
// Re-read plans.json: it may have changed while this ran (follow.mjs, ccplans import). Results go onto the current file.
const fresh = readJSON(PLANS, plans);
const marked = applyScans(fresh, scans, readJSON(REVIEWED, {}), { yaraGate: YARA_GATE }); fresh.updatedAt = new Date().toISOString(); writeJSON(PLANS, fresh, false);
console.log(`scan: ${done - failed} scanned, ${flagged} flagged, ${failed} could not be scanned; ${marked} published downloads carry a result`);
process.exit(0);
