import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scanKey, pickRelease, applyScans, scanSummary } from "../src/scan.js";
import { download } from "../src/setup.js";

const build = (asset, tag = "v1") => ({ method: "release", release_asset: asset, release_tag: tag });
const plansOf = (...builds) => ({ plans: { "github:a/b": { tag: "v1", targets: { windows: { games: builds.map((b, i) => ({ game_title: `G${i}`, build: b })) } } } } });

test("pickRelease: the plan's tag when it has the file, else any release that does", () => {
  const rels = [{ tag: "v2", assets: [{ name: "g.zip", url: "u2" }] }, { tag: "v1", assets: [{ name: "g.zip", url: "u1" }] }];
  assert.equal(pickRelease(rels, build("g.zip", "v1")).asset.url, "u1");
  assert.equal(pickRelease(rels, build("g.zip", "gone")).release.tag, "v2");
  assert.equal(pickRelease(rels, build("other.zip")).asset, null);
});

test("applyScans marks clean files with their fingerprint, blocks flagged ones, and clears stale marks", () => {
  const ok = build("ok.zip"), bad = build("bad.zip"), none = build("new.zip");
  none.scanned = { sha256: "old" }; // a previous result that no longer has a record
  const plans = plansOf(ok, bad, none);
  const scans = { files: {
    [scanKey("github:a/b", ok)]: { sha256: "aa", size: 7, clean: true, at: "2026-10-18", engine: "ClamAV" },
    [scanKey("github:a/b", bad)]: { sha256: "bb", clean: false, signature: "Win.Trojan.X", at: "2026-10-18", engine: "ClamAV" },
  } };
  assert.equal(applyScans(plans, scans), 2);
  assert.deepEqual(ok.scanned, { sha256: "aa", size: 7, at: "2026-10-18", engine: "ClamAV" });
  assert.equal(bad.scanned.flagged, true); assert.equal(bad.scanned.signature, "Win.Trojan.X");
  assert.equal(none.scanned, undefined);
  // A flagged file reviewed by hand and cleared counts as clean.
  applyScans(plans, scans, { bb: { reason: "false positive: libc++ thread symbols" } }); assert.equal(bad.scanned.sha256, "bb");
  // Ran out of time: not a verdict, so not flagged and not pinned.
  scans.files[scanKey("github:a/b", none)] = { sha256: "dd", clean: false, signature: "Heuristics.Limits.Exceeded.MaxScanTime" };
  applyScans(plans, scans); assert.equal(none.scanned, undefined);
  applyScans(plans, scans, { dd: { reason: "too big to scan, tested by hand" } }); assert.equal(none.scanned.sha256, "dd");
  // Reviewed by fingerprint: a different file under the same name stays blocked.
  scans.files[scanKey("github:a/b", bad)].sha256 = "cc";
  applyScans(plans, scans, { bb: { reason: "x" } }); assert.equal(bad.scanned.flagged, true);
});

test("scanSummary: badge only when every download in the plan is scanned clean", () => {
  const a = build("a.zip"), b = build("b.zip");
  const entry = plansOf(a, b).plans["github:a/b"];
  assert.equal(scanSummary(entry), null);
  a.scanned = { sha256: "1", at: "2026-10-18T02", engine: "ClamAV" };
  assert.equal(scanSummary(entry), null);
  b.scanned = { sha256: "2", at: "2026-10-17T09", engine: "ClamAV" };
  assert.deepEqual(scanSummary(entry), { at: "2026-10-17T09", engine: "ClamAV", files: 2 });
  b.scanned = { flagged: true };
  assert.deepEqual(scanSummary(entry), { flagged: true });
  assert.equal(scanSummary({ targets: { windows: { games: [{ build: { method: "source" } }] } } }), null);
  // A file that left every release can't be installed: the rest decide.
  delete b.scanned; b.gone = "2026-10-26";
  assert.deepEqual(scanSummary(entry), { at: "2026-10-18T02", engine: "ClamAV", files: 1 });
  a.gone = "2026-10-26";
  assert.equal(scanSummary(entry), null);
});

test("scanSummary: an ARM Linux copy waiting for its scan (or flagged) never holds the game back", () => {
  const x64 = build("g-x86_64.zip"), arm = build("g-aarch64.zip");
  x64.scanned = { sha256: "1", at: "2026-11-29T01", engine: "ClamAV" };
  const entry = { targets: { linux: { games: [{ game_title: "G", build: x64 }] }, "linux-arm64": { fromLinux: true, games: [{ game_title: "G", build: arm }] } } };
  assert.deepEqual(scanSummary(entry), { at: "2026-11-29T01", engine: "ClamAV", files: 1 });
  arm.scanned = { flagged: true };
  assert.deepEqual(scanSummary(entry), { at: "2026-11-29T01", engine: "ClamAV", files: 1 });
  arm.scanned = { sha256: "2", at: "2026-11-29T02", engine: "ClamAV" };
  assert.equal(scanSummary(entry).files, 2);
});

test("download refuses a file that changed after it was scanned", async () => {
  const s = http.createServer((_q, res) => res.end("swapped bytes"));
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const dest = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "scan-")), "g.zip");
  try {
    await assert.rejects(download(`http://127.0.0.1:${s.address().port}/g.zip`, dest, () => {}, { digest: `sha256:${"0".repeat(64)}`, scanned: true }), /changed since Decomp Buddy scanned it/);
  } finally { s.close(); }
  assert.equal(fs.existsSync(dest), false); assert.equal(fs.existsSync(`${dest}.part`), false);
});

