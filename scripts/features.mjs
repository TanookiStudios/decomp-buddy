#!/usr/bin/env node
// Feature badges (60 FPS, Widescreen, HD, Ray Tracing, Mods, Online Play, Local Multiplayer) from what each project's README
// says (src/features.js). Same two steps as ailabel.mjs:
//   node scripts/features.mjs prep [--site DIR] [--all]   candidate sentences -> ~/.decomp-buddy-features/batch-N.md
//   (Claude Code agents follow ~/.decomp-buddy-features/RULES.md and write answers-N.json)
//   node scripts/features.mjs import [--site DIR]          every quote must be in that README word for word, then
//                                                           facts.features { key: quote } goes into plans.json
//   node scripts/features.mjs media [--site DIR]           regex only, no agent: facts.video (the README's first YouTube link)
//                                                           into plans.json, and up to 12 README images per game into
//                                                           screenshots.json next to it (the website's game pages)
//   node scripts/features.mjs discord [--site DIR] [--dry-run]  the Discord invite each README links -> facts.discord
//                                                           (--dry-run: counts + 20 samples, plans.json untouched)
//     --from <file.json>: no fetching; READMEs come from a file made elsewhere (helper agents), keyed "owner/repo"
//     (GitHub) or "host:owner/repo": { "owner/repo": "<README text>" } or { "owner/repo": { "readme": "<README text>",
//     "invite": "https://discord.gg/abc" } } - an invite must appear in that README word for word and is checked
//     against what the README itself gives. Repos not in the file keep what they had.
//   --only <feature> (prep, use with --dir)                                  a newly added feature across every README; import then
//                                                           changes only that feature and keeps each game's others
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { featureMentions, FEATURES, underNotYetHeading, firstYouTube, discordInvite } from "../src/features.js";
import { hostOf } from "../src/hosts.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const only = arg("--only");
if (only && !FEATURES[only]) { console.log(`--only: no feature "${only}" (${Object.keys(FEATURES).join(", ")})`); process.exit(2); }
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const PLANS = path.join(site, "public", "decomp-buddy", "plans.json");
const DIR = arg("--dir") || path.join(os.homedir(), ".decomp-buddy-features"), // --dir: a one-off run that leaves the hourly run's batches alone
  RD = path.join(DIR, "readmes"), PER = 120;
