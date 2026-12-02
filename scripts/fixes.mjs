// Fix My Listing, the publish-run half (2 Dec 2026): applies the fixes Maddie approved on the Developer Desk
// (D1 decomp_fixes, status 'approved', not done yet). Each is checked against the project's README as it is now
// (src/fixes.js) and written into <site>/public/decomp-buddy/plans.json (and this repo's plans.json); the row gets
// done_at and what happened. Run under the pipeline lock (daily.sh publish), before the catalog is built.
//   node scripts/fixes.mjs --site ~/Documents/GitHub/TanookiStudios-Site [--dry]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { applyFix } from "../src/fixes.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site"), dry = process.argv.includes("--dry");
const d1 = (sql) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "tanooki-site", "--remote", "--json", "--command", sql], { cwd: site, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0]?.results || [];
const sqlText = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function readmeOf(key) {
  const [host, full] = key.split(":"), names = ["README.md", "readme.md", "Readme.md", "README.markdown", "README"];
  for (const n of names) {
    const url = host === "gitlab" ? `https://gitlab.com/${full}/-/raw/HEAD/${n}` : `https://raw.githubusercontent.com/${full}/HEAD/${n}`;
    const r = await fetch(url, { headers: { "User-Agent": "decomp-buddy" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (r?.ok) return r.text();
  }
  return null;
}

const rows = d1("SELECT id, repo_key, field, value, quote FROM decomp_fixes WHERE status = 'approved' AND done_at IS NULL ORDER BY id");
if (!rows.length) { console.log("fixes: nothing approved and waiting"); process.exit(0); }
const files = [path.join(site, "public", "decomp-buddy", "plans.json"), path.join(path.dirname(new URL(import.meta.url).pathname), "..", "plans.json")].filter((f) => fs.existsSync(f));
const docs = files.map((f) => { const raw = fs.readFileSync(f, "utf8"); return { f, raw, j: JSON.parse(raw) }; });
const done = [];
for (const fix of rows) {
  const entry = docs[0].j.plans[fix.repo_key];
  let result;
  if (!entry) result = "not applied: that project isn't in the catalog";
  else {
    const readme = await readmeOf(fix.repo_key);
    if (!readme) result = "not applied: couldn't read the project's README (tried again next run)";
    else { const r = applyFix(entry.facts, fix, readme); result = r.result; if (r.result.startsWith("applied")) for (const d of docs) if (d.j.plans[fix.repo_key]) d.j.plans[fix.repo_key].facts = r.facts; }
  }
  console.log(`  ${fix.repo_key} ${fix.field} -> ${fix.value}: ${result}`);
  if (!/tried again next run/.test(result)) done.push([fix.id, result]);
}
if (!dry) {
  for (const d of docs) fs.writeFileSync(d.f, d.raw.endsWith("\n") ? JSON.stringify(d.j) + "\n" : JSON.stringify(d.j));
  for (const [id, result] of done) d1(`UPDATE decomp_fixes SET done_at = ${Date.now()}, result = ${sqlText(result)} WHERE id = ${Number(id)}`);
}
console.log(`fixes: ${done.filter(([, r]) => r.startsWith("applied")).length} applied, ${done.filter(([, r]) => !r.startsWith("applied")).length} not applied${dry ? " (dry run: nothing written)" : ""}`);
