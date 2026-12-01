// Sandbox Mode ("Play Without Internet", src/sandbox.js): whether this computer can do it, and the per-game switch.
import { ipcMain } from "electron";
import { execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { probeOffline, firewallScript, elevatedArgs } from "../sandbox.js";
import { findExecutable } from "../gametools.js";

let probed = null;
// Tried once per run, the first time it's needed (a fraction of a second).
export function offlineTool() {
  probed ||= probeOffline({ flatpak: !!(process.env.FLATPAK_ID || process.env.DECOMP_FLATPAK), ok: (c, a) => { try { execFileSync(c, a, { stdio: "ignore", timeout: 8000 }); return true; } catch { return false; } } });
  return probed;
}
ipcMain.handle("offline:status", async (_e, { folder } = {}) => {
  const { libraryFolder, readM } = await import("./game.js");
  return { ...offlineTool(), platform: process.platform, on: !!folder && !!readM(libraryFolder(folder)).offline };
});
ipcMain.handle("game:offline", async (_e, { folder, on }) => {
  const { libraryFolder, readM, stamp } = await import("./game.js");
  const f = libraryFolder(folder), m = readM(f), t = offlineTool();
  if (!t.tool) throw new Error(t.why);
  // Windows: the firewall rule is the whole job, so it's added or removed now (Windows asks for permission once).
  if (process.platform === "win32") {
    const exe = findExecutable(f, m.plan?.build?.executable);
    if (on && !exe) throw new Error("Couldn't find the game's program in its folder.");
    try { await promisify(execFile)("powershell.exe", elevatedArgs(firewallScript(!!on, { folder: f, exe })), { windowsHide: true }); }
    catch { throw new Error(on ? "Windows didn't add the firewall rule (permission was refused?). The game still has internet." : "Windows didn't remove the firewall rule (permission was refused?). The game still has no internet."); }
  }
  stamp(f, { offline: on ? true : undefined });
  return { on: !!on };
});
