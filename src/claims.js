// Claim Your Listing: a developer adds `.decompbuddy.json` to their own repo and Decomp Buddy uses it for their game's
// page, with a Verified Developer chip. No accounts: owning the repo is the proof. Everything in the file is checked
// hard here (scripts/claims.mjs) before it goes anywhere near a page: plain text only, length caps, https links to
// the few places each field may point, and art only from the repo itself.
//   { "title", "description", "art", "install_notes", "discord", "video" }  (every field optional, at least one)
import { z } from "zod";

const PLAIN = /[<>`]|\]\(|\*\*|__|^\s{0,3}#{1,6}\s|[\u0000-\u0008\u000b-\u001f\u007f]/m;
const text = (max, oneLine = false) => z.string().trim().min(1).max(max)
  .refine((s) => !PLAIN.test(s), "must be plain text (no HTML, Markdown or control characters)")
  .refine((s) => !oneLine || !/\n/.test(s), "must be one line");
const IMG = /\.(png|jpe?g|webp|gif)$/i;

const schema = z.object({
  $schema: z.string().optional(),
  title: text(80, true).optional(),
  description: text(600).optional(),
  install_notes: text(1500).optional(),
  art: z.string().trim().max(300).optional(),
  discord: z.string().trim().max(100).regex(/^https:\/\/(discord\.gg|(www\.)?discord\.com\/invite)\/[A-Za-z0-9-]{2,32}$/, "must be an https://discord.gg/ or https://discord.com/invite/ link").optional(),
  video: z.string().trim().max(100).regex(/^https:\/\/(www\.youtube\.com\/watch\?v=|youtu\.be\/)[A-Za-z0-9_-]{11}$/, "must be an https://www.youtube.com/watch?v= or https://youtu.be/ link").optional(),
}).strict();

// The art field as a raw file URL in the same repo, or null: a path inside the repo, or a raw.githubusercontent.com
// link to this very owner/repo. Anything else (another site, another repo, "..") is refused.
export function claimArt(art, repo) {
  const s = String(art || "").trim(), [owner, name] = String(repo).split("/");
  if (!IMG.test(s.split("?")[0])) return null;
  const raw = s.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/(.+)$/i);
  if (raw) return raw[1].toLowerCase() === owner.toLowerCase() && raw[2].toLowerCase() === name.toLowerCase() && !raw[3].includes("..") ? s : null;
  if (/^[a-z]+:|^\/|\\|\.\.|^\s*$/i.test(s)) return null;
  return `https://raw.githubusercontent.com/${owner}/${name}/HEAD/${s.replace(/^\.\//, "").split("/").map(encodeURIComponent).join("/")}`;
}

// { ok: true, claim } with normalized links, or { ok: false, errors: [...] }. repo = "owner/repo".
export function validateClaim(json, repo) {
  if (typeof json === "string" && json.length > 10_000) return { ok: false, errors: ["file is over 10,000 characters"] };
  let data; try { data = typeof json === "string" ? JSON.parse(json) : json; } catch { return { ok: false, errors: ["not valid JSON"] }; }
  const r = schema.safeParse(data);
  if (!r.success) return { ok: false, errors: r.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`) };
  const { $schema, ...c } = r.data;
  if (c.art !== undefined) { const a = claimArt(c.art, repo); if (!a) return { ok: false, errors: ["art: must be an image (.png, .jpg, .webp, .gif) inside this repository"] }; c.art = a; }
  if (c.discord) c.discord = `https://discord.gg/${c.discord.split("/").pop()}`;
  if (c.video) c.video = `https://www.youtube.com/watch?v=${c.video.match(/[A-Za-z0-9_-]{11}$/)[0]}`;
  if (!Object.keys(c).length) return { ok: false, errors: ["file has no fields"] };
  return { ok: true, claim: c };
}

// Applies claims.json to the catalog's games (before covers and slugs): verified, the developer's own words, their art,
// and their title through the same rename path a code-named entry takes (old page addresses keep redirecting).
// slugOf: (text) => slug, the catalog's own. Returns how many games were verified.
export function applyClaims(games, claims, slugOf) {
  let n = 0;
  for (const g of games) {
    if (!g.owner || (g.repoHost || "github") !== "github") continue;
    const c = claims?.[`${g.owner}/${g.repo}`.toLowerCase()]; if (!c) continue;
    g.verified = true; n++;
    g.claim = Object.fromEntries(Object.entries({ description: c.description, installNotes: c.install_notes, discord: c.discord, video: c.video }).filter(([, v]) => v));
    if (c.art) { g.iconUrl = c.art; g.iconIsScreenshot = false; }
    if (c.title && !g.repoGames && c.title !== g.title) {
      const old = slugOf(`${g.title}-${g.console}`);
      g.formerSlugs = [...new Set([...(g.formerSlugs || []), old, `${old}-${slugOf(g.owner || g.project)}`])];
      g.title = c.title;
    }
  }
  return n;
}

// winners.json -> monthWinner ["2026-11", ...] (newest first) on each game that won Decomp Of The Month.
export function applyWinners(games, winners) {
  const by = new Map();
  for (const w of winners?.months || []) if (w?.game && /^\d{4}-\d{2}$/.test(w.month)) by.set(String(w.game).toLowerCase(), [...(by.get(String(w.game).toLowerCase()) || []), w.month]);
  for (const g of games) { const m = by.get(String(g.id).toLowerCase()); if (m) g.monthWinner = m.sort().reverse(); }
}

// claims.json's map from this run's validated files. found: { repo: { claim, sha } }; previous: last claims.json map
// (keeps the date a claim first appeared); reverts: [{ repo, sha }] from the admin page's Revert - that exact file
// version stays out until the developer changes it.
export function buildClaims(found, previous = {}, reverts = [], now = new Date().toISOString()) {
  const off = new Set(reverts.map((r) => `${String(r.repo).toLowerCase()}@${r.sha}`)), out = {};
  for (const [repo, { claim, sha }] of Object.entries(found)) {
    const k = repo.toLowerCase(); if (off.has(`${k}@${sha}`)) continue;
    out[k] = { ...claim, sha, at: previous[k]?.sha === sha ? previous[k].at : now };
  }
  return out;
}
