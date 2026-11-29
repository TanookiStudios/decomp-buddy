import test from "node:test";
import assert from "node:assert/strict";
import { applyMirror, fileUrl, sourceJobs } from "../src/mirror.js";

const SHA = "a".repeat(64), OLD = "b".repeat(64);
const plans = () => ({ plans: { "github:o/r": { tag: "v2", targets: { windows: { games: [{ build: { method: "release", release_tag: "v2", release_asset: "g v2.zip", scanned: { sha256: SHA, size: 5 }, previous: { release_tag: "v1", release_asset: "g.zip", scanned: { sha256: OLD } } } }] } } } } });

test("mirror: only builds whose exact file is in the ledger are marked as ours", () => {
  const p = plans();
  assert.equal(applyMirror(p, { files: { [SHA]: { key: `${SHA}/g v2.zip` } } }), 1);
  const b = p.plans["github:o/r"].targets.windows.games[0].build;
  assert.equal(b.mirror, true); assert.equal(b.previous.mirror, undefined);
  applyMirror(p, { files: {} }); assert.equal(b.mirror, undefined); // a file taken down stops being offered
});

test("mirror: the newest saved source zip is attached to its project", () => {
  const p = plans();
  applyMirror(p, { other: { "source/github/o/r/v1.zip": { kind: "source", repo: "github:o/r", tag: "v1", size: 3, at: "2026-11-01" }, "source/github/o/r/v2.zip": { kind: "source", repo: "github:o/r", tag: "v2", size: 4, at: "2026-11-13" } } });
  assert.deepEqual(p.plans["github:o/r"].source, { url: "https://files.decompbuddy.com/source/github/o/r/v2.zip", tag: "v2", size: 4 });
  assert.equal(fileUrl(SHA, "g v2.zip"), `https://files.decompbuddy.com/${SHA}/g%20v2.zip`);
});

test("heldRepos: only projects whose current download we hold", async () => {
  const { heldRepos } = await import("../src/mirror.js");
  const g = (asset, mirror) => ({ games: [{ build: { method: "release", release_asset: asset, ...(mirror ? { mirror: true } : {}) } }] });
  const plans = { plans: {
    "github:a/kept": { targets: { linux: g("k.AppImage", true) } },
    "github:b/notheld": { targets: { linux: g("n.AppImage", false) } },
    "codeberg:c/held": { targets: { linux: g("c.zip", true) } },
  } };
  assert.deepEqual([...heldRepos(plans)], ["a/kept"]);
});

test("Coming Soon projects get their source saved too, after the listed games, once every three months", () => {
  const plans = { plans: { "github:a/listed": { tag: "v1", targets: {} } } };
  const soon = [{ repo: "Some/Soon" }, { repo: "a/listed" }, { repo: "g/lab", host: "gitlab" }];
  const now = new Date("2026-11-28T12:00:00Z");
  const jobs = sourceJobs(plans, { other: {} }, now, soon);
  assert.deepEqual(jobs.map((j) => j.planKey), ["github:a/listed", "github:some/soon", "gitlab:g/lab"]);
  assert.equal(jobs[1].url, "https://github.com/some/soon/archive/HEAD.zip");
  assert.equal(jobs[1].key, "source/github/some/soon/HEAD-2026-11-28.zip");
  // Saved 60 days ago: not yet due. 100 days ago: due again.
  const at = (d) => ({ other: { x: { kind: "source", repo: "github:some/soon", tag: null, at: new Date(now - d * 864e5).toISOString() } } });
  assert.ok(!sourceJobs(plans, at(60), now, soon).some((j) => j.planKey === "github:some/soon"));
  assert.ok(sourceJobs(plans, at(100), now, soon).some((j) => j.planKey === "github:some/soon"));
});
