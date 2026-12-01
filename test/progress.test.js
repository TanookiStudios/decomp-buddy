import { test } from "node:test";
import assert from "node:assert/strict";
import { decompDevProject, decompDevPercent, badgePercent, applyProgress } from "../src/progress.js";

test("decomp.dev: the badge's project and the report's matched-code percent", () => {
  assert.equal(decompDevProject("[![Code](https://decomp.dev/zeldaret/tww.svg?mode=shield&measure=code)](https://decomp.dev/zeldaret/tww)"), "zeldaret/tww");
  assert.equal(decompDevProject("no badge"), null);
  assert.equal(decompDevPercent({ measures: { matched_code_percent: 80.226204 } }), 80.2);
  assert.equal(decompDevPercent({ measures: {} }), null);
  assert.equal(decompDevPercent(null), null);
});

test("README badges: only a progress-like label with a percent counts", () => {
  assert.equal(badgePercent("![p](https://img.shields.io/badge/progress-62.5%25-green)"), 62.5);
  assert.equal(badgePercent("![p](https://img.shields.io/badge/Decompiled-40%25-blue?style=flat)"), 40);
  assert.equal(badgePercent("![p](https://img.shields.io/badge/license-MIT-blue) ![s](https://img.shields.io/badge/stars-90%25-x)"), null);
  assert.equal(badgePercent("![p](https://img.shields.io/badge/progress-140%25-red)"), null);
  assert.equal(badgePercent("nothing"), null);
});

test("applyProgress keeps every other field (box art too) and only clears a bar it re-checked", () => {
  const doc = { updatedAt: "x", hidden: [{ repo: "h/h" }], games: [
    { repo: "A/One", title: "One", boxartUrl: "https://art/1.png", archive: [{ url: "u" }] },
    { repo: "b/two", title: "Two", boxartUrl: "https://art/2.png", progress: { percent: 10, source: "s" } },
    { repo: "c/three", title: "Three", progress: { percent: 5, source: "s" } }] };
  const { doc: out, set, cleared } = applyProgress(doc, { "a/one": { percent: 62.5, source: "https://decomp.dev/a/one" } }, new Set(["a/one", "b/two"]));
  assert.deepEqual(out.games[0], { repo: "A/One", title: "One", boxartUrl: "https://art/1.png", archive: [{ url: "u" }], progress: { percent: 62.5, source: "https://decomp.dev/a/one" } });
  assert.deepEqual(out.games[1], { repo: "b/two", title: "Two", boxartUrl: "https://art/2.png" });
  assert.deepEqual(out.games[2], doc.games[2]); // not re-checked: kept
  assert.deepEqual(out.hidden, doc.hidden);
  assert.equal(out.updatedAt, "x");
  assert.deepEqual([set, cleared], [1, 1]);
});
