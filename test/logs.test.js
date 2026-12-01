import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rotateLog, shiftLaunchLogs, launchLogs, tailText, numbered } from "../src/logs.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "db-logs-"));

test("the app log rotates once it passes the limit, keeping one older copy", () => {
  const d = tmp(), f = path.join(d, "decomp-buddy.log");
  fs.writeFileSync(f, "x".repeat(100));
  assert.equal(rotateLog(f, { max: 200 }), false); // under the limit: left alone
  fs.appendFileSync(f, "y".repeat(150));
  assert.equal(rotateLog(f, { max: 200 }), true);
  assert.equal(fs.existsSync(f), false);
  assert.equal(fs.statSync(path.join(d, "decomp-buddy.1.log")).size, 250);
  fs.writeFileSync(f, "z".repeat(300)); rotateLog(f, { max: 200 }); // the older copy is replaced, never piled up
  assert.deepEqual(fs.readdirSync(d).sort(), ["decomp-buddy.1.log"]);
  assert.equal(fs.readFileSync(path.join(d, "decomp-buddy.1.log"), "utf8"), "z".repeat(300));
  assert.equal(rotateLog(path.join(d, "missing.log")), false);
});

test("each game keeps its last five launch logs, newest first", () => {
  const d = tmp(), f = path.join(d, "decomp-buddy-launch.log");
  for (let i = 1; i <= 7; i++) { shiftLaunchLogs(f); fs.writeFileSync(f, `run ${i}`); }
  const kept = launchLogs(f);
  assert.deepEqual(kept.map((p) => path.basename(p)), ["decomp-buddy-launch.log", "decomp-buddy-launch.1.log", "decomp-buddy-launch.2.log", "decomp-buddy-launch.3.log", "decomp-buddy-launch.4.log"]);
  assert.deepEqual(kept.map((p) => fs.readFileSync(p, "utf8")), ["run 7", "run 6", "run 5", "run 4", "run 3"]);
  assert.equal(fs.readdirSync(d).length, 5);
  assert.equal(numbered("/x/a.log", 2), "/x/a.2.log");
});

test("a huge log is read from its end only", () => {
  const d = tmp(), f = path.join(d, "big.log");
  fs.writeFileSync(f, "a".repeat(5000) + "THE END");
  const t = tailText(f, 100);
  assert.ok(t.endsWith("THE END") && t.startsWith("[earlier lines left out]") && t.length < 140);
  assert.equal(tailText(path.join(d, "none.log")), "");
});
