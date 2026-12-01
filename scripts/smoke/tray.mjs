// Keep Running In The Background, closed the way a person closes it (the window's close button = win.close()):
// the window must be hidden, not destroyed, with its page still loaded. Quit must still close it.
// Run hidden: DECOMP_HEADLESS=1 DECOMP_NO_LAUNCH=1 npx electron scripts/smoke/tray.mjs <throwaway profile>
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
process.on("uncaughtException", (e) => { console.log("RESULT-ERROR " + (e?.stack || e)); process.exit(4); });
setTimeout(() => { console.log("RESULT-TIMEOUT"); app.exit(3); }, 60000);
const profile = process.argv.filter((a) => !a.startsWith("--")).at(-1);
if (!profile || profile.includes("Application Support")) { console.log("RESULT-ERROR need a throwaway profile"); process.exit(4); }
fs.mkdirSync(profile, { recursive: true });
// One fake game played yesterday: the tray menu must list it under Recent Games.
const lib = path.join(profile, "fx-lib"), game = path.join(lib, "Tray Test - N64");
fs.mkdirSync(game, { recursive: true });
fs.writeFileSync(path.join(game, "decomp-buddy.json"), JSON.stringify({ decompBuddyVersion: 1, setUpAt: "2026-11-01T00:00:00Z", lastPlayed: new Date(Date.now() - 864e5).toISOString(), target: "linux", repo: "x/tray", folder: "Tray Test - N64", status: "ready", release: { tag: "v1", files: [] }, plan: { game_title: "Tray Test", console: "N64", build: { method: "release" }, game_files: [], notes: [] } }));
fs.writeFileSync(path.join(profile, "settings.json"), JSON.stringify({ runInBackground: true, legalAccepted: true, installDir: lib, transferDir: path.join(profile, "fx-xfer") }));
app.setPath("userData", profile);
process.env.DECOMP_HEADLESS = "1";
app.on("browser-window-created", (_e, win) => {
  win.webContents.once("did-finish-load", async () => {
    win.close(); await new Promise((r) => setTimeout(r, 500));
    const kept = !win.isDestroyed() && BrowserWindow.getAllWindows().length === 1;
    // A hidden window's page is paused (no CPU while in the tray), so it isn't asked anything: same page = not reloaded.
    const sameFrame = kept && !win.webContents.isDestroyed() && !win.webContents.isCrashed() && win.webContents.getURL().endsWith("index.html") && !win.isVisible();
    // Quit: the window really closes. The app's own quit is held back so this harness can print its result first.
    app.on("before-quit", (e) => e.preventDefault());
    const closed = new Promise((r) => win.once("closed", r));
    app.quitting = true; win.close(); await Promise.race([closed, new Promise((r) => setTimeout(r, 3000))]);
    const menu = (await import("../../src/main/background.js")).trayTemplate().map((x) => x.label || "-");
    const listsGame = menu[0] === "Recent Games" && menu[1] === "Tray Test";
    const out = { ok: kept && sameFrame && win.isDestroyed() && listsGame, kept, sameFrame, quitCloses: win.isDestroyed(), menu };
    console.log("RESULT " + JSON.stringify(out)); app.exit(out.ok ? 0 : 1);
  });
});
await import(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "main.js"));
