// One-time setup of the hourly run's GitHub App, after Maddie has made it (see ~/Deliverables, "Two Sign-Ins For The
// Hourly Run"): node scripts/gh-app-setup.mjs <App ID>. Moves the private key GitHub downloaded (the newest
// *.private-key.pem in ~/Downloads) to ~/.decomp-buddy-scan/github-app.pem (owner-only), finds the app's installation,
// writes github-app.json, then proves it works: a real token and its own allowance. The key is never printed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appJwt, installationToken } from "../src/ghapp.js";

const appId = process.argv[2], dir = path.join(os.homedir(), ".decomp-buddy-scan"), keyFile = path.join(dir, "github-app.pem");
if (!/^\d+$/.test(appId || "")) { console.error("usage: node scripts/gh-app-setup.mjs <App ID (a number)>"); process.exit(1); }
if (!fs.existsSync(keyFile)) {
  const dl = path.join(os.homedir(), "Downloads"), pems = fs.readdirSync(dl).filter((f) => f.endsWith(".private-key.pem")).map((f) => path.join(dl, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!pems.length) { console.error("No *.private-key.pem in Downloads: press Generate A Private Key on the app's page first."); process.exit(1); }
  fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(pems[0], keyFile); fs.chmodSync(keyFile, 0o600); fs.rmSync(pems[0]);
  console.log(`moved the key from Downloads to ${keyFile} (only your account can read it)`);
}
const pem = fs.readFileSync(keyFile, "utf8"), H = { Authorization: `Bearer ${appJwt(appId, pem)}`, Accept: "application/vnd.github+json", "User-Agent": "decomp-buddy" };
const inst = await (await fetch("https://api.github.com/app/installations", { headers: H })).json();
if (!Array.isArray(inst)) { console.error(`GitHub didn't accept the app: ${inst.message || JSON.stringify(inst)}`); process.exit(1); }
const mine = inst.find((i) => i.account?.login?.toLowerCase() === "tanookistudios");
if (!mine) { console.error("The app isn't installed on TanookiStudios yet: press Install App on its page."); process.exit(1); }
fs.writeFileSync(path.join(dir, "github-app.json"), JSON.stringify({ appId: Number(appId), installationId: mine.id, keyFile }, null, 2));
const token = await installationToken({ appId, installationId: mine.id, pem });
const rl = await (await fetch("https://api.github.com/rate_limit", { headers: { Authorization: `Bearer ${token}`, "User-Agent": "decomp-buddy" } })).json();
const pub = await fetch("https://api.github.com/repos/HarbourMasters/Shipwright/releases/latest", { headers: { Authorization: `Bearer ${token}`, "User-Agent": "decomp-buddy" } });
console.log(`works: installation ${mine.id}, its own allowance ${rl.resources?.core?.limit}/hour (${rl.resources?.core?.remaining} left), reading a public project: ${pub.status}`);
if (!pub.ok) process.exit(1);
