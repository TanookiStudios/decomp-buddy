// Sandbox Mode ("Play Without Internet"): the game's launch is wrapped so it can't reach the internet.
//   Linux: bubblewrap with its own empty network (bwrap --unshare-net), else unshare -rn. Wine and Proton too, since
//          the wrapper sits around whatever command starts the game. In the Flatpak the wrapper runs on the real
//          system (flatpak-spawn --host), where bwrap always exists because Flatpak itself needs it.
//   macOS: the program inside the .app runs under sandbox-exec with a profile that refuses internet connections.
//   Windows: an outbound firewall block rule for the game's program (added and removed with one admin prompt each;
//            nothing to wrap at launch).
import fs from "node:fs";
import path from "node:path";

// Everything allowed except reaching another computer: local sockets (sound, graphics helpers) keep working.
export const MAC_PROFILE = "(version 1)(allow default)(deny network-outbound (remote ip))(deny network-inbound (local ip))";

// The program inside a Mac .app: Info.plist's CFBundleExecutable, else the only file in Contents/MacOS.
export function appProgram(app) {
  const dir = path.join(app, "Contents", "MacOS");
  try { const name = fs.readFileSync(path.join(app, "Contents", "Info.plist"), "utf8").match(/<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/)?.[1]; if (name && fs.existsSync(path.join(dir, name))) return path.join(dir, name); } catch {}
  try { const files = fs.readdirSync(dir); if (files.length === 1) return path.join(dir, files[0]); } catch {}
  return null;
}

// The launch spec ({ cmd, argv, opts }) wrapped to have no internet, or null when this computer can't.
// tool: which wrapper works here ("bwrap" / "unshare" on Linux, "sandbox-exec" on a Mac), from probeOffline().
export function offlineSpec(spec, { platform = process.platform, tool, exe } = {}) {
  if (!tool) return null;
  if (platform === "darwin") {
    // `open -a Game.app` hands the start to macOS, which would leave the sandbox behind: run the program itself.
    // Anything else (Wine) is wrapped as it is.
    const viaOpen = spec.cmd === "open", prog = viaOpen ? appProgram(exe) : spec.cmd;
    if (!prog) return null;
    const args = viaOpen ? (spec.argv.includes("--args") ? spec.argv.slice(spec.argv.indexOf("--args") + 1) : []) : spec.argv;
    return { cmd: "/usr/bin/sandbox-exec", argv: ["-p", MAC_PROFILE, prog, ...args], opts: { ...spec.opts, cwd: spec.opts?.cwd || path.dirname(prog) } };
  }
  if (platform !== "linux") return null;
  const wrap = tool.replace(/^host:/, "") === "bwrap" ? ["bwrap", "--dev-bind", "/", "/", "--unshare-net", "--die-with-parent", "--"] : ["unshare", "-rn", "--"];
  // Already going to the real system (Proton/Wine from the Flatpak): the wrapper goes right after flatpak-spawn's own options.
  if (spec.cmd === "flatpak-spawn") { const at = spec.argv.findIndex((a) => !a.startsWith("--")); return { ...spec, argv: [...spec.argv.slice(0, at), ...wrap, ...spec.argv.slice(at)] }; }
  if (tool.startsWith("host:")) return { cmd: "flatpak-spawn", argv: ["--host", ...(spec.opts?.cwd ? [`--directory=${spec.opts.cwd}`] : []), ...wrap, spec.cmd, ...spec.argv], opts: spec.opts };
  return { cmd: wrap[0], argv: [...wrap.slice(1), spec.cmd, ...spec.argv], opts: spec.opts };
}

// Which wrapper works on this computer, tried for real: { tool } or { tool: null, why } (the switch's reason).
// ok(cmd, argv) says whether the command ran and exited 0.
export function probeOffline({ platform = process.platform, flatpak = false, ok }) {
  if (platform === "win32") return { tool: "firewall" };
  if (platform === "darwin") return ok("/usr/bin/sandbox-exec", ["-p", MAC_PROFILE, "/usr/bin/true"]) ? { tool: "sandbox-exec" } : { tool: null, why: "This version of macOS doesn't let Decomp Buddy fence a game off from the internet." };
  if (platform !== "linux") return { tool: null, why: "Not available on this system." };
  for (const [tool, c, a] of [["bwrap", "bwrap", ["--dev-bind", "/", "/", "--unshare-net", "--", "true"]], ["unshare", "unshare", ["-rn", "--", "true"]]]) {
    if (flatpak ? ok("flatpak-spawn", ["--host", c, ...a]) : ok(c, a)) return { tool: flatpak ? `host:${tool}` : tool };
  }
  // Say which of the two it is: Ubuntu 24.04 and later ship bubblewrap but can forbid it a private network.
  const hasBwrap = flatpak ? ok("flatpak-spawn", ["--host", "bwrap", "--version"]) : ok("bwrap", ["--version"]);
  return { tool: null, why: hasBwrap
    ? "This Linux won't let Decomp Buddy fence a game off from the internet: bubblewrap is installed, but the system's security settings stop it making a private network."
    : "This Linux can't fence a game off from the internet yet: install bubblewrap (the package is called bubblewrap), then reopen Decomp Buddy." };
}

// Windows: the firewall rule's name for a game folder, and the PowerShell that adds or removes it.
export const ruleName = (folder) => `Decomp Buddy - Play Without Internet - ${String(folder).split(/[\\/]/).pop()}`.replace(/'/g, "");
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
export function firewallScript(on, { folder, exe }) {
  const name = q(ruleName(folder));
  return on ? `Remove-NetFirewallRule -DisplayName ${name} -ErrorAction SilentlyContinue; New-NetFirewallRule -DisplayName ${name} -Direction Outbound -Action Block -Program ${q(exe)} | Out-Null`
    : `Remove-NetFirewallRule -DisplayName ${name} -ErrorAction SilentlyContinue`;
}
// One admin prompt: an elevated PowerShell runs the script (base64, so no quoting survives to be misread).
export function elevatedArgs(script) {
  const b64 = Buffer.from(script, "utf16le").toString("base64");
  return ["-NoProfile", "-NonInteractive", "-Command", `$p = Start-Process powershell -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${b64}'; exit $p.ExitCode`];
}
