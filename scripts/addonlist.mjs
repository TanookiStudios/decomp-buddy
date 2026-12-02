// The Official Add-On List, publish-run half (2 Dec 2026). For every add-on Maddie approved on the Developer Desk
// (D1 decomp_addon_subs, status 'approved'): download one fixed copy (the newest release's .zip with "addon" in its
// name, else the code at the newest commit, by its exact commit so the file never changes under the checksum), check
// addon.json and every file (src/addonlist.js), scan it with ClamAV (after proving the scanner catches the test virus),
// and list it with its SHA-256 - the app installs it only if the download matches. A rejected one comes off the list.
// One that can't be fetched this time keeps its last good entry. Writes <site>/public/decomp-buddy/addons.json.
//   node scripts/addonlist.mjs --site ~/Documents/GitHub/TanookiStudios-Site [--dry]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { listEntry } from "../src/addonlist.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site"), dry = process.argv.includes("--dry");
const out = path.join(site, "public", "decomp-buddy", "addons.json"), DB = path.join(os.homedir(), ".decomp-buddy-scan", "db");
const d1 = (sql) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "tanooki-site", "--remote", "--json", "--command", sql], { cwd: site, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0]?.results || [];
const gh = { "User-Agent": "decomp-buddy", Accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
const getJson = async (url, headers = {}) => { const r = await fetch(url, { headers, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r.json(); };
const getBuf = async (url) => { const r = await fetch(url, { headers: { "User-Agent": "decomp-buddy" }, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`download answered ${r.status}`); const b = Buffer.from(await r.arrayBuffer()); if (b.length > 40 * 1024 * 1024) throw new Error("too big"); return b; };

// The one fixed copy for a project: { zipUrl, buf }.
async function fixedCopy(key) {
  const [host, full] = key.split(":"), [owner, repo] = full.split("/");
  if (host === "github") {
    const rel = await getJson(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, gh).catch(() => null);
    const a = (rel?.assets || []).find((x) => /addon.*\.zip$|\.dbaddon\.zip$/i.test(x.name));
    if (a) return { zipUrl: a.browser_download_url, buf: await getBuf(a.browser_download_url) };
    const sha = (await getJson(`https://api.github.com/repos/${owner}/${repo}/commits/HEAD`, gh)).sha;
    const zipUrl = `https://codeload.github.com/${owner}/${repo}/zip/${sha}`; return { zipUrl, buf: await getBuf(zipUrl) };
  }
  const id = encodeURIComponent(full), sha = (await getJson(`https://gitlab.com/api/v4/projects/${id}/repository/commits/HEAD`, process.env.GITLAB_TOKEN ? { "PRIVATE-TOKEN": process.env.GITLAB_TOKEN } : {})).id;
  const zipUrl = `https://gitlab.com/${full}/-/archive/${sha}/${repo}-${sha}.zip`; return { zipUrl, buf: await getBuf(zipUrl) };
}
const scan = (file) => spawnSync("/opt/homebrew/bin/clamscan", [`--database=${DB}`, "--no-summary", file], { encoding: "utf8" });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "db-addonlist-"));
try {
  const test = path.join(tmp, "self-test.txt"); fs.writeFileSync(test, "X5O!P%@AP[4\\PZX54(P^)7CC)7}$" + "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
  if (scan(test).status !== 1) { console.log("addonlist: the scanner didn't catch the test virus - list left as it was"); process.exit(1); }
  const engine = `ClamAV ${spawnSync("/opt/homebrew/bin/clamscan", ["--version"], { encoding: "utf8" }).stdout.trim().replace(/^ClamAV /, "")}`;
  const subs = d1("SELECT repo_key, repo_url, status FROM decomp_addon_subs WHERE status IN ('approved', 'rejected')");
  const before = (() => { try { return JSON.parse(fs.readFileSync(out, "utf8")).addons || []; } catch { return []; } })();
  const list = [], notes = [];
  for (const s of subs.filter((x) => x.status === "approved")) {
    try {
      const { zipUrl, buf } = await fixedCopy(s.repo_key), f = path.join(tmp, "addon.zip"); fs.writeFileSync(f, buf);
      const r = scan(f); if (r.status !== 0) throw new Error(r.status === 1 ? `the virus scan flagged it: ${r.stdout.trim()}` : `the virus scan couldn't finish (${r.stderr.trim() || r.status})`);
      const e = listEntry(buf, { zipUrl, source: s.repo_url, scannedAt: new Date().toISOString().slice(0, 10), engine });
      if (list.some((x) => x.id === e.id)) throw new Error(`another listed add-on already uses the id ${e.id}`);
      list.push(e); notes.push(`  ✓ ${e.name} ${e.version}`);
    } catch (err) {
      const keep = before.find((x) => x.source === s.repo_url);
      if (keep && !/flagged/.test(err.message)) { list.push(keep); notes.push(`  · ${s.repo_url}: kept the last good copy (${err.message})`); }
      else notes.push(`  ✗ ${s.repo_url}: not listed (${err.message})`);
    }
  }
  console.log(notes.join("\n"));
  if (!dry) fs.writeFileSync(out, JSON.stringify({ updatedAt: new Date().toISOString(), addons: list.sort((a, b) => a.name.localeCompare(b.name)) }, null, 1) + "\n");
  console.log(`addonlist: ${list.length} add-on(s) listed${dry ? " (dry run: nothing written)" : ""}`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
