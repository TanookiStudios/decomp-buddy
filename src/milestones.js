// Milestones: Console Collection Stamps, monthly Challenge Cards and Your Year In Decomps, all from the play time each
// game keeps (playByDay, src/playtime.js) and what the catalog says about it (genres, features). Nothing leaves the
// computer. games: [{ title, console, playByDay, genres?, features? }] - the installed ones.
import { playTotals, dayKey } from "./playtime.js";

export const STAMP_MINUTES = 10;
export const monthKey = (d) => dayKey(d).slice(0, 7);
const known = (c) => c && !/^unknown$/i.test(c);

// A stamp per console with 10+ minutes played, dated the day it got there. Stamps already earned are kept as they
// are (from the stamps setting), so uninstalling a game never takes one away. Returns { stamps, fresh }.
export function earnStamps(games, prev = {}) {
  const stamps = { ...(prev || {}) }, fresh = [];
  const byConsole = new Map();
  for (const g of games) if (known(g.console)) byConsole.set(g.console, [...(byConsole.get(g.console) || []), g.playByDay]);
  for (const [c, days] of byConsole) {
    if (stamps[c]) continue;
    let sum = 0;
    for (const [day, m] of Object.entries(playTotals(...days).byDay).sort()) if ((sum += m) >= STAMP_MINUTES) { stamps[c] = day; fresh.push(c); break; }
  }
  return { stamps, fresh };
}

// A small seeded random: the same month always deals the same three challenges.
function seeded(text) {
  let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const uniq = (xs) => [...new Set(xs)].sort();

// Challenge templates. Each uses only data we have, and is dealt only when there's data for it (a genre challenge
// needs games with genres). have/need are counted from this month's play.
const TEMPLATES = [
  { id: "console", ok: (x) => x.consoles.length > 0, make: (rnd, x) => { const c = pick(rnd, x.consoles); return { console: c, need: 60, unit: "minutes", have: x.minutes((g) => g.console === c) }; } },
  { id: "days", ok: (x) => x.games.length > 0, make: (_r, x) => ({ need: 8, unit: "days", have: x.daysPlayed }) },
  { id: "hours", ok: (x) => x.games.length > 0, make: (_r, x) => ({ need: 5, unit: "hours", have: Math.floor(x.minutes(() => true) / 60) }) },
  { id: "new", ok: (x) => x.games.length > 1, make: (_r, x) => ({ need: 1, unit: "games", have: x.games.filter((g) => g.first?.startsWith(x.month)).length }) },
  { id: "consoles", ok: (x) => x.consoles.length > 1, make: (_r, x) => ({ need: Math.min(3, x.consoles.length), unit: "consoles", have: uniq(x.games.filter((g) => g.month > 0).map((g) => g.console).filter(known)).length }) },
  { id: "genre", ok: (x) => x.genres.length > 0, make: (rnd, x) => { const genre = pick(rnd, x.genres); return { genre, need: 60, unit: "minutes", have: x.minutes((g) => g.genres.includes(genre)) }; } },
  { id: "feature", ok: (x) => x.features.length > 0, make: (rnd, x) => { const feature = pick(rnd, x.features); return { feature, need: 30, unit: "minutes", have: x.minutes((g) => g.features.includes(feature)) }; } },
];

// Three challenges for a month ("2026-11"), seeded by the month.
export function monthChallenges(games, month) {
  const rows = games.map((g) => { const t = playTotals(g.playByDay); return { ...g, genres: g.genres || [], features: g.features || [], month: t.byMonth[month] || 0, first: Object.keys(t.byDay).sort()[0] || null }; });
  const all = playTotals(...games.map((g) => g.playByDay));
  const x = {
    month, games: rows, consoles: uniq(rows.map((g) => g.console).filter(known)), genres: uniq(rows.flatMap((g) => g.genres)), features: uniq(rows.flatMap((g) => g.features)),
    daysPlayed: Object.keys(all.byDay).filter((d) => d.startsWith(month)).length,
    minutes: (keep) => rows.filter(keep).reduce((a, g) => a + g.month, 0),
  };
  const rnd = seeded(`decomp-buddy-${month}`), deck = TEMPLATES.filter((t) => t.ok(x));
  const out = [];
  while (out.length < 3 && deck.length) { const t = deck.splice(Math.floor(rnd() * deck.length), 1)[0]; const c = t.make(rnd, x); out.push({ id: t.id, ...c, have: Math.min(c.have, c.need), done: c.have >= c.need }); }
  return out;
}

// Your Year In Decomps: hours, days played, top five games, consoles, stamps - for the year `today` is in, so far.
// since: the first day of play history while there's less than a full year of it (then the card says "Since ...").
export function yearRecap(games, { today = new Date(), stamps = {} } = {}) {
  const year = String(today.getFullYear()), inYear = (t) => t.byYear[year] || 0;
  const rows = games.map((g) => ({ title: g.title, console: g.console, t: playTotals(g.playByDay) }));
  const all = playTotals(...games.map((g) => g.playByDay));
  const first = Object.keys(all.byDay).sort()[0] || null;
  const yearAgo = dayKey(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate()));
  const consoles = new Map(); for (const r of rows) if (known(r.console) && inYear(r.t)) consoles.set(r.console, (consoles.get(r.console) || 0) + inYear(r.t));
  return {
    year, minutes: all.byYear[year] || 0, days: Object.keys(all.byDay).filter((d) => d.startsWith(year)).length,
    top: rows.filter((r) => inYear(r.t) > 0).sort((a, b) => inYear(b.t) - inYear(a.t) || a.title.localeCompare(b.title)).slice(0, 5).map((r) => ({ title: r.title, console: r.console, minutes: inYear(r.t) })),
    consoles: [...consoles].sort((a, b) => b[1] - a[1]).map(([console, minutes]) => ({ console, minutes })),
    stamps: Object.entries(stamps).filter(([, d]) => String(d).startsWith(year)).map(([c]) => c).sort(),
    since: first && first > yearAgo ? first : null,
  };
}
