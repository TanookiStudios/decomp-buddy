import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import AdmZip from "adm-zip";
import { parseRepoUrl } from "../src/github.js";
import { sweepMacJunk } from "../src/junk.js";
import { extractZip, gameFolderName, setupGame, placeFile, cueCompanions, aboutText } from "../src/setup.js";
import { readManifests, renderInstallHtml } from "../src/installhtml.js";
import { findExecutable } from "../src/gametools.js";
import { execFileSync } from "node:child_process";
import sevenZip from "7zip-bin";
import { Plan } from "../src/plan.js";
import { setupBatch, analyzeOne } from "../src/run.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "buddy-"));

test("parses repo links in the shapes people paste", () => {
  assert.deepEqual(parseRepoUrl("https://github.com/mchughalex/skate3recomp"), { host: "github", owner: "mchughalex", repo: "skate3recomp" });
  assert.deepEqual(parseRepoUrl("https://github.com/new-coke/strikers.git/"), { host: "github", owner: "new-coke", repo: "strikers" });
  assert.deepEqual(parseRepoUrl("akratch/goldenballoon"), { host: "github", owner: "akratch", repo: "goldenballoon" });
  assert.deepEqual(parseRepoUrl("https://gitlab.com/sonicdcer/MarioKart64Recomp"), { host: "gitlab", owner: "sonicdcer", repo: "MarioKart64Recomp" });
  // Any other site is tried as a Forgejo/Gitea site (reading it says plainly if it isn't one); a non-link still fails.
  assert.deepEqual(parseRepoUrl("https://git.example.org/x/y"), { host: "git.example.org", owner: "x", repo: "y" });
  assert.throws(() => parseRepoUrl("just some words"));
});

test("sweeps Mac junk and nothing else", () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, "Game - Wii", "__MACOSX", "deep"), { recursive: true });
  fs.writeFileSync(path.join(root, "Game - Wii", ".DS_Store"), "");
  fs.writeFileSync(path.join(root, "Game - Wii", "._game.exe"), "");
  fs.writeFileSync(path.join(root, "Game - Wii", "game.exe"), "real");
  fs.writeFileSync(path.join(root, ".DS_Store"), "");
  const removed = sweepMacJunk(root);
  assert.equal(removed.length, 4);
  assert.deepEqual(fs.readdirSync(path.join(root, "Game - Wii")), ["game.exe"]);
});

test("extracts a zip and hoists a single root folder", async () => {
  const root = tmp();
  const zip = new AdmZip();
  zip.addFile("Skate3Recomp-Windows/skate3.exe", Buffer.from("exe"));
  zip.addFile("Skate3Recomp-Windows/data/x.bin", Buffer.from("bin"));
  zip.addFile("__MACOSX/._skate3.exe", Buffer.from("junk"));
  const zipPath = path.join(root, "a.zip");
  zip.writeZip(zipPath);
  await extractZip(zipPath, path.join(root, "out"));
  assert.ok(fs.existsSync(path.join(root, "out", "skate3.exe")));
  assert.ok(fs.existsSync(path.join(root, "out", "data", "x.bin")));
  assert.ok(!fs.existsSync(path.join(root, "out", "__MACOSX")));
});

test("rejects zip entries that escape the target folder", async () => {
  const root = tmp();
  const zip = new AdmZip();
  zip.addFile("../../evil.txt", Buffer.from("x"));
  const zipPath = path.join(root, "evil.zip");
  zip.writeZip(zipPath);
  await extractZip(zipPath, path.join(root, "out"));
  assert.ok(!fs.existsSync(path.join(root, "evil.txt")), "file escaped the target folder");
  assert.ok(!fs.existsSync(path.join(path.dirname(root), "evil.txt")), "file escaped the temp dir");
});

