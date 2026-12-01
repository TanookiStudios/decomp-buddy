// Headless smoke harness: runs Decomp Buddy hidden, on its own throwaway profile (never the real
// one), evaluates a renderer script and prints RESULT <json>. Never leaves a window or dialog.
// Use scripts/smoke.sh, which checks both files exist before Electron is started.
//   scripts/smoke.sh <renderer-script.js> <profileDir>
import { app, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
process.on("uncaughtException", (e) => { console.log("RESULT-ERROR " + (e?.stack || e)); process.exit(4); });
process.on("unhandledRejection", (e) => { console.log("RESULT-ERROR " + (e?.stack || e)); process.exit(4); });
setTimeout(() => { console.log("RESULT-TIMEOUT"); app.exit(3); }, Number(process.env.SMOKE_TIMEOUT || 240000));

const [script, profile] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!script || !fs.existsSync(script) || !profile) { console.log("RESULT-ERROR usage: smoke.mjs <script> <profileDir>"); process.exit(4); }
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
process.env.DECOMP_HEADLESS = "1";
const code = fs.readFileSync(script, "utf8");
// SMOKE_NETLOG=<file>: every request the app makes, one "<ms> <url>" line each, so a smoke can prove what was (not)
// asked for and when. YouTube is answered "blocked" here: the smoke sees the request without reaching it.
if (process.env.SMOKE_NETLOG) app.whenReady().then(async () => {
  const { session } = await import("electron"); fs.writeFileSync(process.env.SMOKE_NETLOG, "");
  session.defaultSession.webRequest.onBeforeRequest((d, done) => { fs.appendFileSync(process.env.SMOKE_NETLOG, `${Date.now()} ${d.url.slice(0, 300)}\n`); done({ cancel: /youtube|ytimg|googlevideo/.test(new URL(d.url).hostname) }); });
});
// SMOKE_OPENED=<file>: every address the app hands to the system browser is written there instead of opened.
if (process.env.SMOKE_OPENED) { fs.writeFileSync(process.env.SMOKE_OPENED, ""); shell.openExternal = async (url) => fs.appendFileSync(process.env.SMOKE_OPENED, url); }
app.on("browser-window-created", (_e, win) => {
  win.webContents.on("render-process-gone", (_x, d) => { console.log("RESULT-ERROR renderer gone " + JSON.stringify(d)); app.exit(5); });
  win.webContents.once("did-finish-load", async () => {
    try {
      if (process.env.SMOKE_SEND) { const [ch, payload] = JSON.parse(process.env.SMOKE_SEND); setTimeout(() => win.webContents.send(ch, payload), 1500); }
      const r = await win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); await wait(300); ${code} })()`);
      // SMOKE_SHOT=<file.png>: a picture of the (hidden) window, for the record.
      if (process.env.SMOKE_SHOT) { const img = await win.webContents.capturePage(); fs.writeFileSync(process.env.SMOKE_SHOT, img.toPNG()); }
      console.log("RESULT " + JSON.stringify(r, null, 1));
      app.exit(r && r.ok === false ? 1 : 0);
    } catch (err) { console.log("RESULT-ERROR " + err.message); app.exit(2); }
  });
});
await import(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "main.js"));
