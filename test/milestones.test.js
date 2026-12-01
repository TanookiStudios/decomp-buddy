import { test } from "node:test";
import assert from "node:assert/strict";
import { earnStamps, monthChallenges, yearRecap, monthKey } from "../src/milestones.js";

// Fabricated play history: three consoles, genres and features on two games, one game played only last year.
const games = [
  { title: "Ship Of Harkinian", console: "Nintendo 64", playByDay: { "2026-11-02": 50, "2026-11-03": 20, "2026-10-10": 5, "2026-10-11": 6 }, genres: ["Adventure"], features: ["widescreen", "fps60"] },
  { title: "Perfect Dark", console: "Nintendo 64", playByDay: { "2026-11-05": 8 }, genres: ["Shooter"], features: ["fps60"] },
  { title: "SM64 PC Port", console: "Nintendo 64", playByDay: {} },
  { title: "Sonic Mania Plus", console: "Sega Genesis", playByDay: { "2026-03-01": 9, "2026-03-02": 4 } },
  { title: "Old Favorite", console: "PlayStation", playByDay: { "2025-12-31": 120 } },
  { title: "Mystery", console: "Unknown", playByDay: { "2026-11-01": 500 } },
];

test("a stamp per console at 10 minutes, dated the day it got there; kept stamps are never lost", () => {
  const { stamps, fresh } = earnStamps(games);
  assert.deepEqual(stamps, { "Nintendo 64": "2026-10-11", "Sega Genesis": "2026-03-02", PlayStation: "2025-12-31" }); // 5+6 on Oct 11; never "Unknown"
  assert.deepEqual(fresh.sort(), ["Nintendo 64", "PlayStation", "Sega Genesis"]);
  // Sega game uninstalled, a stamp from a console we no longer have: both stay, nothing new.
  const again = earnStamps(games.filter((g) => g.console !== "Sega Genesis"), { ...stamps, Dreamcast: "2025-01-01" });
  assert.deepEqual(again.fresh, []);
  assert.equal(again.stamps["Sega Genesis"], "2026-03-02"); assert.equal(again.stamps.Dreamcast, "2025-01-01");
  assert.deepEqual(earnStamps([{ console: "Nintendo 64", playByDay: { "2026-11-01": 9 } }]).fresh, []); // 9 minutes isn't 10
});

test("three challenges a month, the same for the same month, from data we have", () => {
  const nov = monthChallenges(games, "2026-11");
  assert.equal(nov.length, 3);
  assert.deepEqual(monthChallenges(games, "2026-11"), nov); // seeded by the month
  assert.equal(new Set(nov.map((c) => c.id)).size, 3);
  // Over twelve months every template turns up, and progress is real.
  const seen = new Map();
  for (let m = 1; m <= 12; m++) for (const c of monthChallenges(games, `2026-${String(m).padStart(2, "0")}`)) seen.set(c.id, c);
  assert.deepEqual([...seen.keys()].sort(), ["console", "consoles", "days", "feature", "genre", "hours", "new"]);
  // Progress, worked out a second way for every challenge dealt in November 2026 and the eleven months before.
  const mins = (g, m) => Object.entries(g.playByDay).filter(([d]) => d.startsWith(m)).reduce((a, [, v]) => a + v, 0);
  const oracle = (c, m) => {
    const sum = (keep) => games.filter(keep).reduce((a, g) => a + mins(g, m), 0);
    return { console: () => sum((g) => g.console === c.console), genre: () => sum((g) => (g.genres || []).includes(c.genre)), feature: () => sum((g) => (g.features || []).includes(c.feature)),
      hours: () => Math.floor(sum(() => true) / 60), days: () => new Set(games.flatMap((g) => Object.keys(g.playByDay).filter((d) => d.startsWith(m) && g.playByDay[d] > 0))).size,
      new: () => games.filter((g) => Object.keys(g.playByDay).sort()[0]?.startsWith(m)).length,
      consoles: () => new Set(games.filter((g) => mins(g, m) > 0 && g.console !== "Unknown").map((g) => g.console)).size }[c.id]();
  };
  let checked = 0;
  for (let k = 0; k < 12; k++) { const m = monthKey(new Date(2026, 10 - k, 1)); for (const c of monthChallenges(games, m)) { assert.equal(c.have, Math.min(oracle(c, m), c.need), `${m} ${c.id}`); assert.equal(c.done, oracle(c, m) >= c.need); checked++; } }
  assert.equal(checked, 36);
  const days = nov.find((c) => c.id === "days"); if (days) assert.deepEqual([days.have, days.need], [4, 8]); // Nov 1, 2, 3, 5
});

test("a library with no genres or features never gets those challenges; an empty one gets none", () => {
  const plain = games.map(({ genres, features, ...g }) => g);
  for (let m = 1; m <= 12; m++) for (const c of monthChallenges(plain, `2026-${String(m).padStart(2, "0")}`)) assert.ok(!["genre", "feature"].includes(c.id));
  assert.deepEqual(monthChallenges([], "2026-11"), []);
});

test("the year card: hours, days, top five, consoles and stamps for this year, and Since until a year of history", () => {
  const today = new Date(2026, 10, 30), { stamps } = earnStamps(games);
  const r = yearRecap(games, { today, stamps });
  assert.equal(r.year, "2026");
  assert.equal(r.minutes, 50 + 20 + 5 + 6 + 8 + 9 + 4 + 500);
  assert.equal(r.days, 8);
  assert.deepEqual(r.top.map((g) => g.title), ["Mystery", "Ship Of Harkinian", "Sonic Mania Plus", "Perfect Dark"]);
  assert.deepEqual(r.consoles, [{ console: "Nintendo 64", minutes: 89 }, { console: "Sega Genesis", minutes: 13 }]);
  assert.deepEqual(r.stamps, ["Nintendo 64", "Sega Genesis"]); // PlayStation's was earned in 2025
  assert.equal(r.since, "2025-12-31"); // history starts less than a year ago
  assert.equal(yearRecap(games, { today: new Date(2027, 0, 1) }).since, null); // a full year of it now
  assert.deepEqual(yearRecap([], { today }), { year: "2026", minutes: 0, days: 0, top: [], consoles: [], stamps: [], since: null });
  assert.equal(monthKey(today), "2026-11");
});