const fakePlan = {
  game_title: "Skate 3", console: "Xbox 360",
  build: { method: "release", release_asset: "Skate3Recomp-Windows.zip", release_tag: null, build_steps: [], required_tools: [], executable: "skate3.exe" },
  game_files: [{ label: "Skate 3 disc image", description: "ISO from your own Xbox 360 copy", accepted_formats: [".iso"], expected_filename: null, how_provided: "in_app_picker", drop_into: "Game Files", notes: null, kind: "game", expected_region: "unknown", required_version: null, expected_hashes: [], expected_size: null, expected_serial: null }],
  first_run: ["Run skate3.exe", "Click Select ISO"], notes: ["Needs Title Update 3"], confidence: "high", unsure: [], artwork_url: null, mods_method: "none", mods_folder: null, mods_formats: [], mods_notes: "",
};

test("plan schema accepts the shape we execute", () => {
  assert.ok(Plan.safeParse(fakePlan).success);
  assert.equal(gameFolderName(fakePlan), "Skate 3 - Xbox 360");
  assert.equal(gameFolderName({ game_title: "Mario: Kart?", console: "N64/" }), "Mario Kart - N64");
});

test("extensionless Mac releases install by content and preserve the previous executable on update", async (t) => {
  const out = tmp();
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const name = "six-golden-coins-macos-arm64";
  const install = (bytes, tag = "v1") => {
    const plan = structuredClone(fakePlan);
    plan.build.release_asset = name;
    const ctx = { fullName: "x/y", url: "u", releases: [{ tag, url: "u", assets: [{ name, url: `data:application/octet-stream;base64,${bytes.toString("base64")}` }] }] };
    return setupGame({ plan, ctx, outDir: out, target: "macos-arm64" });
  };
  const binary = Buffer.alloc(16384);
  binary.writeUInt32LE(0xfeedfacf);
  binary.writeUInt32LE(0x0100000c, 4);
  binary.writeUInt32LE(2, 12);
  const first = await install(binary);
  const dir = path.join(out, first.folder);
  assert.equal(first.status, "ready");
  assert.deepEqual(first.release.files, [name]);
  assert.equal(first.plan.build.executable, name);
  if (process.platform !== "win32") assert.equal(findExecutable(dir, name, "darwin"), path.join(dir, name));
  const second = Buffer.from(binary);
  second[100] = 2;
  await install(second, "v2");
  assert.deepEqual(fs.readFileSync(path.join(dir, "Versions", "v1", name)), binary);
  assert.deepEqual(fs.readFileSync(path.join(dir, name)), second);
  binary.writeUInt32LE(0x01000007, 4);
  assert.equal((await install(binary)).status, "needs_attention");
  assert.equal((await install(Buffer.from("Unknown format"))).status, "needs_attention");

  const payload = "game-data";
  fs.writeFileSync(path.join(out, payload), "contents");
  for (const type of ["zip", "7z"]) {
    const archive = path.join(out, `release.${type}`);
    execFileSync(sevenZip.path7za, ["a", `-t${type}`, archive, payload], { cwd: out });
    const m = await install(fs.readFileSync(archive));
    assert.equal(m.status, "ready");
    assert.deepEqual(m.release.files, [payload]);
    assert.equal(fs.readFileSync(path.join(dir, payload), "utf8"), "contents");
  }
});

test("setup lays out the folder and install.html lists it", async () => {
  const out = tmp();
  const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [] }] };
  // asset missing from the release -> needs_attention, still writes drop folders + manifest
  const m = await setupGame({ plan: fakePlan, ctx, outDir: out });
  assert.equal(m.status, "needs_attention");
  assert.ok(fs.existsSync(path.join(out, "Skate 3 - Xbox 360", "Game Files", "PUT GAME FILE HERE.txt")));
  const html = renderInstallHtml(readManifests(out), out);
  assert.match(html, /Skate 3 - Xbox 360\\Game Files/);
  assert.match(html, /Needs Attention/);
  assert.match(html, /Needs Title Update 3/);
  assert.doesNotMatch(html, /<script/);
});

