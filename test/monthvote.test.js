import { test } from "node:test";
import assert from "node:assert/strict";
import { previousMonth, monthOf, voteOutcome, decideWinner } from "../src/monthvote.js";

test("months: the one before, across a new year", () => {
  assert.equal(previousMonth(new Date("2026-12-01T00:00:05Z")), "2026-11");
  assert.equal(previousMonth(new Date("2027-01-01T10:00:00Z")), "2026-12");
  assert.equal(monthOf(new Date("2026-11-30T23:59:59Z")), "2026-11");
});

test("voteOutcome: one honest message per answer", () => {
  assert.deepEqual(voteOutcome(200, { ok: true, month: "2026-11" }), { ok: true, month: "2026-11" });
  assert.equal(voteOutcome(409, { ok: false, error: "already_voted", month: "2026-11" }).already, true);
  assert.match(voteOutcome(429, {}).message, /try again later/);
  assert.match(voteOutcome(400, { error: "bad_game" }).message, /didn't recognize/);
  assert.match(voteOutcome(500, null).message, /internet/);
});

test("decideWinner: only a finished month with 10+ votes, a clear leader, written once", () => {
  const now = new Date("2026-12-01T01:00:00Z"), ans = (total, standings, month = "2026-11") => ({ ok: true, month, total, standings });
  const win = decideWinner({ months: [{ month: "2026-10", game: "github:a/b" }] }, "2026-11", ans(12, [{ game: "GitHub:X/Y", votes: 7 }, { game: "github:a/b", votes: 5 }]), (id) => (id === "GitHub:X/Y" ? "Why" : null), now);
  assert.deepEqual(win.added, { month: "2026-11", game: "github:x/y", title: "Why", votes: 7, total: 12 });
  assert.deepEqual(win.doc.months.map((m) => m.month), ["2026-11", "2026-10"]);
  assert.equal(decideWinner(win.doc, "2026-11", ans(12, [{ game: "github:x/y", votes: 7 }]), undefined, now).added, null);
  assert.equal(decideWinner({}, "2026-11", ans(9, [{ game: "github:x/y", votes: 9 }]), undefined, now).added, null);
  assert.equal(decideWinner({}, "2026-11", ans(10, [{ game: "a:b/c", votes: 5 }, { game: "a:d/e", votes: 5 }]), undefined, now).added, null);
  assert.equal(decideWinner({}, "2026-12", ans(50, [{ game: "a:b/c", votes: 50 }], "2026-12"), undefined, now).added, null);
  assert.equal(decideWinner({}, "2026-11", { ok: false }, undefined, now).added, null);
});
