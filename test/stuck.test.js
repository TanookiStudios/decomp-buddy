import { test } from "node:test";
import assert from "node:assert/strict";
import { stuckItems } from "../src/stuck.js";

const g = (key, outcome, stage, note = "") => ({ key, title: key, outcome, stage, steps: [{ id: stage, label: stage === "scan" ? "Virus And Malware Scan" : "Install Instructions", state: "now", note }] });
test("Stuck Alarm: 3 days at one step, its own memory of when, plans' dates for games already waiting, live games ignored", () => {
  const status = { games: [g("a", "queued", "scan", "Waiting for its scan"), g("b", "queued", "steps"), g("c", "live", "live"), g("d", "blocked", "scan", "flagged")] };
  const now = new Date("2026-12-05T10:00:00Z");
  const r = stuckItems(status, { "b|steps": "2026-12-04" }, { a: { generatedAt: "2026-11-21T16:11:01Z" } }, now);
  assert.deepEqual(r.items.map((i) => [i.key, i.days, i.stage, i.why]), [["a", 14, "Virus And Malware Scan", "Waiting for its scan"]]);
  assert.equal(r.since["d|scan"], "2026-12-05"); assert.equal(r.since["b|steps"], "2026-12-04"); assert.equal(r.since["c|live"], undefined);
  const later = stuckItems(status, r.since, {}, new Date("2026-12-08T10:00:00Z"));
  assert.deepEqual(later.items.map((i) => i.key).sort(), ["a", "b", "d"]);
});
