// ROG Ally And Legion Go Mode: a Windows handheld is told apart by its BIOS model name, so the first run there can
// start in Big Picture Mode with bigger text. ASUS puts the name in SystemProductName ("ROG Ally RC71L_RC71L");
// Lenovo puts a machine-type code there ("83E1") and the name in SystemVersion ("Legion Go 8APU1"), so all three
// BIOS fields are read together.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseRegQuery } from "./winruntimes.js";

const HANDHELDS = [
  ["ROG Ally X", /ROG Ally X|RC72L/i],
  ["ROG Ally", /ROG (Xbox )?Ally|RC71L|RC73[XY]/i],
  ["Legion Go S", /Legion Go S|\b83(L3|N6|Q2|Q3)\b/i],
  ["Legion Go", /Legion Go|\b83(E1|N0|N1)\b/i],
  ["MSI Claw", /\bClaw\b/i],
];
// The handheld a model string names, or null for anything else.
export const handheldOf = (model) => HANDHELDS.find(([, re]) => re.test(String(model || "")))?.[0] || null;

// The model string on this Windows PC ("" anywhere else, or when Windows won't say). DECOMP_HANDHELD_MODEL stands in
// for the real one in the test harness.
export async function readModel({ platform = process.platform, env = process.env, run = promisify(execFile) } = {}) {
  if (env.DECOMP_HANDHELD_MODEL !== undefined) return env.DECOMP_HANDHELD_MODEL;
  if (platform !== "win32") return "";
  try {
    const v = parseRegQuery((await run("reg", ["query", "HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS"], { windowsHide: true, timeout: 5000 })).stdout);
    return [v.SystemFamily, v.SystemProductName, v.SystemVersion].filter(Boolean).join(" ");
  } catch { return ""; }
}
