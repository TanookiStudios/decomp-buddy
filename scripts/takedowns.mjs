#!/usr/bin/env node
// Games taken down by a legal request (DMCA), for decompbuddy.com/taken-down. Two sources, both GitHub's own:
//   1. github.com/github/dmca: every published notice. Any project Decomp Buddy has ever listed that a notice names.
//   2. GitHub's answer for a deleted project: 451 "Repository access blocked" says why (block.reason "dmca") and
//      links the notice, often before the notice itself is published.
// Writes public/decomp-buddy/takedowns.json. The site links each one to whatever copy we kept.
//   node scripts/takedowns.mjs [--site <TanookiStudios-Site>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const DIR = path.join(site, "public", "decomp-buddy"), OUT = path.join(DIR, "takedowns.json");
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const token = process.env.GITHUB_TOKEN || (() => { try { return execFileSync("gh", ["auth", "token"]).toString().trim(); } catch { return ""; } })();
const gh = (p) => fetch(`https://api.github.com/${p}`, { headers: { "User-Agent": "decomp-buddy", ...(token ? { Authorization: `Bearer ${token}` } : {}) } }).catch(() => null);

// Every project we know of, with its best name: listed games first, then Coming Soon, then ones already gone.
const known = new Map(), add = (repo, title, console_, listed) => { const k = String(repo).toLowerCase(); if (!known.has(k)) known.set(k, { repo, title, console: console_ || null, listed }); };
for (const [k, e] of Object.entries(readJSON(path.join(DIR, "plans.json"), { plans: {} }).plans)) {
  if (!k.startsWith("github:")) continue;
  const g = Object.values(e.targets || {}).flatMap((t) => t?.games || [])[0] || {};
  add(k.slice(7), g.game_title, g.console, "catalog");
}
const w = readJSON(path.join(DIR, "waiting.json"), { games: [], hidden: [] });
for (const g of w.games) if (!g.host || g.host === "github") add(g.repo, g.title, g.console, "soon");
for (const h of w.hidden) if (h.gone && (!h.host || h.host === "github")) add(h.repo, h.title, null, "gone");

// 1. The notices: a shallow copy of only the last two years, refreshed each run.
const year = new Date().getUTCFullYear(), REPO = path.join(os.homedir(), ".decomp-buddy-scan", "dmca");
try {
  if (!fs.existsSync(REPO)) execFileSync("git", ["clone", "-q", "--depth", "1", "--filter=blob:none", "--sparse", "https://github.com/github/dmca.git", REPO]);
  execFileSync("git", ["-C", REPO, "sparse-checkout", "set", String(year - 1), String(year)]);
  execFileSync("git", ["-C", REPO, "pull", "-q", "--depth", "1"], { stdio: "ignore" });
} catch (err) { console.log(`takedowns: couldn't refresh GitHub's notice list (${err.message.split("\n")[0]}), using the copy we have`); }
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".md") ? [path.join(d, e.name)] : [])) : []);
const old = readJSON(OUT, { projects: [], checked: {} }), found = new Map(old.projects.map((p) => [p.repo.toLowerCase(), p]));
const noticeUrl = (rel) => `https://github.com/github/dmca/blob/master/${rel}`;
const URL_RE = /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(\/[^\s)>\]]*)?/gi;
for (const f of [String(year - 1), String(year)].flatMap((y) => walk(path.join(REPO, y))).sort()) { // oldest first: a later notice wins
  const rel = path.relative(REPO, f).split(path.sep).join("/"), urls = new Map();
  for (const [, o, r, rest = ""] of fs.readFileSync(f, "utf8").matchAll(URL_RE)) {
    const k = `${o}/${r.replace(/\.git$/i, "").replace(/\.+$/, "")}`.toLowerCase();
    if (known.has(k)) (urls.get(k) || urls.set(k, []).get(k)).push(rest);
  }
  // A notice naming only release files (…/releases/download/…, …/archive/…) took the downloads, not the whole project.
  for (const [k, rests] of urls) if (!found.has(k) || found.get(k).noticeUrl !== noticeUrl(rel)) found.set(k, { ...known.get(k), notice: path.basename(rel, ".md"), noticeUrl: noticeUrl(rel), what: rests.every((x) => /^\/(releases|archive)\//i.test(x)) ? "downloads" : "project" });
}

// 2. Deleted projects GitHub says it blocked: each checked once (a deletion doesn't change its reason).
const checked = old.checked || {}, today = new Date().toISOString().slice(0, 10);
for (const h of w.hidden.filter((h) => h.gone && (!h.host || h.host === "github") && !checked[String(h.repo).toLowerCase()])) {
  const k = String(h.repo).toLowerCase(), res = await gh(`repos/${h.repo}`);
  if (!res || res.status >= 500 || res.status === 403) continue; // GitHub didn't answer: the next run asks again
  checked[k] = today;
  if (res.status !== 451) continue;
  const b = (await res.json().catch(() => ({}))).block || {};
  if (b.reason !== "dmca" || found.has(k)) continue;
  const rel = String(b.html_url || "").split("/blob/master/")[1] || "";
  found.set(k, { ...known.get(k), notice: path.basename(rel, ".md") || null, noticeUrl: b.html_url || null, what: "project" });
}

// Where each one stands now, and the date and name on the notice ("2026-11-24-take-two" -> Take-Two).
const NAMES = { "take-two": "Take-Two Interactive", "activision-publishing": "Activision", bandai: "Bandai Namco", snk: "SNK", nintendo: "Nintendo", sega: "Sega", capcom: "Capcom", "square-enix": "Square Enix", konami: "Konami", sony: "Sony" };
const projects = [];
for (const p of found.values()) {
  const res = await gh(`repos/${p.repo}`), status = res?.status === 451 ? "blocked" : res?.status === 404 ? "deleted" : res?.ok ? "online" : p.status || "unknown";
  const slug = (p.notice || "").replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-\d+$/, "");
  const by = NAMES[slug] || slug.split("-").map((x) => (x.length <= 3 ? x.toUpperCase() : x[0].toUpperCase() + x.slice(1))).join(" ") || null;
  projects.push({ repo: p.repo, title: p.title && p.title !== p.repo ? p.title : p.repo.split("/")[1], console: p.console || null, listed: p.listed, notice: p.notice || null, by, date: (p.notice || "").slice(0, 10) || null, noticeUrl: p.noticeUrl, what: p.what, status });
}
projects.sort((a, b) => String(b.date).localeCompare(String(a.date)));
fs.writeFileSync(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), projects, checked }, null, 1) + "\n");
console.log(`takedowns: ${projects.length} game(s) named in legal notices (${projects.filter((p) => p.status === "blocked" || p.status === "deleted").length} gone from GitHub${projects.some((p) => p.status === "unknown") ? ", GitHub didn't say for the rest" : ""})${projects.length ? `: ${projects.map((p) => p.title).join(", ")}` : ""}`);
