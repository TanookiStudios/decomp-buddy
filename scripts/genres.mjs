#!/usr/bin/env node
// Genre Tags (src/genres.js): one or two genres per game, from a fixed list, cached in genres.json next to the catalog.
// Only games not in the cache are asked about, so a daily run costs nothing unless new games arrived.
//   ANTHROPIC_API_KEY=… node scripts/genres.mjs [--site DIR] [--limit N] [--all] [--dry-run]
//       asks claude-haiku-5-5 in batches; --dry-run writes nothing and prints the counts and 20 samples to read first
//   node scripts/genres.mjs prep [--site DIR] [--all]
//       no key? writes ~/.decomp-buddy-genres/pending.json + RULES.md for helper agents to answer
//   node scripts/genres.mjs --from answers.json [--site DIR] [--dry-run]
//       takes those answers ({ "<key>": ["Racing"] }); every key must be one from pending.json / the catalog
// Hand corrections: genres-fixed.json next to genres.json, same shape; they always win (src/genres.js genresFor).
// The catalog picks genres up on its next build (node scripts/build-catalog.mjs).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { GENRES, genreKey, cleanGenres, genresFor } from "../src/genres.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const has = (k) => process.argv.includes(k);
const site = arg("--site") || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const DATA = path.join(site, "public", "decomp-buddy"), FILE = path.join(DATA, "genres.json"), FIXED = path.join(DATA, "genres-fixed.json");
const DIR = path.join(os.homedir(), ".decomp-buddy-genres"), dry = has("--dry-run");
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

const catalog = read(path.join(DATA, "catalog.json"), null);
if (!catalog?.games) { console.log(`genres: no catalog at ${DATA}/catalog.json`); process.exit(2); }
const doc = read(FILE, { genres: {} }), cache = { ...doc.genres }, fixed = read(FIXED, {});
// One entry per game (every port of it shares the key); the first description found helps the model tell games apart.
const games = new Map();
for (const g of catalog.games) { const k = genreKey(g.title, g.console); if (!games.has(k)) games.set(k, { key: k, title: g.title.replace(/\s*\(.*\)$/, ""), console: g.console, about: (g.description || "").slice(0, 160) }); }
const pending = [...games.values()].filter((g) => has("--all") || !Object.hasOwn(cache, g.key) && !Object.hasOwn(fixed, g.key));

function report(before) {
  const tally = Object.fromEntries([...GENRES, "No Genre"].map((x) => [x, 0])), newKeys = Object.keys(cache).filter((k) => games.has(k) && JSON.stringify(cache[k]) !== JSON.stringify(before[k]));
  let tagged = 0;
  for (const g of games.values()) { const v = genresFor(g.title, g.console, cache, fixed); if (!v) continue; tagged++; if (!v.length) tally["No Genre"]++; for (const x of v) tally[x]++; }
  console.log(`genres: ${tagged} of ${games.size} games have an answer (${newKeys.length} new or changed this run)`);
  console.log(Object.entries(tally).filter(([, n]) => n).map(([k, n]) => `  ${k}: ${n}`).join("\n"));
  const sample = newKeys.length ? newKeys : Object.keys(cache).filter((k) => games.has(k));
  for (let i = sample.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sample[i], sample[j]] = [sample[j], sample[i]]; }
  console.log(`20 samples${newKeys.length ? " from this run" : ""}:`);
  for (const k of sample.slice(0, 20)) { const g = games.get(k); console.log(`  ${g.title} (${g.console}) -> ${genresFor(g.title, g.console, cache, fixed).join(", ") || "No Genre"}`); }
}
function save() {
  if (dry) { console.log("--dry-run: genres.json not written"); return; }
  const t = `${FILE}.tmp`; fs.writeFileSync(t, JSON.stringify({ updatedAt: new Date().toISOString(), list: GENRES, genres: cache })); fs.renameSync(t, FILE);
  console.log(`genres: wrote ${FILE}`);
}

if (process.argv[2] === "prep") {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, "pending.json"), JSON.stringify(pending, null, 1));
  fs.writeFileSync(path.join(DIR, "RULES.md"), `# Genre answers\nFor each game in pending.json, pick one or two genres from exactly this list, or [] when you can't tell:\n${GENRES.map((g) => `- ${g}`).join("\n")}\n\nAnswer from what you know about the original game (title + console), not the port. Two genres only when both clearly fit.\nWrite answers.json: { "<key from pending.json>": ["Platformer"], ... } - keys copied exactly.\nThen: node scripts/genres.mjs --from answers.json --dry-run (read the samples), then without --dry-run.\n`);
  console.log(`genres prep: ${pending.length} game(s) to answer -> ${path.join(DIR, "pending.json")} (rules in RULES.md)`);
} else if (arg("--from")) {
  const answers = read(arg("--from"), null); if (!answers || typeof answers !== "object") { console.log(`--from: can't read ${arg("--from")}`); process.exit(2); }
  const before = { ...cache }, bad = [];
  for (const [k, v] of Object.entries(answers)) { if (!games.has(k)) { bad.push(k); continue; } cache[k] = cleanGenres(v); }
  if (bad.length) console.log(`${bad.length} answer(s) for keys not in the catalog, skipped: ${bad.slice(0, 10).join("; ")}`);
  report(before); save();
} else if (!process.argv[2] || process.argv[2].startsWith("--")) {
  if (!process.env.ANTHROPIC_API_KEY) { console.log("genres: no ANTHROPIC_API_KEY. Use `prep` and `--from <answers.json>` instead."); process.exit(2); }
  const { resolveProvider } = await import("../src/providers.js"), { askStructured } = await import("../src/plan.js");
  const provider = resolveProvider("claude", { model: process.env.DECOMP_MODEL || "claude-haiku-5-5" });
  const todo = pending.slice(0, Number(arg("--limit")) || pending.length), before = { ...cache }, PER = 60;
  const SYSTEM = `You sort classic video games into genres. For each numbered game (title and original console), answer with one or two genres from exactly this list: ${GENRES.join(", ")}. Use two only when both clearly fit. If you don't know the game, answer an empty list. Judge the original game, not its PC port.`;
  const Schema = z.object({ answers: z.array(z.object({ n: z.number().int(), genres: z.array(z.string()) })) });
  for (let i = 0; i < todo.length; i += PER) {
    const batch = todo.slice(i, i + PER);
    try {
      const r = await askStructured(provider, { system: SYSTEM, user: batch.map((g, j) => `${j + 1}. ${g.title} (${g.console})${g.about ? ` - ${g.about}` : ""}`).join("\n"), schema: Schema, name: "genres", maxTokens: 8000 });
      for (const a of r.answers) { const g = batch[a.n - 1]; if (g) cache[g.key] = cleanGenres(a.genres); }
    } catch (err) { console.log(`batch ${i / PER + 1} failed (${err.message}); those games stay unasked and are tried next run`); }
    process.stdout.write(`${Math.min(i + PER, todo.length)}/${todo.length}\r`);
    if (!dry && i % (PER * 10) === 0) save(); // a long first run keeps what it has if stopped
  }
  report(before); save();
} else { console.log("usage: node scripts/genres.mjs [prep | --from answers.json] [--site DIR] [--limit N] [--all] [--dry-run]"); process.exit(2); }
