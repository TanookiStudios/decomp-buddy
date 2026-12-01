import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

// Delete on the admin page's Rejected list writes a "dismiss" action. The hourly run must mark it done with a plain
// sentence, not "isn't something this script knows". Runs the real adminActions against a stand-in npx (first on
// PATH, inside a throwaway HOME) that answers the D1 query and keeps the UPDATE file, so the real database is never
// reached.
test("adminActions: a dismiss is marked done as taken off the Rejected list, and nothing else changes", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "triage-dismiss-")), bin = path.join(home, "bin");
  const site = path.join(home, "Documents/GitHub/TanookiStudios-Site");
  for (const d of [bin, path.join(site, "public/decomp-buddy"), path.join(home, ".decomp-buddy-triage/done")]) fs.mkdirSync(d, { recursive: true });
  const waiting = JSON.stringify({ games: [], hidden: [{ repo: "a/zelda", title: "Zelda", reason: "A copy" }] });
  fs.writeFileSync(path.join(site, "public/decomp-buddy/waiting.json"), waiting);
  fs.writeFileSync(path.join(home, "rows.json"), JSON.stringify([{ id: 7, action: "dismiss", repo_key: "github:a/zelda", title: "Zelda", reason: null, notify: null }]));
  fs.writeFileSync(path.join(bin, "npx"), `#!/usr/bin/env node
const fs = require("fs"), a = process.argv.slice(2), home = ${JSON.stringify(home)};
if (a.includes("--command")) process.stdout.write(JSON.stringify([{ results: JSON.parse(fs.readFileSync(home + "/rows.json", "utf8")) }]));
else fs.copyFileSync(a[a.indexOf("--file") + 1], home + "/applied.sql");
`, { mode: 0o755 });
  try {
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(new URL("../scripts/triage.mjs", import.meta.url).href)}); await m.adminActions();`],
      { env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });
    assert.match(out, /admin actions: dismiss Zelda/);
    const sql = fs.readFileSync(path.join(home, "applied.sql"), "utf8");
    assert.match(sql, /SET done_at = datetime\('now'\), result = 'Taken off the Rejected list\.' WHERE id = 7;/);
    assert.equal(fs.readFileSync(path.join(site, "public/decomp-buddy/waiting.json"), "utf8"), waiting, "waiting.json is untouched");
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// 30 Nov 2026: 917 approvals were queued while GitHub's hourly allowance was used up. An approval whose project GitHub
// won't describe (rate limit, outage - a bad token stands in here) must wait for the next run, not be marked done as
// "deleted or private".
test("adminActions: an approval GitHub doesn't answer for stays waiting", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "triage-retry-")), bin = path.join(home, "bin");
  const site = path.join(home, "Documents/GitHub/TanookiStudios-Site");
  for (const d of [bin, path.join(site, "public/decomp-buddy"), path.join(home, ".decomp-buddy-triage/done"), path.join(home, ".decomp-buddy-triage/ctx")]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(site, "public/decomp-buddy/waiting.json"), JSON.stringify({ games: [], hidden: [] }));
  fs.writeFileSync(path.join(home, "rows.json"), JSON.stringify([{ id: 9, action: "approve", repo_key: "github:revivedx/savagewindrecomp", title: "Savage Wind", reason: null, notify: null }]));
  fs.writeFileSync(path.join(bin, "npx"), `#!/usr/bin/env node
const fs = require("fs"), a = process.argv.slice(2), home = ${JSON.stringify(home)};
if (a.includes("--command")) process.stdout.write(JSON.stringify([{ results: JSON.parse(fs.readFileSync(home + "/rows.json", "utf8")) }]));
else fs.copyFileSync(a[a.indexOf("--file") + 1], home + "/applied.sql");
`, { mode: 0o755 });
  try {
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(new URL("../scripts/triage.mjs", import.meta.url).href)}); await m.adminActions();`],
      { env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, GITHUB_TOKEN: "not-a-real-token", GH_TOKEN: "not-a-real-token" }, encoding: "utf8" });
    assert.match(out, /1 wait for the next run/);
    assert.equal(fs.existsSync(path.join(home, "applied.sql")), false, "nothing marked done");
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
