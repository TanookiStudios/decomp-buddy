#!/usr/bin/env node
// Instant Listing, the Mac side (see src/pings.js and `scripts/daily.sh ping`). Reads D1 with the deploy login, as
// scripts/triage.mjs does.
//   node scripts/pings.mjs pick [--site DIR] [--max N] [--dry-run]   prints the repos to run now, one per line;
//                                                                      unknown or day-old pings are marked done
//   node scripts/pings.mjs done --since <ms> owner/repo ...           marks those pings done - only ones that came in
//                                                                      before the run started (a newer ping runs next time)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pickPings } from "../src/pings.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const dry = process.argv.includes("--dry-run");
const d1 = (sql) => JSON.parse(execFileSync("npx", ["--yes", "wrangler", "d1", "execute", "tanooki-site", "--remote", "--json", "--command", sql],
  { cwd: site, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }))[0].results;
const sq = (v) => `'${String(v).replace(/'/g, "''")}'`;
const markDone = (repos, since) => { if (repos.length && !dry) d1(`UPDATE decomp_pings SET done_at = ${Date.now()} WHERE done_at IS NULL AND pinged_at <= ${Number(since)} AND repo IN (${repos.map(sq).join(",")})`); };

if (process.argv[2] === "pick") {
  const rows = d1("SELECT repo, host, pinged_at FROM decomp_pings WHERE done_at IS NULL");
  const keys = Object.keys(JSON.parse(fs.readFileSync(path.join(site, "public", "decomp-buddy", "plans.json"), "utf8")).plans);
  const { run, drop } = pickPings(rows, keys, { max: Number(arg("--max")) || 5 });
  markDone(drop, Date.now());
  console.error(`pings: ${rows.length} waiting, ${run.length} to run now, ${drop.length} dropped (not in the catalog or over a day old)${dry ? " - dry run, nothing marked" : ""}`);
  if (run.length) console.log(run.join("\n"));
} else if (process.argv[2] === "done") {
  const since = Number(arg("--since")), repos = process.argv.slice(3).filter((a, i, all) => a !== "--since" && all[i - 1] !== "--since" && /^[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(a)).map((r) => r.toLowerCase());
  if (!since) { console.error("pings done: --since <ms> is required"); process.exit(2); }
  markDone(repos, since);
  console.error(`pings: ${repos.length} marked done`);
} else { console.error("usage: node scripts/pings.mjs pick|done"); process.exit(2); }
