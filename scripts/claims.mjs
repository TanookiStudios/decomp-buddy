#!/usr/bin/env node
// Claim Your Listing: reads `.decompbuddy.json` from every GitHub repo in the catalog (one GraphQL call per 40 repos),
// validates each one hard (src/claims.js) and writes public/decomp-buddy/claims.json, which the catalog build applies
// (Verified Developer). Files that fail validation are listed with the reason and left out.
//   node scripts/claims.mjs [--site <TanookiStudios-Site>] [--reverts <file.json>] [--dry-run]
// --reverts: rows from D1 decomp_claim_reverts ([{repo, sha}], or wrangler's --json output as it comes).
// --dry-run: counts and up to 20 samples, nothing written. Needs GITHUB_TOKEN (or a signed-in gh), except with --from.
// --from <file.json>: no GitHub calls; the files come from elsewhere (helper agents), still validated the same way:
//   { "owner/repo": { "text": "<the raw .decompbuddy.json text>", "sha": "<its git blob sha>" }, ... }
// Repos not in the catalog are ignored. A from-file run replaces claims.json, so it must list every claim.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { validateClaim, buildClaims } from "../src/claims.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const DIR = path.join(site, "public", "decomp-buddy"), OUT = path.join(DIR, "claims.json"), dry = process.argv.includes("--dry-run");
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const from = arg("--from");
const token = from ? "" : process.env.GITHUB_TOKEN || (() => { try { return execFileSync("gh", ["auth", "token"]).toString().trim(); } catch { return ""; } })();
if (!token && !from) { console.log("claims: no GITHUB_TOKEN - skipped"); process.exit(0); }

const reverts = (() => { const r = arg("--reverts") ? readJSON(arg("--reverts"), null) : []; if (r === null) { console.log("claims: --reverts file unreadable - stopping so a reverted claim can't come back"); process.exit(1); }
  return Array.isArray(r) && r[0]?.results ? r.flatMap((x) => x.results) : r; })();
const repos = [...new Set(readJSON(path.join(DIR, "catalog.json"), { games: [] }).games.filter((g) => (g.host || "github") === "github" && g.repo).map((g) => g.repo))];
const q = (batch) => `query { ${batch.map((r, i) => { const [owner, name] = r.split("/"); return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { object(expression: "HEAD:.decompbuddy.json") { ... on Blob { oid byteSize text } } }`; }).join(" ")} }`;

const found = {}, rejected = [];
let failed = 0;
if (from) {
  const byLower = new Map(repos.map((r) => [r.toLowerCase(), r]));
  for (const [key, a] of Object.entries(JSON.parse(fs.readFileSync(from, "utf8")))) {
    const repo = byLower.get(key.toLowerCase()); if (!repo) { rejected.push([key, ["not a GitHub repo in the catalog"]]); continue; }
    if (typeof a?.text !== "string" || !/^[0-9a-f]{40}$/i.test(a?.sha || "")) { rejected.push([repo, ["needs text and a 40-character sha"]]); continue; }
    const v = validateClaim(a.text, repo);
    if (v.ok) found[repo] = { claim: v.claim, sha: a.sha.toLowerCase() }; else rejected.push([repo, v.errors]);
  }
} else for (let i = 0; i < repos.length; i += 40) {
  const batch = repos.slice(i, i + 40);
  const res = await fetch("https://api.github.com/graphql", { method: "POST", headers: { Authorization: `Bearer ${token}`, "User-Agent": "decomp-buddy", "Content-Type": "application/json" }, body: JSON.stringify({ query: q(batch) }) }).catch(() => null);
  const body = res?.ok ? await res.json().catch(() => null) : null;
  if (!body?.data) { failed += batch.length; continue; } // a deleted repo is a null entry, not a failed batch
  batch.forEach((repo, j) => {
    const blob = body.data[`r${j}`]?.object; if (!blob) return;
    if (blob.text == null || blob.byteSize > 10_000) { rejected.push([repo, ["file is over 10,000 characters"]]); return; }
    const v = validateClaim(blob.text, repo);
    if (v.ok) found[repo] = { claim: v.claim, sha: blob.oid }; else rejected.push([repo, v.errors]);
  });
}
// A run that couldn't ask GitHub about most repos would drop real claims: keep the last file instead.
if (failed > repos.length / 2) { console.log(`claims: GitHub didn't answer for ${failed} of ${repos.length} repos - claims.json left as it was`); process.exit(1); }

const previous = readJSON(OUT, { claims: {} }).claims || {};
const claims = buildClaims(found, previous, reverts);
const added = Object.keys(claims).filter((k) => !previous[k]), gone = Object.keys(previous).filter((k) => !claims[k]);
console.log(`claims: ${Object.keys(claims).length} verified listing(s) from ${repos.length} repos (${added.length} new, ${gone.length} gone, ${rejected.length} file(s) rejected, ${Object.keys(found).length - Object.keys(claims).length} reverted${failed ? `, ${failed} not answered` : ""})`);
for (const [k, c] of Object.entries(claims).slice(0, 20)) console.log(`  ${k}: ${Object.keys(c).filter((f) => !["sha", "at"].includes(f)).join(", ")}`);
for (const [repo, errs] of rejected.slice(0, 20)) console.log(`  rejected ${repo}: ${errs.join("; ")}`);
if (dry) console.log("dry run: claims.json not written");
else { const t = `${OUT}.tmp`; fs.writeFileSync(t, JSON.stringify({ generatedAt: new Date().toISOString(), claims })); fs.renameSync(t, OUT); console.log(`wrote ${OUT}`); }
