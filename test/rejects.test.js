import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenFacts, rejectsList } from "../src/rejects.js";
import { platformsOfAsset } from "../src/sources/finds.js";

// A job context the way src/sources/finds.js builds it: platforms from the release file names.
const ctxOf = (...files) => ({ platforms: [...new Set(files.flatMap(platformsOfAsset))], releases: files.length ? [{ tag: "v1", files }] : [] });

test("hiddenFacts: what it plays on, from real release file names", () => {
  assert.deepEqual(hiddenFacts(ctxOf("LAS.Recomp-v0.6.0-windows.zip", "LAS.Recomp-v0.6.0-linux-x86_64.AppImage", "LAS.Recomp-v0.6.0-linux-aarch64.AppImage"), { console: "Nintendo 64", at: "2026-11-30T20:00:00Z" }),
    { console: "Nintendo 64", platforms: ["Windows", "Linux", "Linux (ARM)"], hasDownload: true, decidedAt: "2026-11-30" });
  assert.deepEqual(hiddenFacts(ctxOf("DKC2RecompSwitch.nro")).platforms, ["Switch"]);
  assert.deepEqual(hiddenFacts(ctxOf("HeartSoulRecomp-0.4.0.apk")).platforms, ["Android"]);
  // A zip whose name doesn't say the computer is still a download.
  assert.deepEqual(hiddenFacts(ctxOf("UFC3-Recomp-v1.0.2.zip"), { console: "Unknown" }), { hasDownload: true }, "no platform, no 'Unknown' console");
  assert.deepEqual(hiddenFacts(ctxOf()), {}, "no releases: nothing to say");
  assert.deepEqual(hiddenFacts(undefined, { at: "2026-11-30T01:00:00Z" }), { decidedAt: "2026-11-30" });
});

test("rejectsList: downloads first, newest first; Maddie's removals, gone repos and repo-less ids are left out", () => {
  const hidden = [
    { repo: "a/old-tool", title: "Old Tool", reason: "A tool" },
    { repo: "Zelda/WW-Recomp", title: "The Wind Waker", reason: "Moved to an iPhone-only project", console: "GameCube", platforms: ["Windows", "Linux"], hasDownload: true, decidedAt: "2026-11-20" },
    { repo: "b/removed", title: "Removed", reason: "Removed by Maddie", was: { repo: "b/removed" } },
    { repo: "c/gone", title: "c/gone", reason: "The repo no longer exists.", gone: "2026-11-30" },
    { id: "project:nelumbo", title: "Lotus Trilogy", reason: "Not on GitHub" },
    { repo: "d/zip", host: "gitlab", title: "Zip Only", reason: "A copy", hasDownload: true, decidedAt: "2026-11-29" },
    { repo: "e/new-tool", title: "New Tool", reason: "A tool", decidedAt: "2026-11-30" },
    { repo: "f/undated", title: "Undated", reason: "Not a game" },
    { repo: "g/cut-sho...", title: "g/cut-sho...", reason: "Not a game" },
  ];
  const { rejects, count } = rejectsList(hidden);
  assert.equal(count, 5);
  assert.deepEqual(rejects.map((r) => r.key), ["gitlab:d/zip", "github:zelda/ww-recomp", "github:e/new-tool", "github:f/undated", "github:a/old-tool"]);
  assert.deepEqual(rejects[1], { key: "github:zelda/ww-recomp", repo: "Zelda/WW-Recomp", host: "github", title: "The Wind Waker", originalConsole: "GameCube",
    playsOn: ["Windows", "Linux"], reason: "Moved to an iPhone-only project", decidedAt: "2026-11-20", hasDownload: true });
  assert.deepEqual([rejects[0].host, rejects[0].playsOn, rejects[0].hasDownload], ["gitlab", [], true]);
  assert.deepEqual([rejects[4].originalConsole, rejects[4].decidedAt, rejects[4].hasDownload], [null, null, false]);
});

test("backfillHidden: fills in what the cached job contexts know, never overwrites", async () => {
  const { backfillHidden } = await import("../scripts/triage.mjs");
  const w = { hidden: [
    { repo: "a/port", title: "Port", reason: "r" },
    { repo: "b/kept", title: "Kept", reason: "r", console: "Xbox 360", decidedAt: "2026-11-01" },
    { repo: "c/unknown", title: "Unknown", reason: "r" },
    { repo: "d/lab", host: "gitlab", title: "Lab", reason: "r" },
    { id: "project:x", title: "X", reason: "r" },
  ] };
  const ctx = { "a/port": ctxOf("TM2Recomp-Win.zip"), "b/kept": ctxOf(), "gitlab:d/lab": ctxOf("game.apk") };
  const answers = { "a/port": { console: "PlayStation 2", at: Date.parse("2026-11-28T12:00:00Z") }, "b/kept": { console: "PC", at: Date.parse("2026-11-29T00:00:00Z") } };
  assert.equal(backfillHidden(w, (k) => ctx[k.toLowerCase()], (k) => answers[k.toLowerCase()]), 2);
  assert.deepEqual(w.hidden[0], { repo: "a/port", title: "Port", reason: "r", console: "PlayStation 2", platforms: ["Windows"], hasDownload: true, decidedAt: "2026-11-28" });
  assert.deepEqual(w.hidden[1], { repo: "b/kept", title: "Kept", reason: "r", console: "Xbox 360", decidedAt: "2026-11-01" }, "her facts stay");
  assert.deepEqual(w.hidden[2], { repo: "c/unknown", title: "Unknown", reason: "r" });
  assert.deepEqual(w.hidden[3].platforms, ["Android"], "GitLab entries are looked up as gitlab:owner/repo");
});
