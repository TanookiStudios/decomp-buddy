import { test } from "node:test";
import assert from "node:assert/strict";
import { progressNote } from "../src/run.js";

test("Update Everything panel: download percentages every 5% at most, then the steps after", () => {
  assert.deepEqual(progressNote("Downloading game.zip 12% of 80 MB", -1), { pct: 12, detail: "Downloading… 12%" });
  assert.equal(progressNote("Downloading game.zip 14%", 12), null);
  assert.deepEqual(progressNote("Downloading game.zip 17%", 12).pct, 17);
  assert.deepEqual(progressNote("100%", 97), { pct: 100, detail: "Downloading… 100%" });
  assert.equal(progressNote("100%", 100), null);
  assert.deepEqual(progressNote("Unpacking game.zip…"), { detail: "Unpacking game.zip…" });
  assert.equal(progressNote("Release v1 has 3 assets"), null);
});