test("a file released by hand without proof can't claim a clean scan", () => {
  const key = "github:a/b", b = build("x.exe");
  const plans = { plans: { [key]: { tag: "v1", targets: { windows: { games: [{ build: b }] } } } } };
  const scans = { files: { [scanKey(key, b)]: { sha256: "abc", size: 1, at: "2026-11-04", engine: "ClamAV 1.5.4", clean: false, signature: "Win.Trojan.Test" } } };
  applyScans(plans, scans, {});
  assert.deepEqual(scanSummary(plans.plans[key]), { flagged: true });
  applyScans(plans, scans, { abc: { reason: "proven false alarm" } });
  assert.equal(scanSummary(plans.plans[key]).at, "2026-11-04");
  applyScans(plans, scans, { abc: { reason: "her call", unproven: true } });
  assert.deepEqual(scanSummary(plans.plans[key]), { handChecked: true });
});

test("scanSummary: a build the host lost still counts when we hold our scanned copy", () => {
  const b = (extra) => ({ method: "release", release_asset: "g.zip", release_tag: "v1", scanned: { sha256: "a".repeat(64), at: "2026-11-05T00:00:00Z", engine: "ClamAV" }, gone: "2026-11-14", ...extra });
  const entry = (build) => ({ targets: { windows: { games: [{ build }] } } });
  assert.equal(scanSummary(entry(b({}))), null); // gone and not ours: nothing to offer
  assert.equal(scanSummary(entry(b({ mirror: true }))).files, 1); // gone from the host, kept by us: still listed
});

test("scanFiles: this computer's downloads with their scan state, falling back the way setup does", async () => {
  const { scanFiles } = await import("../src/scan.js");
  const b = (asset, scanned) => ({ game_title: "Zelda", build: { method: "release", release_tag: "v1", release_asset: asset, ...(scanned ? { scanned } : {}) } });
  const entry = { targets: {
    windows: { games: [b("win.zip", { sha256: "a".repeat(64), size: 10, at: "2026-11-01T00:00:00Z", engine: "ClamAV 1.5.4/1/Sun Nov  1 00:00:00 2026" })] },
    "macos-arm64": { games: [b("mac.zip", { sha256: "b".repeat(64), size: 20, at: "2026-11-02T00:00:00Z", engine: "ClamAV", handChecked: true })] },
    linux: { games: [b("linux.zip", { flagged: true, signature: "Win.Trojan.X", at: "x", engine: "ClamAV" }), b("linux2.zip")] },
  } };
  const w = scanFiles(entry, { target: "windows" });
  assert.equal(w.here, true); assert.deepEqual(w.files.map((f) => [f.name, f.state, f.sha256.slice(0, 2), f.size]), [["win.zip", "clean", "aa", 10]]);
  assert.deepEqual(scanFiles(entry, { target: "macos-x64" }).files.map((f) => [f.name, f.state]), [["mac.zip", "hand"]]);
  assert.deepEqual(scanFiles(entry, { target: "linux" }).files.map((f) => [f.name, f.state, f.signature]), [["linux.zip", "flagged", "Win.Trojan.X"], ["linux2.zip", "waiting", null]]);
  const none = scanFiles(entry, { target: "android" });
  assert.equal(none.here, false); assert.equal(none.files.length, 4);
  assert.deepEqual(scanFiles(entry, { target: "windows", gameTitle: "Other" }).files, []);
});

test("second scanner: YARA output is read into rule names; warnings aren't hits", async () => {
  const { parseYara } = await import("../src/scan.js");
  assert.deepEqual(parseYara("warning: rule \"X\" is slowing down scanning\nWin32_Ransomware_WannaCry /tmp/a.exe\nWin32_Ransomware_WannaCry /tmp/b.exe\nLinux_Backdoor_BPFDoor /tmp/c\n"), ["Linux_Backdoor_BPFDoor", "Win32_Ransomware_WannaCry"]);
  assert.deepEqual(parseYara(""), []);
});

test("second scanner: shadow mode records a YARA hit but never blocks; with the gate on it blocks until reviewed for YARA", async () => {
  const { applyScans, scanKey } = await import("../src/scan.js");
  const build = { method: "release", release_tag: "v1", release_asset: "g.zip" };
  const plans = () => ({ plans: { "github:a/b": { targets: { windows: { games: [{ build: { ...build } }] } } } } });
  const rec = { sha256: "s1", size: 1, tag: "v1", at: "t", engine: "ClamAV", clean: true, engines: { clamav: { clean: true }, yara: { hits: ["Win32_Trojan_Emotet"], rules: "ReversingLabs e0a0be5" } } };
  const scans = { files: { [scanKey("github:a/b", build)]: rec } };
  const got = (p) => p.plans["github:a/b"].targets.windows.games[0].build.scanned;
  let p = plans(); applyScans(p, scans); assert.equal(got(p).sha256, "s1", "shadow mode: still installable");
  p = plans(); applyScans(p, scans, {}, { yaraGate: true }); assert.deepEqual([got(p).flagged, got(p).signature], [true, "YARA Win32_Trojan_Emotet"]);
  p = plans(); applyScans(p, scans, { s1: { reason: "ClamAV false alarm" } }, { yaraGate: true }); assert.equal(got(p).flagged, true, "a ClamAV review doesn't clear a YARA hit");
  p = plans(); applyScans(p, scans, { s1: { reason: "read by hand", yara: true } }, { yaraGate: true }); assert.equal(got(p).sha256, "s1");
});
