// Prints a 1-hour token for the hourly run's own GitHub App (src/ghapp.js), or nothing when the app isn't set up yet
// (then scripts/daily.sh uses the TanookiStudios account token, as before). A broken setup says why on stderr.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installationToken } from "../src/ghapp.js";

const conf = path.join(os.homedir(), ".decomp-buddy-scan", "github-app.json");
if (!fs.existsSync(conf)) process.exit(0);
try {
  const c = JSON.parse(fs.readFileSync(conf, "utf8")), keyFile = String(c.keyFile || "").replace(/^~(?=\/)/, os.homedir());
  process.stdout.write(await installationToken({ appId: c.appId, installationId: c.installationId, pem: fs.readFileSync(keyFile, "utf8") }));
} catch (err) { console.error(`GitHub App not used (falling back to the account token): ${err.message}`); process.exit(0); }