test("picked files are moved or copied into place and install.html says In Place", async () => {
  const out = tmp();
  const src = tmp();
  const iso = path.join(src, "my dump.iso");
  fs.writeFileSync(iso, "iso-bytes");
  const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [] }] };
  const plan = structuredClone(fakePlan);
  plan.game_files[0].expected_filename = "skate3.iso";

  const m = await setupGame({ plan, ctx, outDir: out, picks: { 0: iso }, mode: "move" });
  const dest = path.join(out, "Skate 3 - Xbox 360", "Game Files", "skate3.iso");
  assert.equal(fs.readFileSync(dest, "utf8"), "iso-bytes");
  assert.ok(!fs.existsSync(iso), "move should remove the source");
  assert.ok(!fs.existsSync(path.join(path.dirname(dest), "PUT GAME FILE HERE.txt")));
  assert.deepEqual(m.plan.game_files[0].placed, { name: "skate3.iso", bytes: 9 });
  const html = renderInstallHtml(readManifests(out), out);
  assert.match(html, /In Place/);
  assert.match(html, /checked disabled/);

  // copy mode keeps the source; pick inside outDir is refused
  fs.writeFileSync(iso, "again");
  const plan2 = structuredClone(fakePlan); plan2.game_title = "Skate 2";
  await setupGame({ plan: plan2, ctx, outDir: out, picks: { 0: iso }, mode: "copy" });
  assert.ok(fs.existsSync(iso));
  assert.ok(fs.existsSync(path.join(out, "Skate 2 - Xbox 360", "Game Files", "my dump.iso")));
  await assert.rejects(setupGame({ plan: structuredClone(fakePlan), ctx, outDir: out, picks: { 0: dest }, mode: "move" }), /outside the output folder/);
});

test("release asset is found across releases, by tag when given", async () => {
  const out = tmp();
  const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [
    { tag: "sm2-v1.0", url: "u2", assets: [{ name: "Spider-Man-2.zip", size: 1, url: "http://127.0.0.1:9/x" }] },
    { tag: "sm1-v1.0", url: "u1", assets: [{ name: "Spider-Man-1.zip", size: 1, url: "http://127.0.0.1:9/x" }] },
  ] };
  const plan = structuredClone(fakePlan);
  plan.game_title = "Spider-Man"; plan.build.release_asset = "Spider-Man-1.zip"; plan.build.release_tag = "sm1-v1.0";
  // download fails (nothing listens on port 9); the log proves the right asset was chosen first
  const lines = [];
  await assert.rejects(setupGame({ plan, ctx, outDir: out, log: (m) => lines.push(m) }), /Download failed|fetch failed/);
  assert.ok(lines.includes("Downloading Spider-Man-1.zip…"), lines.join("\n"));
  plan.build.release_asset = "nope.zip";
  const m = await setupGame({ plan, ctx, outDir: out });
  assert.equal(m.status, "needs_attention");
  assert.equal(m.release, null);
});

test("picking a .cue brings its BIN tracks along", () => {
  const src = tmp(), dest = tmp();
  fs.writeFileSync(path.join(src, "Game.cue"), 'FILE "Game (Track 1).bin" BINARY\n  TRACK 01 MODE2/2352\nFILE "Game (Track 2).bin" BINARY\n');
  fs.writeFileSync(path.join(src, "Game (Track 1).bin"), "aaaa");
  fs.writeFileSync(path.join(src, "Game (Track 2).bin"), "bb");
  assert.equal(cueCompanions(path.join(src, "Game.cue")).length, 2);
  const placed = placeFile(path.join(src, "Game.cue"), dest, { mode: "move" });
  assert.deepEqual(fs.readdirSync(dest).sort(), ["Game (Track 1).bin", "Game (Track 2).bin", "Game.cue"]);
  assert.deepEqual(fs.readdirSync(src), []);
  assert.deepEqual(placed.companions, ["Game (Track 1).bin", "Game (Track 2).bin"]);
});

test("folder artwork: ico + desktop.ini written, Mac icon set, sweep keeps it until Clean", async () => {
  const { applyFolderArtwork, pngToIco } = await import("../src/icons.js");
  const dir = tmp();
  // 2x2 red PNG
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVQI12P4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
  const src = path.join(tmp(), "art.png"); fs.writeFileSync(src, png);
  await applyFolderArtwork(dir, src);
  assert.ok(fs.existsSync(path.join(dir, "desktop.ini")));
  assert.equal(fs.readFileSync(path.join(dir, "folder.ico")).readUInt16LE(2), 1);
  if (process.platform === "darwin") {
    assert.ok(fs.existsSync(path.join(dir, "Icon\r")), "Finder icon file");
    assert.equal(sweepMacJunk(dir, { keepIcons: true }).length, 0);
    assert.equal(sweepMacJunk(dir).length, 1);
  }
  assert.equal(pngToIco(Buffer.alloc(3), { width: 256, height: 256 })[6], 0);
});

