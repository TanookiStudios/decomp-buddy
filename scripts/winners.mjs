#!/usr/bin/env node
// Decomp Of The Month: on or after the 1st, asks the site for last month's standings and writes the winner into
// public/decomp-buddy/winners.json (needs 10+ votes and a clear leader; written once). The catalog build then puts the
// winner chip on that game (src/claims.js applyWinners). Safe to run every day: it does nothing until there's a winner.
//   node scripts/winners.mjs [--site <TanookiStudios-Site>] [--month YYYY-MM] [--dry-run] [--from <answer.json>]
// --from: no fetching; the file is the site's answer for that month, exactly as GET /api/decomp-month?month= gives it:
//   { "ok": true, "month": "2026-11", "total": 14, "standings": [{ "game": "github:owner/repo", "votes": 7 }, ...] }
// It goes through the same rules (month over, 10+ votes, clear leader, written once).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decideWinner, previousMonth } from "../src/monthvote.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const DIR = path.join(site, "public", "decomp-buddy"), OUT = path.join(DIR, "winners.json"), dry = process.argv.includes("--dry-run");
const BASE = (process.env.DECOMP_SUGGEST_BASE || "https://tanookistudios.com").replace(/\/$/, "");
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const month = arg("--month") || previousMonth();
if (!/^\d{4}-\d{2}$/.test(month)) { console.log("winners: --month must look like 2026-11"); process.exit(2); }

const answer = arg("--from") ? JSON.parse(fs.readFileSync(arg("--from"), "utf8")) : await fetch(`${BASE}/api/decomp-month?month=${month}`, { headers: { "User-Agent": "decomp-buddy" }, signal: AbortSignal.timeout(20_000) })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);
const titles = new Map(readJSON(path.join(DIR, "catalog.json"), { games: [] }).games.map((g) => [String(g.id).toLowerCase(), g.title]));
const { doc, added, why } = decideWinner(readJSON(OUT, { months: [] }), month, answer, (id) => titles.get(String(id).toLowerCase()));
console.log(added ? `winners: ${month} goes to ${added.title || added.game} with ${added.votes} of ${added.total} votes` : `winners: nothing to write (${why})`);
if (answer?.standings) for (const s of answer.standings.slice(0, 20)) console.log(`  ${s.votes}  ${titles.get(String(s.game).toLowerCase()) || s.game}`);
if (!added) process.exit(0);
if (dry) console.log("dry run: winners.json not written");
else { const t = `${OUT}.tmp`; fs.writeFileSync(t, JSON.stringify(doc)); fs.renameSync(t, OUT); console.log(`wrote ${OUT}`); }
