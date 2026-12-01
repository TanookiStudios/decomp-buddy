// Copy To SD Card: a console game Decomp Buddy already set up, copied onto a handheld's SD card in the folders that
// console expects (CONSOLES[...].sdLayout in src/targets.js). Only files already in the game's folder are copied;
// nothing is downloaded.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CONSOLES, TARGETS } from "./targets.js";
import { freeBytes } from "./setup.js";

// Decomp Buddy's own files stay behind (the how-to text goes along: it's the player's instructions).
const OURS = /^(decomp-buddy\.json|decomp-buddy-launch\.log|install\.html|artwork\.(png|jpg)|folder\.ico|\.DS_Store)$/i;
// A folder name an SD card (FAT32 / exFAT) accepts.
const cardName = (s) => String(s).replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 60) || "Game";

function filesUnder(dir, rel = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (!rel && OURS.test(e.name)) continue;
    if (e.isDirectory()) out.push(...filesUnder(dir, r)); else if (e.isFile()) out.push(r);
  }
  return out;
}

// What goes where: [{ from, to }] (to is relative to the card's top), and the bytes it needs. A game whose folder
// already starts with the console's own top folder (a release zipped as an SD card, "switch/..."), goes over as it is.
export function sdPlan(folder, target, title) {
  const lay = CONSOLES[target]?.sdLayout;
  if (!lay) throw new Error(`${TARGETS[target]?.label || "That console"} games don't go on an SD card - the steps file in the game's folder says how to copy it over.`);
  const files = filesUnder(folder), top = lay.dir.split("/")[0];
  const prelaid = top !== "{name}" && fs.readdirSync(folder).some((n) => n.toLowerCase() === top.toLowerCase() && fs.statSync(path.join(folder, n)).isDirectory());
  const dir = lay.dir.replace("{name}", cardName(title));
  const items = files.map((f) => {
    const ext = path.extname(f).slice(1).toLowerCase();
    const to = prelaid && f.split(path.sep)[0].toLowerCase() === top.toLowerCase() ? f
      : lay.ext?.[ext] ? path.join(lay.ext[ext], path.basename(f))
      : path.join(dir, f);
    return { from: path.join(folder, f), to };
  });
  return { dir, items, bytes: items.reduce((n, x) => n + fs.statSync(x.from).size, 0) };
}

// Copy it over, after checking there's room. Files already on the card with the same size are skipped (a second copy
// after an interrupted one only does the rest). progress(done, total) after each file.
export async function copyToCard(plan, root, { free = freeBytes, progress = () => {} } = {}) {
  if (!fs.existsSync(root)) throw new Error("That SD card isn't there any more - put it back in and try again.");
  const room = free(root);
  if (room !== null && room < plan.bytes) throw new Error(`Not enough room on the card: it needs ${(plan.bytes / 1e6).toFixed(0)} MB and has ${(room / 1e6).toFixed(0)} MB free.`);
  let done = 0, skipped = 0;
  for (const it of plan.items) {
    const dest = path.join(root, it.to);
    if (!path.resolve(dest).startsWith(path.resolve(root) + path.sep)) throw new Error(`Refusing to write outside the card: ${it.to}`);
    const size = fs.statSync(it.from).size;
    if (fs.existsSync(dest) && fs.statSync(dest).size === size) skipped++;
    else { fs.mkdirSync(path.dirname(dest), { recursive: true }); await fs.promises.copyFile(it.from, dest); } // async: a big game mustn't freeze the window
    progress(++done, plan.items.length);
  }
  return { copied: done - skipped, skipped, dest: path.join(root, plan.dir) };
}

// The removable drives plugged in now: [{ path, label }]. DECOMP_SD_ROOTS (folders, separated by the system's path
// separator) stands in for them in the test harness.
export async function removableDrives({ platform = process.platform, env = process.env, run = promisify(execFile) } = {}) {
  if (env.DECOMP_SD_ROOTS) return env.DECOMP_SD_ROOTS.split(path.delimiter).filter(Boolean).map((p) => ({ path: p, label: path.basename(p) }));
  const ok = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  if (platform === "win32") {
    try {
      const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' | Select-Object DeviceID,VolumeName | ConvertTo-Json -Compress"], { windowsHide: true, timeout: 15000 });
      return [JSON.parse(stdout || "[]")].flat().filter((d) => d?.DeviceID).map((d) => ({ path: `${d.DeviceID}\\`, label: d.VolumeName ? `${d.VolumeName} (${d.DeviceID})` : d.DeviceID }));
    } catch { return []; }
  }
  if (platform === "darwin") {
    const out = [];
    for (const n of (() => { try { return fs.readdirSync("/Volumes"); } catch { return []; } })()) {
      const p = path.join("/Volumes", n);
      if (!ok(p) || fs.realpathSync(p) === "/") continue;
      // Only what macOS calls ejectable (cards, USB sticks), not a second internal disk or a disk image of the system.
      const info = await run("diskutil", ["info", p]).then((r) => r.stdout, () => "");
      if (/^\s*(Ejectable|Removable Media):\s*(Yes|Removable)/mi.test(info)) out.push({ path: p, label: n });
    }
    return out;
  }
  // Linux: what's mounted under /media or /run/media (the Steam Deck's card is /run/media/deck/<name> or /run/media/mmcblk0p1).
  let mounts = ""; try { mounts = fs.readFileSync("/proc/mounts", "utf8"); } catch {}
  return [...new Set(mounts.split("\n").map((l) => l.split(" ")[1]?.replace(/\\040/g, " ")).filter((p) => p && /^\/(run\/)?media\//.test(p) && ok(p)))].map((p) => ({ path: p, label: path.basename(p) }));
}
