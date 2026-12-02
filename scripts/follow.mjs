#!/usr/bin/env node
// Moves published install steps onto each game's newest release, as soon as they pass (admin only).
//   node scripts/follow.mjs --site ~/Documents/GitHub/TanookiStudios-Site [--dry] [--only owner/repo]
// For every published build whose game has a newer stable release:
//   - records it as build.next (so scripts/scan.mjs scans that file);
//   - moves the build onto it once its uploader is the owner or has uploaded this
//     project's releases before, and the file scanned clean (scans.json / scans-reviewed.json);
//   - lists builds whose new release has no matching file (re-plan them with ccplans) and uploads that need a look.
// Run order for a publish: follow -> scan -> follow -> build-catalog.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { releasesOf, saveReleases } from "./releases-cache.mjs";
import { releaseBuilds, scanKey, applyScans, pickRelease } from "../src/scan.js";
import { nextStep, addArmLinux } from "../src/follow.js";
import { uploadedBy } from "../src/trust.js";
import { heldRepos } from "../src/mirror.js";
import { canonConsole } from "../src/renames.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const DIR = path.join(site, "public", "decomp-buddy");
const PLANS = path.join(DIR, "plans.json"), SCANS = path.join(DIR, "scans.json"), REVIEWED = path.join(DIR, "scans-reviewed.json");
const OUT = path.join(os.homedir(), ".decomp-buddy-scan"), dry = process.argv.includes("--dry"), only = arg("--only")?.toLowerCase();
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

const plans = readJSON(PLANS, null); if (!plans) { console.log(`no plans.json at ${PLANS}`); process.exit(1); }
const scans = readJSON(SCANS, { files: {} }), reviewed = readJSON(REVIEWED, {});
// Uploaders a person looked at and cleared for one project ("owner/repo": ["login", ...]) after a "needs a look".
const cleared = readJSON(path.join(DIR, "uploaders-reviewed.json"), {});
const clean = (planKey, b) => { const r = scans.files[scanKey(planKey, b)]; return !!r && (r.clean || !!reviewed[r.sha256]); };

