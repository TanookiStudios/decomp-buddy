// Copy To SD Card (src/sdcard.js): the removable drives plugged in, and copying a console game onto one.
import { ipcMain } from "electron";
import path from "node:path";
import { sdPlan, copyToCard, removableDrives } from "../sdcard.js";
import { freeBytes } from "../setup.js";
import { logTo } from "./core.js";

ipcMain.handle("sd:drives", async () => (await removableDrives()).map((d) => ({ ...d, free: freeBytes(d.path) })));
ipcMain.handle("sd:copy", async (e, { folder, root }) => {
  // Only a drive that's really plugged in right now: the page never names an arbitrary folder to write into.
  const drive = (await removableDrives()).find((d) => path.resolve(d.path) === path.resolve(String(root || "")));
  if (!drive) throw new Error("That SD card isn't plugged in any more - put it back in and try again.");
  const { libraryFolder, readM } = await import("./game.js");
  const f = libraryFolder(folder), m = readM(f);
  const plan = sdPlan(f, m.target, m.displayName || m.plan?.game_title || path.basename(f));
  logTo(e.sender, `--- Copy To SD Card: ${plan.items.length} file(s) → ${path.join(drive.path, plan.dir)}`);
  const r = await copyToCard(plan, drive.path, { progress: (done, total) => { if (!e.sender.isDestroyed()) e.sender.send("sd:progress", { done, total }); } });
  logTo(e.sender, `Copied ${r.copied}${r.skipped ? `, ${r.skipped} already there` : ""}.`);
  return r;
});
