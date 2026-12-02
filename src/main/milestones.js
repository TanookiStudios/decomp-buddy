// Milestones screen: stamps, this month's challenges and the year card (src/milestones.js), and saving the year
// card as a PNG (a picture of that part of the window, then a Save window).
import { app, ipcMain } from "electron";
import fs from "node:fs";
import path from "node:path";
import { earnStamps, monthChallenges, yearRecap, monthKey, STAMP_MINUTES } from "../milestones.js";
import { playTotals } from "../playtime.js";
import { listLibrary } from "./library.js";
import { loadSettings, saveSettings, state } from "./core.js";
import { today } from "./settings.js";
import { showSave } from "./picker.js";

// Installed games with what the catalog knows about them (genres when the catalog has them, features from the README).
function milestoneGames(lib) {
  const byRepo = new Map(state.catalogGames.filter((c) => c.owner).map((c) => [`${c.owner}/${c.repo}`.toLowerCase(), c]));
  return lib.filter((g) => !g.onDevice || Object.keys(g.playByDay || {}).length).map((g) => {
    const cat = byRepo.get(String(g.repo || "").toLowerCase());
    return { title: g.title, console: g.console, playByDay: g.playByDay, genres: Array.isArray(cat?.genres) ? cat.genres.map(String) : [], features: Object.keys(cat?.facts?.features || {}).filter((k) => cat.facts.features[k]) };
  });
}
// New stamps are saved at once (listLibrary calls this too), so uninstalling a game never loses one.
export function keepStamps(lib) {
  const s = loadSettings(), won = earnStamps(lib, s.stamps);
  if (won.fresh.length) { s.stamps = won.stamps; saveSettings(s); }
  return won;
}
ipcMain.handle("milestones:get", async () => {
  const games = milestoneGames(await listLibrary()), won = keepStamps(games), now = today();
  // Consoles in the library still on their way to a stamp, and how far.
  const toGo = {}; for (const g of games) if (g.console && !/^unknown$/i.test(g.console) && !won.stamps[g.console]) toGo[g.console] = (toGo[g.console] || 0) + playTotals(g.playByDay).minutes;
  return { stamps: won.stamps, fresh: won.fresh, toGo: Object.entries(toGo).sort().map(([console, minutes]) => ({ console, minutes, need: STAMP_MINUTES })), month: monthKey(now), challenges: monthChallenges(games, monthKey(now)), recap: yearRecap(games, { today: now, stamps: won.stamps }) };
});
// rect: the card's place in the page (CSS pixels at the page's zoom). The picture is what's on screen there.
ipcMain.handle("milestones:savePng", async (e, { rect, name, title = "Save Your Year Card" }) => {
  const r = Object.fromEntries(["x", "y", "width", "height"].map((k) => [k, Math.max(0, Math.round(Number(rect?.[k]) || 0))]));
  if (!r.width || !r.height) throw new Error("The card isn't on screen.");
  const png = (await e.sender.capturePage(r)).toPNG();
  const file = `${String(name || "Your Year In Decomps").replace(/[<>:"/\\|?*\x00-\x1f]/g, "").slice(0, 80)}.png`;
  const pick = await showSave(e, { title: String(title).slice(0, 60), defaultPath: path.join(app.getPath("pictures"), file), filters: [{ name: "PNG Picture", extensions: ["png"] }] });
  if (pick.canceled || !pick.filePath) return null;
  const out = /\.png$/i.test(pick.filePath) ? pick.filePath : `${pick.filePath}.png`;
  fs.writeFileSync(out, png);
  return { file: out, bytes: png.length };
});