const repoGone = async (owner, repo) => {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers: { "User-Agent": "decomp-buddy", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) } }).catch(() => null);
  return res?.status === 404 || res?.status === 451; // 451: GitHub blocked it after a DMCA takedown
};
// Every listed GitHub project, not only the ones installed from a release (a game built from source has no release to
// follow): GraphQL answers 80 a call, null for a missing or renamed repo, so only those get the one-by-one check.
// `renamed` (optional Map) collects old name -> new name for projects that moved, so a caller can store the new name
// and stop paying for the one-by-one check every run.
async function goneAmong(fulls, renamed = null) {
  const out = [], token = process.env.GITHUB_TOKEN; if (!token) return out;
  for (let i = 0; i < fulls.length; i += 80) {
    const batch = fulls.slice(i, i + 80);
    const query = `{${batch.map((f, j) => { const [o, r] = f.split("/"); return `r${j}:repository(owner:${JSON.stringify(o)},name:${JSON.stringify(r)}){id}`; }).join(" ")}}`;
    const res = await fetch("https://api.github.com/graphql", { method: "POST", headers: { Authorization: `Bearer ${token}`, "User-Agent": "decomp-buddy", "Content-Type": "application/json" }, body: JSON.stringify({ query }) }).catch(() => null);
    const data = res?.ok ? (await res.json()).data : null; if (!data) continue; // GitHub didn't answer: the next run looks again
    for (const [j, f] of batch.entries()) if (!data[`r${j}`]) {
      const [o, r] = f.split("/");
      if (!renamed) { if (await repoGone(o, r)) out.push(f); continue; }
      const res = await fetch(`https://api.github.com/repos/${o}/${r}`, { headers: { "User-Agent": "decomp-buddy", Authorization: `Bearer ${token}` } }).catch(() => null);
      if (res?.status === 404 || res?.status === 451) out.push(f);
      else if (res?.ok) { const now = (await res.json().catch(() => ({}))).full_name; if (now && now.toLowerCase() !== f.toLowerCase()) renamed.set(f, now); }
    }
  }
  return out;
}
const gone = new Set(), emptied = new Map(), today = new Date().toISOString().slice(0, 10);
const byRepo = new Map();
for (const b of releaseBuilds(plans)) if (!only || b.planKey.endsWith(`:${only}`)) (byRepo.get(b.planKey) || byRepo.set(b.planKey, []).get(b.planKey)).push(b);
const tally = { arm: 0, current: 0, advanced: 0, waiting: 0, review: 0, replan: 0, unreachable: 0 }, replan = [], review = [];
// Each release gets one re-plan: when the new steps still use an older release (the new one is only a patch or extras),
// the same mismatch would otherwise be listed again every day.
const ASKED = path.join(OUT, "replan-asked.json"), asked = readJSON(ASKED, {});
let i = 0; const keys = [...byRepo.keys()];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < keys.length) {
    const key = keys[i++], [host, full] = key.split(":"), [owner, repo] = full.split("/");
    let releases;
    try { releases = await releasesOf(host, owner, repo); } catch (err) {
      if (/rate limit/i.test(err.message)) { console.log(err.message); process.exit(1); }
      if (host === "github" && / 451 /.test(err.message)) { gone.add(full); continue; } // taken down (DMCA)
      tally.unreachable += byRepo.get(key).length; continue;
    }
    // ARM Linux steps for any game whose release has an ARM Linux file beside its x64 one, followed from here on like the rest.
    for (const b of addArmLinux(plans.plans[key], releases)) { byRepo.get(key).push(b); tally.arm++; }
    // Everyone who uploaded an older release of this project counts as one of its usual uploaders.
    const knownUploaders = [...new Set([...releases.slice(1).flatMap((r) => r.assets.map((a) => a.uploader)), ...(cleared[full] || [])].filter(Boolean))];
    const collection = new Set(byRepo.get(key).map((b) => b.build.release_tag)).size > 1;
    // No releases at all can mean the developer deleted the project: GitHub answering 404 for the repo itself says so.
    if (!releases.length && host === "github" && await repoGone(owner, repo)) { gone.add(full); continue; }
    // The project is there but took every download down: it waits on Coming Soon until one is posted again.
    if (!releases.some((r) => r.assets.length)) emptied.set(full, { host, e: plans.plans[key] });
    for (const { build, target } of byRepo.get(key)) {
      const step = nextStep(build, releases, { owner, knownUploaders, collection, target });
      // Best Version For You: players said this release doesn't start, so it isn't installed (scripts/bestversion.mjs).
      if (step.release?.tag && step.release.tag === plans.plans[key].recommended?.badTag) { delete build.next; tally.current++; continue; }
      if (step.action === "current") { delete build.next; tally.current++; continue; }
      if (step.action === "replan") { delete build.next; const k = `${full}: ${step.why}`; if (asked[k]) { tally.current++; continue; } asked[k] = new Date().toISOString().slice(0, 10); tally.replan++; replan.push(k); continue; }
      build.next = { release_tag: step.release.tag, release_asset: step.asset.name, publishedAt: step.release.publishedAt, uploader: step.asset.uploader || null, ...(build.next?.scanned ? { scanned: build.next.scanned } : {}) };
      if (step.action === "advance" && clean(key, build.next)) {
        const from = build.release_tag;
        build.previous = { release_tag: build.release_tag, release_asset: build.release_asset, scanned: build.scanned };
        delete plans.plans[key].recommended; // a newer release than the one players said was broken
        build.release_tag = build.next.release_tag; build.release_asset = build.next.release_asset; delete build.next; delete build.scanned;
        plans.plans[key].tag = build.release_tag; tally.advanced++; console.log(`  ${full}: ${from} -> ${build.release_tag}`);
      } else if (step.review) { tally.review++; review.push(`${full}: ${step.why}`); }
      else tally.waiting++;
    }
    // A build whose file is in no release any more can't be installed or scanned: marked, so it doesn't hold the rest back.
    for (const { build } of byRepo.get(key)) { if (pickRelease(releases, build).asset || build.next) delete build.gone; else build.gone ||= today; }
    // Safety Report: who uploaded the files these builds install.
    const by = uploadedBy(byRepo.get(key).map(({ build }) => pickRelease(releases, build).asset?.uploader), owner, knownUploaders);
    if (by) plans.plans[key].trust = { ...plans.plans[key].trust, uploadedBy: by.by, uploaders: by.uploaders };
  }
}));