test("updating into an existing folder keeps placed files and records previousTag", async () => {
  const out = tmp(), src = tmp();
  const iso = path.join(src, "dump.iso"); fs.writeFileSync(iso, "iso");
  const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [] }] };
  const first = structuredClone(fakePlan); // asset isn't in the release -> needs_attention, no download, files still laid out
  await setupGame({ plan: first, ctx, outDir: out, picks: { 0: iso }, verifications: { 0: { status: "match", summary: "Verified: region" } }, mode: "copy" });
  // fake that the first run had a release tag and was installable
  const mf = path.join(out, "Skate 3 - Xbox 360", "decomp-buddy.json");
  const m1 = JSON.parse(fs.readFileSync(mf, "utf8")); m1.release = { tag: "v1", url: "u" }; m1.status = "ready";
  Object.assign(m1, { lastPlayed: "2026-09-20T00:00:00Z", steamAppId: 123, launchArgs: "--fullscreen" }); // the player's, must survive
  fs.writeFileSync(mf, JSON.stringify(m1));
  const lines = [];
  const second = structuredClone(fakePlan);
  const m2 = await setupGame({ plan: second, ctx: { ...ctx, releases: [{ tag: "v2", url: "u2", assets: [] }] }, outDir: out, log: (l) => lines.push(l) });
  assert.ok(lines.some((l) => l.startsWith("Kept dump.iso")), lines.join("\n"));
  assert.deepEqual(m2.plan.game_files[0].placed, { name: "dump.iso", bytes: 3 });
  assert.equal(m2.plan.game_files[0].verification.status, "match");
  assert.ok(!fs.existsSync(path.join(out, "Skate 3 - Xbox 360", "Game Files", "PUT GAME FILE HERE.txt")));
  assert.equal(m2.previousTag, "v1");
  assert.deepEqual([m2.lastPlayed, m2.steamAppId, m2.launchArgs], ["2026-09-20T00:00:00Z", 123, "--fullscreen"]);
});

test("install.html survives manifests written by older versions (windows -> build rename)", () => {
  const out = tmp();
  fs.mkdirSync(path.join(out, "Old Game - SNES"));
  fs.writeFileSync(path.join(out, "Old Game - SNES", "decomp-buddy.json"), JSON.stringify({ setUpAt: "2026-09-13T00:00:00Z", repo: "x/y", repoUrl: "u", folder: "Old Game - SNES", status: "ready", release: null, plan: { game_title: "Old Game", console: "SNES", windows: { method: "release", release_asset: "a.zip", build_steps: [], required_tools: [], executable: null }, game_files: [], first_run: [], notes: [], confidence: "high", unsure: [] } }));
  fs.mkdirSync(path.join(out, "Broken"));
  fs.writeFileSync(path.join(out, "Broken", "decomp-buddy.json"), "{not json");
  const html = renderInstallHtml(readManifests(out), out);
  assert.match(html, /Old Game/);
});

test("extracts .tar.zst (zstd via Node, tar via 7-Zip) and keeps exec bits", async () => {
  const zlib = await import("node:zlib");
  const { execFileSync } = await import("node:child_process");
  const { path7za } = await import("7zip-bin");
  const d = tmp(); const src = path.join(d, "launcher"); fs.mkdirSync(src);
  fs.writeFileSync(path.join(src, "run.sh"), "#!/bin/sh\necho hi\n", { mode: 0o755 });
  fs.writeFileSync(path.join(src, "data.bin"), "x");
  execFileSync(path7za, ["a", "-bd", "-ttar", path.join(d, "l.tar"), src], { stdio: "ignore" });
  fs.writeFileSync(path.join(d, "l.tar.zst"), zlib.zstdCompressSync(fs.readFileSync(path.join(d, "l.tar"))));
  const n = await extractZip(path.join(d, "l.tar.zst"), path.join(d, "out"));
  assert.ok(n >= 1);
  assert.ok(fs.existsSync(path.join(d, "out", "run.sh")), fs.readdirSync(path.join(d, "out")).join(","));
  assert.ok(fs.statSync(path.join(d, "out", "run.sh")).mode & 0o100, "exec bit kept");
});

