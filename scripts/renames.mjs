#!/usr/bin/env node
// renamed.json: the current name of every listed GitHub project that has been renamed or moved to another account
// (GitHub still answers to the old name, so nothing else notices). The catalog build folds a project listed under
// both names into one card (src/renamedupes.js). Once a day from scripts/daily.sh publish; ~65 GraphQL calls.
//   node scripts/renames.mjs --site ~/Documents/GitHub/TanookiStudios-Site
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.join(arg("--site", path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site")), "public", "decomp-buddy");
const token = process.env.GITHUB_TOKEN; if (!token) { console.log("renames: skipped (no GITHUB_TOKEN)"); process.exit(0); }
const H = { Authorization: `Bearer ${token}`, "User-Agent": "decomp-buddy" };
const file = path.join(dir, "renamed.json");
const prev = (() => { try { return JSON.parse(fs.readFileSync(file, "utf8")).renamed || {}; } catch { return {}; } })();
// Every GitHub project any list knows: the published catalog, plus Coming Soon and the finds (a new name often arrives there first).
const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; } };
const repos = new Set();
for (const g of read("catalog.json")?.games || []) if (g.host === "github" && g.repo) repos.add(g.repo);
for (const g of read("waiting.json")?.games || []) if ((!g.host || g.host === "github") && /^[\w.-]+\/[\w.-]+$/.test(g.repo || "")) repos.add(g.repo);
const list = [...repos];
const current = new Map(); let failed = 0;
for (let i = 0; i < list.length; i += 80) {
  const b = list.slice(i, i + 80);
  const query = `{${b.map((f, j) => { const [o, r] = f.split("/"); return `r${j}:repository(owner:${JSON.stringify(o)},name:${JSON.stringify(r)}){nameWithOwner}`; }).join(" ")}}`;
  const res = await fetch("https://api.github.com/graphql", { method: "POST", headers: H, body: JSON.stringify({ query }) }).catch(() => null);
  const data = res?.ok ? (await res.json().catch(() => ({}))).data : null;
  if (!data) { failed += b.length; continue; } // GitHub didn't answer: what we knew stays, tomorrow looks again
  for (const [j, f] of b.entries()) {
    if (data[`r${j}`]) { current.set(f, data[`r${j}`].nameWithOwner); continue; }
    // GraphQL doesn't follow a rename; the REST API does (and says the new name).
    const r = await fetch(`https://api.github.com/repos/${f}`, { headers: H }).catch(() => null);
    if (r?.ok) current.set(f, (await r.json()).full_name); else if (!r || r.status >= 500 || r.status === 403) failed++;
  }
}
const renamed = { ...prev };
for (const [f, now] of current) if (f.toLowerCase() !== now.toLowerCase()) renamed[f.toLowerCase()] = now;
// A name that answers as itself again (renamed back) is no longer a rename.
for (const [f, now] of current) if (f.toLowerCase() === now.toLowerCase()) delete renamed[f.toLowerCase()];
const doc = { generatedAt: new Date().toISOString(), note: "Listed GitHub projects that now answer under another name (old, lowercase -> current). scripts/renames.mjs", renamed: Object.fromEntries(Object.entries(renamed).sort()) };
fs.writeFileSync(`${file}.tmp`, JSON.stringify(doc, null, 2) + "\n"); fs.renameSync(`${file}.tmp`, file);
const now = new Map([...current.values()].map((n) => [n.toLowerCase(), 0]));
for (const [f] of current) { const n = (renamed[f.toLowerCase()] || f).toLowerCase(); now.set(n, (now.get(n) || 0) + 1); }
console.log(`renames: ${list.length} projects checked, ${Object.keys(renamed).length} renamed, ${[...now.values()].filter((n) => n > 1).length} listed under more than one name${failed ? `, ${failed} not answered (kept from before)` : ""}`);