if (!only) for (const full of await goneAmong(Object.keys(plans.plans).filter((k) => k.startsWith("github:") && !byRepo.has(k)).map((k) => k.slice(7)))) gone.add(full);
if (gone.size) console.log(`gone from GitHub: ${[...gone].join(", ")}`);
// Moved Projects Finder: a project gone from GitHub that answers on GitLab or Codeberg under the same name goes into the
// intake queue there (D1 decomp_suggestions, what Add A Game uses), so the next runs list it from its new home.
if (gone.size && !dry && !only) {
  const { findMoved } = await import("../src/moved.js"), { execFileSync } = await import("node:child_process"), siteDir = path.dirname(path.dirname(DIR));
  for (const full of [...gone].slice(0, 60)) {
    const m = await findMoved(full); if (!m) continue;
    const key = `${m.host}:${full}`.toLowerCase(), q = (x) => `'${String(x).replace(/'/g, "''")}'`;
    try { execFileSync("npx", ["wrangler", "d1", "execute", "tanooki-site", "--remote", "--command", `INSERT INTO decomp_suggestions (repo_key, repo_url, note) VALUES (${q(key)}, ${q(m.url)}, 'Moved from GitHub (found by the pipeline)') ON CONFLICT(repo_key) DO NOTHING`], { cwd: siteDir, stdio: "ignore" }); console.log(`  ${full}: moved to ${m.host === "gitlab" ? "GitLab" : "Codeberg"} - queued from ${m.url}`); }
    catch (err) { console.log(`  ${full}: found on ${m.host} but couldn't queue it (${err.message.split("\n")[0]})`); }
  }
}
console.log(`follow: ${tally.arm ? `${tally.arm} ARM Linux build(s) added, ` : ""}${tally.current} current, ${tally.advanced} moved to a newer release, ${tally.waiting} waiting for their scan, ${tally.review} need a look, ${tally.replan} need new steps${tally.unreachable ? `, ${tally.unreachable} skipped (GitHub didn't answer)` : ""}`);
fs.mkdirSync(OUT, { recursive: true });
if (!only) {
fs.writeFileSync(path.join(OUT, "follow-replan.txt"), replan.join("\n") + (replan.length ? "\n" : ""));
fs.writeFileSync(ASKED, JSON.stringify(asked, null, 1));
fs.writeFileSync(path.join(OUT, "follow-review.txt"), review.join("\n") + (review.length ? "\n" : ""));
if (replan.length || review.length) console.log(`lists: ${path.join(OUT, "follow-replan.txt")}, ${path.join(OUT, "follow-review.txt")}`);
}
saveReleases();
// Deleted projects leave the catalog (and the app) at the next build: onto the hidden list, marked gone. One that came
// back since (its repo answers again) comes off the list, so discovery and the next publish pick it up again.
// Except what we hold: a deleted project whose download is in our own copy stays listed (the archive's whole point).
if (!dry && !only) {
  const wfile = path.join(DIR, "waiting.json"), w = readJSON(wfile, null);
  if (w) {
    const back = [], held = heldRepos(plans);
    for (const full of [...gone]) if (held.has(full)) { gone.delete(full); console.log(`  ${full}: removed from GitHub, kept listed - we hold its download`); }
    for (const h of w.hidden.filter((h) => h.gone && !(h.host && h.host !== "github"))) { const [o, r] = h.repo.split("/"); if (held.has(String(h.repo).toLowerCase()) || !(await repoGone(o, r))) back.push(h); }
    w.hidden = w.hidden.filter((h) => !back.includes(h));
    const hidden = new Set(w.hidden.map((h) => String(h.repo).toLowerCase()));
    for (const full of gone) if (!hidden.has(full)) w.hidden.push({ repo: full, title: full, reason: "The repo no longer exists.", gone: today });
    // Coming Soon projects deleted from GitHub come off too: their card linked to a dead page (a player's report, 28 Nov
    // 2026). The site's Saved By Decomp Buddy list shows any whose source code we kept. One with a hand-made `archive`
    // (Leonida) already is a saved project, so it stays: moving it would drop its archive links. All ~5,000 take minutes, so
    // each hourly run checks a different 24th: every project once a day.
    const hour = new Date().getUTCHours();
    const renamed = new Map(), soonGone = new Set(await goneAmong(w.games.filter((g, i) => i % 24 === hour && !g.archive && (!g.host || g.host === "github")).map((g) => g.repo), renamed));
    for (const g of w.games) if (renamed.has(g.repo)) g.repo = renamed.get(g.repo); // moved projects: checked by their new name from now on
    if (soonGone.size) {
      for (const g of w.games.filter((g) => soonGone.has(g.repo))) if (!hidden.has(String(g.repo).toLowerCase())) w.hidden.push({ repo: g.repo, title: g.title, reason: "The repo no longer exists.", gone: today });
      w.games = w.games.filter((g) => !soonGone.has(g.repo));
      console.log(`  coming soon: ${soonGone.size} deleted project(s) taken off: ${[...soonGone].join(", ")}`);
    }
    // Coming Soon already moves a project back to the catalog once it has a download again (src/waiting.js).
    const soon = new Set(w.games.map((g) => String(g.repo).toLowerCase())), moved = [];
    for (const [full, { host, e }] of emptied) {
      if (soon.has(full) || hidden.has(full)) continue;
      const g = Object.values(e?.targets || {}).flatMap((t) => t?.games || [])[0] || {};
      w.games.push({ repo: full, ...(host !== "github" ? { host } : {}), title: g.game_title || full, console: canonConsole(g.console) || null, notes: "The project took its downloads down. It comes back the moment a new one is posted.", addedAt: new Date().toISOString(), via: "Downloads taken down" });
      moved.push(g.game_title || full);
    }
    if (moved.length) console.log(`emptied: ${moved.length} project(s) with no downloads left moved to Coming Soon: ${moved.join(", ")}`);
    if (gone.size || back.length || moved.length || soonGone.size || renamed.size) { fs.writeFileSync(wfile, JSON.stringify(w, null, 2) + "\n"); console.log(`gone: ${gone.size} deleted project(s) taken off, ${back.length} came back`); }
  }
}
// A build that moved has lost its old build.scanned: stamp it (and every other build) from the scan records again.
applyScans(plans, scans, reviewed);
if (!dry) { plans.updatedAt = new Date().toISOString(); const t = `${PLANS}.tmp`; fs.writeFileSync(t, JSON.stringify(plans)); fs.renameSync(t, PLANS); }
