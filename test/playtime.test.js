import { test } from "node:test";
import assert from "node:assert/strict";
import { addPlay, playTotals, dayKey, KEEP_DAYS } from "../src/playtime.js";

const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi);

test("a session lands on the local day it was played", () => {
  assert.deepEqual(addPlay({}, at(2026, 11, 3, 20), at(2026, 11, 3, 21, 30)), { "2026-11-03": 90 });
  // added to what the day already had
  assert.deepEqual(addPlay({ "2026-11-03": 10 }, at(2026, 11, 3, 20), at(2026, 11, 3, 20, 5)), { "2026-11-03": 15 });
});

test("a session past midnight is split between the two days", () => {
  assert.deepEqual(addPlay({}, at(2026, 12, 31, 23, 30), at(2027, 1, 1, 0, 45)), { "2026-12-31": 30, "2027-01-01": 45 });
});

test("under half a minute counts nothing, and the input isn't changed", () => {
  const before = { "2026-01-01": 5 };
  assert.deepEqual(addPlay(before, at(2026, 1, 2, 10), at(2026, 1, 2, 10, 0.4)), before);
  assert.deepEqual(before, { "2026-01-01": 5 });
});

test("bounded: only the newest KEEP_DAYS days are kept", () => {
  const many = {}; for (let i = 0; i < KEEP_DAYS + 5; i++) many[dayKey(new Date(2020, 0, 1 + i))] = 1;
  const out = addPlay(many, at(2030, 1, 1, 9), at(2030, 1, 1, 10));
  assert.equal(Object.keys(out).length, KEEP_DAYS);
  assert.equal(out["2030-01-01"], 60);
  assert.equal(out["2020-01-01"], undefined);
});

test("totals by year and month, across games, ignoring junk", () => {
  const a = { "2025-12-30": 60, "2026-01-02": 30 }, b = { "2026-01-02": 15, "2026-02-10": 5, nonsense: 99, "2026-03-01": -4 };
  const t = playTotals(a, b);
  assert.equal(t.minutes, 110);
  assert.equal(t.days, 3);
  assert.deepEqual(t.byYear, { 2025: 60, 2026: 50 });
  assert.deepEqual(t.byMonth, { "2025-12": 60, "2026-01": 45, "2026-02": 5 });
  assert.deepEqual(playTotals(), { minutes: 0, days: 0, byYear: {}, byMonth: {}, byDay: {} });
});