test("an asset from the wrong platform is refused, not installed", async () => {
  const { assetMismatch } = await import("../src/targets.js");
  assert.equal(assetMismatch("geometrywars3-launcher-linux-x86_64.tar.zst", "windows"), "a Mac/Linux build");
  assert.equal(assetMismatch("game-macos-x64.zip", "macos-arm64"), "an Intel Mac build");
  assert.equal(assetMismatch("Skate3Recomp-Windows.zip", "windows"), null);
  assert.equal(assetMismatch("strikers-windows-x86_64.zip", "linux"), "a Windows/Mac build");
  assert.equal(assetMismatch("Golden-Balloon-1.7.0-windows-x64.zip", "windows"), null);
  const out = tmp();
  const ctx = { fullName: "x/y", url: "u", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [{ name: "game-linux-x86_64.tar.zst", size: 1, url: "http://127.0.0.1:9/x" }] }] };
  const plan = structuredClone(fakePlan); plan.build.release_asset = "game-linux-x86_64.tar.zst";
  const m = await setupGame({ plan, ctx, outDir: out, target: "windows" });
  assert.equal(m.status, "unsupported"); assert.match(m.statusDetail, /Mac\/Linux build/);
});

test("download verifies GitHub's digest and refuses a bad one; disk check refuses when short", async () => {
  const { download, freeBytes } = await import("../src/setup.js");
  const d = tmp();
  const body = Buffer.from("release bytes");
  const sha = (await import("node:crypto")).createHash("sha256").update(body).digest("hex");
  const fetchImpl = async () => new Response(body, { status: 200, headers: { "content-length": String(body.length) } });
  const ok = await download("http://x/a.zip", path.join(d, "a.zip"), () => {}, { digest: `sha256:${sha}`, fetchImpl });
  assert.equal(ok.verified, true);
  await assert.rejects(download("http://x/b.zip", path.join(d, "b.zip"), () => {}, { digest: "sha256:" + "0".repeat(64), fetchImpl }), /didn't match/);
  assert.ok(!fs.existsSync(path.join(d, "b.zip")), "bad download deleted");
  assert.equal((await download("http://x/c.zip", path.join(d, "c.zip"), () => {}, { fetchImpl })).verified, null);
  assert.equal(freeBytes(d, () => ({ bavail: 10n, bsize: 4096n })), 40960);
  const ctx = { fullName: "x/y", url: "u", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [{ name: "big.zip", size: 5_000_000_000, url: "http://127.0.0.1:9/x" }] }] };
  const plan = structuredClone(fakePlan); plan.build.release_asset = "big.zip";
  await assert.rejects(setupGame({ plan, ctx, outDir: d, statfs: () => ({ bavail: 100n, bsize: 4096n }) }), /Not enough space/);
});

test("unpacking leaves the app responsive (it froze on large game updates)", async () => {
  const root = tmp(), zip = new AdmZip();
  zip.addFile("big.bin", crypto.randomBytes(24 * 1024 * 1024));
  const zipPath = path.join(root, "big.zip"); zip.writeZip(zipPath);
  let ticks = 0; const t = setInterval(() => ticks++, 1);
  try { await extractZip(zipPath, path.join(root, "out")); } finally { clearInterval(t); }
  assert.ok(ticks > 0, "nothing else could run while the archive unpacked");
});

test("every game folder says its version, maker and project page in plain text", async () => {
  const out = tmp();
  const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1.2", url: "https://github.com/x/y/releases/tag/v1.2", assets: [] }] };
  await setupGame({ plan: structuredClone(fakePlan), ctx, outDir: out });
  const about = fs.readFileSync(path.join(out, "Skate 3 - Xbox 360", "About This Game.txt"), "utf8");
  assert.match(about, /^Skate 3\n/);
  assert.match(about, /Version: not from a release/); // the fixture's download isn't in its release
  assert.match(about, /Made by: x\n/);
  assert.match(about, /Project page \(updates and help\): https:\/\/github\.com\/x\/y\n/);
});

