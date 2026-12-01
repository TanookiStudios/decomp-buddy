#!/usr/bin/env node
// Port progress bars for Coming Soon (decompbuddy.com/waiting and the app's Waiting tab): writes
// progress { percent, source } onto each waiting.json entry from the project's own numbers (src/progress.js):
// decomp.dev's public report (the README's decomp.dev badge, else decomp.dev/<owner>/<repo>.json), else a
// progress badge in the README. Every other field (box art, archive, notes) is kept as it is.
//   node scripts/progress.mjs [--site <TanookiStudios-Site>] [--dry-run] [--from <answers.json>]
// Run it under the pipeline lock; --dry-run prints counts and 20 samples and writes nothing.
// --from: no fetching; the numbers come from a file made elsewhere (helper agents):
//   { "owner/repo": { "percent": 62.5, "source": "https://decomp.dev/owner/repo" }, ... }
// percent 0-100, source an https link; a bad entry is reported and skipped. Repos in the file without an entry
// keep their bar; a repo mapped to null loses it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decompDevProject, decompDevPercent, badgePercent, applyProgress } from "../src/progress.js";
import { hostOf } from "../src/hosts.js";

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || process.env.DB_SITE || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const FILE = path.join(site, "public", "decomp-buddy", "waiting.json"), dry = process.argv.includes("--dry-run");
const get = async (url, json) => { try { const r = await fetch(url, { headers: { "User-Agent": "decomp-buddy" }, signal: AbortSignal.timeout(20_000) }); return r.ok ? (json ? r.json() : r.text()) : null; } catch { return undefined; } };
async function readme(host, owner, repo) {
  for (const name of ["README.md", "readme.md", "README"]) { const t = await get(hostOf(host).raw(owner, repo, name)); if (t === undefined) return undefined; if (t !== null) return t; }
  return null;
}

const doc = JSON.parse(fs.readFileSync(FILE, "utf8"));
const games = doc.games.filter((g) => g.repo && !g.gone), found = {}, checked = new Set();
let i = 0, fromDD = 0, fromBadge = 0, unreadable = 0;
const from = arg("--from");
if (from) {
  const answers = JSON.parse(fs.readFileSync(from, "utf8")), known = new Set(games.map((g) => g.repo.toLowerCase())), bad = [];
  for (const [repo, a] of Object.entries(answers)) {
    const k = repo.toLowerCase(); if (!known.has(k)) { bad.push(`${repo}: not on Coming Soon`); continue; }
    if (a === null) { checked.add(k); continue; }
    const p = Number(a?.percent);
    if (!Number.isFinite(p) || p < 0 || p > 100 || !/^https:\/\/\S+$/.test(a?.source || "")) { bad.push(`${repo}: needs percent 0-100 and an https source`); continue; }
    checked.add(k); found[k] = { percent: Math.round(p * 10) / 10, source: a.source }; /^https:\/\/decomp\.dev\//.test(a.source) ? fromDD++ : fromBadge++;
  }
  if (bad.length) console.log(`progress --from: ${bad.length} entr${bad.length === 1 ? "y" : "ies"} skipped:\n  ${bad.slice(0, 20).join("\n  ")}`);
} else await Promise.all(Array.from({ length: 8 }, async () => {
  while (i < games.length) {
    const g = games[i++], key = g.repo.toLowerCase(), [owner, repo] = g.repo.split("/");
    const text = await readme(g.host || "github", owner, repo);
    if (text === undefined) { unreadable++; continue; } // network trouble: keep whatever bar it had
    const project = decompDevProject(text) || ((g.host || "github") === "github" ? g.repo : null);
    const report = project ? await get(`https://decomp.dev/${project}.json`, true) : null;
    if (report === undefined) { unreadable++; continue; }
    checked.add(key);
    const dd = decompDevPercent(report);
    if (dd !== null) { found[key] = { percent: dd, source: `https://decomp.dev/${project}` }; fromDD++; continue; }
    const b = badgePercent(text);
    if (b !== null) { found[key] = { percent: b, source: `${repoBase(g)}#readme` }; fromBadge++; }
  }
}));
function repoBase(g) { const [owner, repo] = g.repo.split("/"); return `https://${hostOf(g.host || "github").domain}/${owner}/${repo}`; }

// Re-read just before writing, so a catalog build that touched waiting.json meanwhile isn't undone.
const fresh = dry ? doc : JSON.parse(fs.readFileSync(FILE, "utf8"));
const { doc: out, set, cleared } = applyProgress(fresh, found, checked);
console.log(`progress: ${set} of ${games.length} Coming Soon games have a progress number (${fromDD} from decomp.dev, ${fromBadge} from a README badge); ${cleared} lost theirs; ${unreadable} couldn't be read`);
for (const [k, p] of Object.entries(found).sort(() => Math.random() - 0.5).slice(0, 20)) console.log(`  ${k}  ${p.percent}%  ${p.source}`);
if (dry) console.log("dry run: waiting.json not written");
else { const t = `${FILE}.tmp`; fs.writeFileSync(t, JSON.stringify(out, null, 2) + "\n"); fs.renameSync(t, FILE); console.log(`wrote ${FILE}`); }
