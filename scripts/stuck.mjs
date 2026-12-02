// Stuck Alarm (2 Dec 2026), run by `daily.sh publish`: writes <site>/public/decomp-buddy/stuck.json (the Developer Desk
// and decompbuddy.com/status read it) and keeps ~/.decomp-buddy-scan/stage-since.json. The email to Maddie about newly
// stuck games is sent by tanookistudios.com/api/decomp-stuck-alert after the deploy.
//   node scripts/stuck.mjs --site ~/Documents/GitHub/TanookiStudios-Site
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stuckItems } from "../src/stuck.js";

const site = process.argv[process.argv.indexOf("--site") + 1] || path.join(os.homedir(), "Documents/GitHub/TanookiStudios-Site");
const dir = path.join(site, "public", "decomp-buddy"), sinceFile = path.join(os.homedir(), ".decomp-buddy-scan", "stage-since.json");
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const { since, items } = stuckItems(read(path.join(dir, "status.json"), { games: [] }), read(sinceFile, {}), read(path.join(dir, "plans.json"), { plans: {} }).plans);
fs.writeFileSync(sinceFile, JSON.stringify(since));
fs.writeFileSync(path.join(dir, "stuck.json"), JSON.stringify({ checkedAt: new Date().toISOString().slice(0, 16).replace("T", " "), items }));
console.log(`stuck: ${items.length} game(s) waiting 3 days or more${items.length ? ` - longest: ${items[0].title} (${items[0].days} days at ${items[0].stage})` : ""}`);