test("two games in one batch sharing a picked file both get it, and the original stays", async () => {
  const out = tmp(), src = tmp();
  const iso = path.join(src, "shared.iso"); fs.writeFileSync(iso, "iso-bytes");
  const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [] }] };
  const a = structuredClone(fakePlan), b = structuredClone(fakePlan); b.game_title = "Skate 3 Other Port";
  const { results } = await setupBatch([{ url: "a", ctx, plan: a, picks: { 0: iso } }, { url: "b", ctx, plan: b, picks: { 0: iso } }], { outDir: out, mode: "move" });
  assert.ok(results.every((r) => r.ok), JSON.stringify(results));
  assert.ok(fs.existsSync(path.join(out, "Skate 3 - Xbox 360", "Game Files", "shared.iso")));
  assert.ok(fs.existsSync(path.join(out, "Skate 3 Other Port - Xbox 360", "Game Files", "shared.iso")));
  assert.ok(fs.existsSync(iso), "a shared pick is copied, not moved");
});

test("a published, scanned game sets up without reading its project on GitHub", async () => {
  const sha = "ab".repeat(32);
  const plan = structuredClone(fakePlan); plan.build.release_tag = "v1 beta"; plan.build.scanned = { sha256: sha, size: 5, at: "2026-10-30", engine: "ClamAV" };
  const published = { plans: { "github:x/y": { tag: "v1 beta", generatedAt: "2026-10-30", targets: { windows: { redirect_repo: null, games: [plan] } } } } };
  const fetchContext = async () => { throw new Error("read GitHub"); };
  const [it] = await analyzeOne("https://github.com/x/y", { published, fetchContext, log() {} });
  assert.equal(it.planSource, "published");
  assert.deepEqual(it.ctx.releases[0].assets[0], { name: "Skate3Recomp-Windows.zip", size: 5, url: "https://github.com/x/y/releases/download/v1%20beta/Skate3Recomp-Windows.zip", digest: `sha256:${sha}` });
  // Picking another version still reads the release list; so does a plan whose file has no clean scan.
  await assert.rejects(analyzeOne("https://github.com/x/y", { published, fetchContext, log() {}, fullContext: true }), /read GitHub/);
  delete plan.build.scanned;
  await assert.rejects(analyzeOne("https://github.com/x/y", { published, fetchContext, log() {} }), /read GitHub/);
});

