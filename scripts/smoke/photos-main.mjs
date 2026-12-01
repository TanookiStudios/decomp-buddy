// Photo Mode Folder, the real seam: runs the app's own afterPlay (src/main/game.js) on a fake game in a throwaway
// profile, as if a play session that started at <since> just ended. Run by scripts/smoke/photos.sh.
//   npx electron scripts/smoke/photos-main.mjs <profileDir> <gameFolder> <sinceMs>
import { app } from "electron";
process.on("uncaughtException", (e) => { console.log("RESULT-ERROR " + (e?.stack || e)); app.exit(4); });
setTimeout(() => { console.log("RESULT-TIMEOUT"); app.exit(3); }, 60000);
const [profile, game, since] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!profile || !game || !since || !process.env.DECOMP_HEADLESS || !process.env.DECOMP_PICTURES_DIR) { console.log("RESULT-ERROR run it from scripts/smoke/photos.sh"); process.exit(4); }
app.setPath("userData", profile); app.dock?.hide();
// Not a top-level await: Electron is only ready once this file has finished loading.
app.whenReady().then(async () => {
  const { afterPlay } = await import("../../src/main/game.js");
  const logs = [], sender = { send: (ch, m) => logs.push(`${ch}: ${typeof m === "string" ? m : JSON.stringify(m)}`), isDestroyed: () => false };
  await afterPlay(game, sender, Number(since)).catch((e) => logs.push(`afterPlay: ${e.message}`));
  console.log("RESULT " + JSON.stringify({ logs }));
  app.exit(0);
});
