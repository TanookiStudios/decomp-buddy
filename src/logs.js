// Keeping logs from growing forever: the app's own log rotates at 5 MB (one old copy kept), and each game keeps its
// last five launch logs (decomp-buddy-launch.log, then .1 ... .4) so a crash report can show more than one try.
import fs from "node:fs";

export const LOG_MAX = 5 * 1024 * 1024;
export const LAUNCH_KEEP = 5;
// decomp-buddy.log -> decomp-buddy.1.log (an extension it can still be opened with).
export const numbered = (file, n) => (/\.log$/i.test(file) ? file.replace(/\.log$/i, `.${n}.log`) : `${file}.${n}`);

// Over max bytes: the log becomes decomp-buddy.1.log (replacing the older one) and a fresh one starts. True when it did.
export function rotateLog(file, { max = LOG_MAX } = {}) {
  let size; try { size = fs.statSync(file).size; } catch { return false; }
  if (size < max) return false;
  fs.renameSync(file, numbered(file, 1));
  return true;
}

// Before a game starts: the last launch log moves to .1, .1 to .2 and so on; the oldest past `keep` is dropped.
export function shiftLaunchLogs(file, keep = LAUNCH_KEEP) {
  if (!fs.existsSync(file)) return;
  fs.rmSync(numbered(file, keep - 1), { force: true });
  for (let n = keep - 2; n >= 1; n--) if (fs.existsSync(numbered(file, n))) fs.renameSync(numbered(file, n), numbered(file, n + 1));
  fs.renameSync(file, numbered(file, 1));
}
// The launch logs that exist, newest first.
export const launchLogs = (file, keep = LAUNCH_KEEP) => [file, ...Array.from({ length: keep - 1 }, (_, i) => numbered(file, i + 1))].filter((p) => fs.existsSync(p));

// The last `bytes` of a file as text: a game that printed for hours can leave a log of gigabytes.
export function tailText(file, bytes = 200_000) {
  let fd; try { fd = fs.openSync(file, "r"); } catch { return ""; }
  try {
    const size = fs.fstatSync(fd).size, n = Math.min(size, bytes), buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, size - n);
    return (size > n ? "[earlier lines left out]\n" : "") + buf.toString("utf8");
  } finally { fs.closeSync(fd); }
}