// ARM Linux: the ARM file beside a planned x64 Linux one, and the steps made from it.
import { armTwin as _armTwin } from "../src/targets.js";
import { addArmLinux as _addArmLinux } from "../src/follow.js";
test("armTwin picks the one ARM Linux download that matches, and nothing else", () => {
  const a = (...n) => n.map((name) => ({ name }));
  assert.equal(_armTwin(a("Game-1.0-linux-x86_64.tar.gz", "Game-1.0-linux-aarch64.tar.gz"), "Game-1.0-linux-x86_64.tar.gz")?.name, "Game-1.0-linux-aarch64.tar.gz");
  assert.equal(_armTwin(a("Severed_Chains_Linux.tar.gz", "Severed_Chains_Linux_ARM64.tar.gz"), "Severed_Chains_Linux.tar.gz")?.name, "Severed_Chains_Linux_ARM64.tar.gz");
  // a server, a handheld-launcher bundle, a 32-bit build, a different packing, two candidates: no pick
  assert.equal(_armTwin(a("game-linux64.zip", "game-server-linux-arm64.zip"), "game-linux64.zip"), null);
  assert.equal(_armTwin(a("crusader-linux-x64.zip", "crusader-linux-portmaster-aarch64.zip"), "crusader-linux-x64.zip"), null);
  assert.equal(_armTwin(a("nox-linux-i386.tar.gz", "nox-linux-armhf.tar.gz"), "nox-linux-i386.tar.gz"), null);
  assert.equal(_armTwin(a("spelunky-linux-x86_64.AppImage", "spelunky-linux-arm64.zip"), "spelunky-linux-x86_64.AppImage"), null);
  assert.equal(_armTwin(a("ico-linux.tar.gz", "ico-linux-arm64.tar.gz", "ico-linux-arm64-portable.tar.gz"), "ico-linux.tar.gz"), null);
});
test("addArmLinux adds ARM steps once, without the x64 file's scan or copy, and never over hand-made ones", () => {
  const entry = { targets: { linux: { games: [{ game_title: "G", first_run: ["Extract G-linux-x86_64.zip"], build: { method: "release", release_tag: "v1", release_asset: "G-linux-x86_64.zip", executable: "G-x86_64", scanned: { sha256: "a" }, mirror: true, next: { release_tag: "v2" } } }] } } };
  const rel = [{ tag: "v1", assets: [{ name: "G-linux-x86_64.zip" }, { name: "G-linux-aarch64.zip" }] }];
  const added = _addArmLinux(entry, rel);
  assert.equal(added.length, 1);
  const b = entry.targets["linux-arm64"].games[0].build;
  assert.equal(b.release_asset, "G-linux-aarch64.zip"); assert.equal(b.executable, "G-aarch64");
  assert.equal(b.scanned, undefined); assert.equal(b.mirror, undefined); assert.equal(b.next, undefined);
  assert.deepEqual(entry.targets["linux-arm64"].games[0].first_run, ["Extract G-linux-aarch64.zip"]);
  assert.equal(entry.targets.linux.games[0].build.scanned.sha256, "a"); // the x64 steps are left alone
  assert.equal(_addArmLinux(entry, rel).length, 0); // second run: nothing new
  const hand = { targets: { linux: entry.targets.linux, "linux-arm64": { games: [] } } };
  assert.equal(_addArmLinux(hand, rel).length, 0);
});

test("a single-program release (AppImage, portable .exe) stays in the game folder after setup", async () => {
  for (const [name, target] of [["Game-x86_64.AppImage", "linux"], ["Game-Portable.exe", "windows"]]) {
    const out = tmp();
    const plan = structuredClone(fakePlan); plan.build.release_asset = name; plan.build.release_tag = "v1"; plan.game_files = [];
    const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [{ name, size: 4, url: "data:application/octet-stream;base64,f0VMRg==" }] }] };
    const m = await setupGame({ plan, ctx, outDir: out, target });
    assert.equal(m.status, "ready", `${name}: ${m.statusDetail}`);
    assert.ok(fs.existsSync(path.join(out, gameFolderName(plan), name)), `${name} was deleted after setup`);
  }
});

test("Prepare Games moves a staged Companion File into place even when picked files are copied", async () => {
  const { setStagingDir } = await import("../src/companion.js");
  const out = tmp(), stage = tmp(), mine = tmp();
  setStagingDir(stage);
  try {
    const staged = path.join(stage, "g1", "row-0", "source-2", "HD Pack.zip"); fs.mkdirSync(path.dirname(staged), { recursive: true }); fs.writeFileSync(staged, "pack-bytes");
    const own = path.join(mine, "my game.iso"); fs.writeFileSync(own, "iso-bytes");
    const ctx = { fullName: "x/y", url: "https://github.com/x/y", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [] }] };
    const plan = structuredClone(fakePlan);
    plan.game_files = [{ ...plan.game_files[0], kind: "companion", label: "HD Texture Pack", expected_filename: "hd.zip", drop_into: "Mods" }, { ...plan.game_files[0], expected_filename: "game.iso" }];
    await setupGame({ plan, ctx, outDir: out, picks: { 0: staged, 1: own }, mode: "copy" });
    const dir = path.join(out, "Skate 3 - Xbox 360");
    assert.equal(fs.readFileSync(path.join(dir, "Mods", "hd.zip"), "utf8"), "pack-bytes");
    assert.ok(!fs.existsSync(staged), "the staged copy was moved, not copied");
    assert.ok(fs.existsSync(own), "the player's own file was copied as they asked");
    assert.ok(Plan.shape.game_files.element.shape.kind.options.includes("companion"), "plans can have Companion File rows");
  } finally { setStagingDir(null); }
});