const norm = (t) => String(t).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\(https?:[^)]*\)|https?:\/\/\S+/g, " ").replace(/[*_`>#[\]]/g, "").replace(/\s+/g, " ").trim();
const idOf = (k) => k.replace(/[^a-z0-9]+/gi, "_"), sha = (t) => crypto.createHash("sha1").update(t).digest("hex");
const plans = JSON.parse(fs.readFileSync(PLANS, "utf8"));
const DECIDED = path.join(DIR, "decided.json"), decided = (() => { try { return JSON.parse(fs.readFileSync(DECIDED, "utf8")); } catch { return {}; } })();

async function readme(host, owner, repo) {
  for (const name of ["README.md", "readme.md", "README.MD", "Readme.md", "README"]) {
    try { const r = await fetch(hostOf(host).raw(owner, repo, name), { headers: { "User-Agent": "decomp-buddy" }, signal: AbortSignal.timeout(20_000) }); if (r.ok) return await r.text(); } catch {}
  }
  return null;
}

if (process.argv[2] === "prep") {
  fs.mkdirSync(RD, { recursive: true });
  for (const f of fs.readdirSync(DIR)) if (/^(batch|answers)-\d+\.(md|json)$/.test(f)) fs.rmSync(path.join(DIR, f));
  for (const f of fs.readdirSync(RD)) fs.rmSync(path.join(RD, f));
  const keys = Object.keys(plans.plans), hits = [], changed = []; let i = 0, unread = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < keys.length) {
      const key = keys[i++], [host, full] = key.split(":"), [owner, repo] = full.split("/");
      const text = await readme(host, owner, repo); if (text === null) { unread++; continue; }
      if (!only && decided[key] && decided[key] !== sha(text)) changed.push(key); // Re-Read Facts When A README Changes
      if (!only && !process.argv.includes("--all") && decided[key] === sha(text)) continue;
      const said = featureMentions(text, only ? { keys: [only] } : undefined); if (!Object.keys(said).length) { if (!only) decided[key] = sha(text); continue; }
      fs.writeFileSync(path.join(RD, `${idOf(key)}.txt`), norm(text)); fs.writeFileSync(path.join(RD, `${idOf(key)}.md`), text); fs.writeFileSync(path.join(RD, `${idOf(key)}.sha`), sha(text)); hits.push({ key, said });
    }
  }));
  hits.sort((a, b) => a.key.localeCompare(b.key));
  for (let b = 0; b * PER < hits.length; b++) fs.writeFileSync(path.join(DIR, `batch-${b + 1}.md`), hits.slice(b * PER, (b + 1) * PER).map((h, n) =>
    `=== ${b * PER + n + 1}. ${h.key} ===\n${Object.entries(h.said).flatMap(([f, list]) => list.map((s) => `[${f}] ${s}`)).join("\n")}\n`).join("\n"));
  fs.writeFileSync(path.join(DIR, "keys.json"), JSON.stringify(hits.map((h) => h.key)));
  fs.writeFileSync(path.join(DIR, "only.json"), JSON.stringify(only));
  fs.writeFileSync(DECIDED, JSON.stringify(decided));
  // A README that changed since it was last read: the game's facts (how complete, Steam Deck, saves) are asked again at
  // the next install-steps run (src/plans.js factsDue), not only after a new release (Xenogears: Ex Machina, 1 Dec 2026).
  const stale = changed.filter((k) => plans.plans[k]?.facts); for (const k of stale) plans.plans[k].factsStale = true;
  if (stale.length) { const t = `${PLANS}.tmp`; fs.writeFileSync(t, JSON.stringify(plans)); fs.renameSync(t, PLANS); console.log(`features prep: ${stale.length} README(s) changed - their facts are read again next`); }
  console.log(`features prep: ${hits.length} README(s) to decide in ${Math.ceil(hits.length / PER)} batch(es) (of ${keys.length}; ${unread} unreadable) -> ${DIR}`);
} else if (process.argv[2] === "import") {
  const keys = new Set(JSON.parse(fs.readFileSync(path.join(DIR, "keys.json"), "utf8")));
  const onlyK = (() => { try { return JSON.parse(fs.readFileSync(path.join(DIR, "only.json"), "utf8")); } catch { return null; } })();
  const answers = Object.assign({}, ...fs.readdirSync(DIR).filter((f) => /^answers-\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"))));
  const tally = Object.fromEntries(Object.keys(FEATURES).map((k) => [k, 0])), bad = []; let games = 0;
  for (const [key, a] of Object.entries(answers)) {
    const e = plans.plans[key]; if (!e || !keys.has(key)) { bad.push(`${key}: not in the batch`); continue; }
    const text = fs.readFileSync(path.join(RD, `${idOf(key)}.txt`), "utf8"), got = {};
    for (const [f, quote] of Object.entries(a || {})) {
      if (!FEATURES[f] || !quote || (onlyK && f !== onlyK)) continue;
      const q = norm(quote); if (q.length < 8 || !text.includes(q)) { bad.push(`${key} ${f}: quote not found word for word`); continue; }
      let raw = ""; try { raw = fs.readFileSync(path.join(RD, `${idOf(key)}.md`), "utf8"); } catch {}
      if (underNotYetHeading(raw, quote)) { bad.push(`${key} ${f}: under a planned/roadmap heading`); continue; }
      got[f] = q.slice(0, 300); tally[f]++;
    }
    e.facts ||= {}; if (Object.keys(got).length) games++;
    const merged = onlyK ? { ...e.facts.features } : {}; if (onlyK) delete merged[onlyK]; Object.assign(merged, got);
    // Badges a developer fixed (Fix My Listing) stay while their quote is still in the README.
    for (const [f, fx] of Object.entries(e.facts.fixed || {})) { const k = f.replace(/^feature:/, ""); if (f.startsWith("feature:") && FEATURES[k] && fx?.quote && text.includes(norm(fx.quote))) merged[k] = norm(fx.quote).slice(0, 300); }
    if (Object.keys(merged).length) e.facts.features = merged; else delete e.facts.features;
    if (!onlyK) try { decided[key] = fs.readFileSync(path.join(RD, `${idOf(key)}.sha`), "utf8"); } catch {}
  }
  const missing = [...keys].filter((k) => !(k in answers));
  fs.writeFileSync(DECIDED, JSON.stringify(decided));
  plans.updatedAt = new Date().toISOString(); const t = `${PLANS}.tmp`; fs.writeFileSync(t, JSON.stringify(plans)); fs.renameSync(t, PLANS);
  console.log(`features import: ${games} game(s) with badges - ${Object.entries(tally).map(([k, n]) => `${FEATURES[k].label} ${n}`).join(", ")}${missing.length ? `; ${missing.length} not answered yet` : ""}${bad.length ? `; ${bad.length} rejected:\n  ${bad.slice(0, 30).join("\n  ")}` : ""}`);
} else if (process.argv[2] === "media") {
  const { imagesIn } = await import("../src/readme.js");
  const keys = Object.keys(plans.plans), shots = {}; let i = 0, unread = 0, videos = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < keys.length) {
      const key = keys[i++], [host, full] = key.split(":"), [owner, repo] = full.split("/"), e = plans.plans[key];
      const text = await readme(host, owner, repo); if (text === null) { unread++; continue; } // unreadable today: keep what it had
      const v = firstYouTube(text); e.facts ||= {};
      if (v) { e.facts.video = v; videos++; } else delete e.facts.video;
      const imgs = imagesIn(text, { base: hostOf(host).raw(owner, repo, "README.md") }).filter((u) => /^https:/.test(u)).slice(0, 12);
      shots[key] = imgs.length ? imgs : null; // read and has none: drop the old list
    }
  }));
  plans.updatedAt = new Date().toISOString(); const t = `${PLANS}.tmp`; fs.writeFileSync(t, JSON.stringify(plans)); fs.renameSync(t, PLANS);
  const sf = path.join(path.dirname(PLANS), "screenshots.json"), old = (() => { try { return JSON.parse(fs.readFileSync(sf, "utf8")).shots || {}; } catch { return {}; } })();
  fs.writeFileSync(`${sf}.tmp`, JSON.stringify({ updatedAt: plans.updatedAt, shots: Object.fromEntries(Object.entries({ ...old, ...shots }).filter(([, v]) => v)) })); fs.renameSync(`${sf}.tmp`, sf);
  console.log(`features media: ${videos} game(s) with a video, ${Object.values(shots).filter(Boolean).length} with screenshots (of ${keys.length}; ${unread} unreadable, kept as they were)`);
} else if (process.argv[2] === "discord") {
  const dry = process.argv.includes("--dry-run"), keys = Object.keys(plans.plans), found = [], bad = [];
  const fromFile = arg("--from") ? Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(arg("--from"), "utf8"))).map(([k, v]) => [k.toLowerCase(), v])) : null;
  let i = 0, unread = 0, changed = 0, removed = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < keys.length) {
      const key = keys[i++], [host, full] = key.split(":"), [owner, repo] = full.split("/");
      let text, url;
      if (fromFile) {
        const a = fromFile[key.toLowerCase()] ?? (host === "github" ? fromFile[full.toLowerCase()] : undefined); if (a === undefined) continue;
        text = typeof a === "string" ? a : a?.readme; if (typeof text !== "string") { bad.push(`${key}: no README text`); continue; }
        url = discordInvite(text);
        if (typeof a === "object" && a.invite && (!text.includes(a.invite) || discordInvite(a.invite) !== url)) { bad.push(`${key}: invite ${a.invite} isn't the README's own`); continue; }
      } else {
        text = await readme(host, owner, repo); if (text === null) { unread++; continue; } // unreadable: keep what it had
        url = discordInvite(text);
      }
      const e = plans.plans[key], had = e.facts?.discord || null;
      if (url) found.push([key, url]);
      if (url === had) continue;
      if (url) { e.facts ||= {}; e.facts.discord = url; changed++; } else if (e.facts) { delete e.facts.discord; removed++; }
    }
  }));
  console.log(`features discord: ${found.length} of ${keys.length} READMEs link a Discord invite (${changed} new or changed, ${removed} gone, ${unread} unreadable)`);
  for (const [k, u] of found.sort(() => Math.random() - 0.5).slice(0, 20)) console.log(`  ${k}  ${u}`);
  if (bad.length) console.log(`features discord --from: ${bad.length} skipped:\n  ${bad.slice(0, 20).join("\n  ")}`);
  if (dry) console.log("dry run: plans.json not written");
  else { plans.updatedAt = new Date().toISOString(); const t = `${PLANS}.tmp`; fs.writeFileSync(t, JSON.stringify(plans)); fs.renameSync(t, PLANS); }
} else { console.log("usage: node scripts/features.mjs prep|import|discord|media [--site DIR] [--all]"); process.exit(2); }
