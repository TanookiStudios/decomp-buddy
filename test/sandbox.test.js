import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { offlineSpec, probeOffline, appProgram, firewallScript, elevatedArgs, ruleName, MAC_PROFILE } from "../src/sandbox.js";

const fakeApp = () => {
  const app = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sbx-")), "Game.app");
  fs.mkdirSync(path.join(app, "Contents", "MacOS"), { recursive: true });
  fs.writeFileSync(path.join(app, "Contents", "Info.plist"), "<dict><key>CFBundleExecutable</key>\n<string>RealGame</string></dict>");
  fs.writeFileSync(path.join(app, "Contents", "MacOS", "RealGame"), ""); fs.writeFileSync(path.join(app, "Contents", "MacOS", "helper"), "");
  return app;
};

test("Mac: the program inside the .app runs under sandbox-exec with the no-internet profile, its arguments kept", () => {
  const app = fakeApp();
  assert.equal(appProgram(app), path.join(app, "Contents", "MacOS", "RealGame"));
  const r = offlineSpec({ cmd: "open", argv: ["-W", "-a", app, "--args", "--fullscreen"], opts: {} }, { platform: "darwin", tool: "sandbox-exec", exe: app });
  assert.deepEqual(r.argv, ["-p", MAC_PROFILE, path.join(app, "Contents", "MacOS", "RealGame"), "--fullscreen"]);
  assert.equal(r.cmd, "/usr/bin/sandbox-exec");
  assert.deepEqual(offlineSpec({ cmd: "open", argv: ["-W", "-a", app], opts: {} }, { platform: "darwin", tool: "sandbox-exec", exe: app }).argv.slice(3), []);
  // Wine on a Mac: wine itself is wrapped
  const w = offlineSpec({ cmd: "/w/bin/wine", argv: ["C:\\game.exe"], opts: { env: { WINEPREFIX: "/p" } } }, { platform: "darwin", tool: "sandbox-exec", exe: "/g/game.exe" });
  assert.deepEqual(w.argv.slice(2), ["/w/bin/wine", "C:\\game.exe"]); assert.equal(w.opts.env.WINEPREFIX, "/p");
});

test("Linux: bwrap with its own network, else unshare; Flatpak goes through the real system", () => {
  const spec = { cmd: "/g/Ship", argv: ["-x"], opts: { cwd: "/g" } };
  assert.deepEqual(offlineSpec(spec, { platform: "linux", tool: "bwrap" }), { cmd: "bwrap", argv: ["--dev-bind", "/", "/", "--unshare-net", "--die-with-parent", "--", "/g/Ship", "-x"], opts: { cwd: "/g" } });
  assert.deepEqual(offlineSpec(spec, { platform: "linux", tool: "unshare" }).argv, ["-rn", "--", "/g/Ship", "-x"]);
  assert.deepEqual(offlineSpec(spec, { platform: "linux", tool: "host:bwrap" }).argv.slice(0, 4), ["--host", "--directory=/g", "bwrap", "--dev-bind"]);
  // Proton already sent to the real system by flatpak-spawn: the wrapper goes after its options, before the program
  const proton = { cmd: "flatpak-spawn", argv: ["--host", "--directory=/g", "--env=A=1", "/steam/proton", "run", "/g/x.exe"], opts: {} };
  assert.deepEqual(offlineSpec(proton, { platform: "linux", tool: "host:bwrap" }).argv, ["--host", "--directory=/g", "--env=A=1", "bwrap", "--dev-bind", "/", "/", "--unshare-net", "--die-with-parent", "--", "/steam/proton", "run", "/g/x.exe"]);
  assert.equal(offlineSpec(spec, { platform: "linux", tool: null }), null);
});

test("probeOffline tries the real wrapper and says why not", () => {
  assert.deepEqual(probeOffline({ platform: "darwin", ok: () => true }), { tool: "sandbox-exec" });
  assert.match(probeOffline({ platform: "darwin", ok: () => false }).why, /macOS/);
  assert.deepEqual(probeOffline({ platform: "linux", ok: (c) => c === "unshare" }), { tool: "unshare" });
  assert.deepEqual(probeOffline({ platform: "linux", flatpak: true, ok: (c, a) => c === "flatpak-spawn" && a[1] === "bwrap" }), { tool: "host:bwrap" });
  assert.equal(probeOffline({ platform: "linux", ok: () => false }).tool, null);
  // Ubuntu 24.04: bubblewrap is there but may not make a network; elsewhere it may simply be missing. Say which.
  assert.match(probeOffline({ platform: "linux", ok: (c, a) => c === "bwrap" && a[0] === "--version" }).why, /installed, but the system's security settings/);
  assert.match(probeOffline({ platform: "linux", ok: () => false }).why, /install bubblewrap/);
  assert.deepEqual(probeOffline({ platform: "win32", ok: () => false }), { tool: "firewall" });
});

test("Windows: one firewall rule per game, added or removed by one elevated PowerShell", () => {
  const add = firewallScript(true, { folder: "C:\\Games\\Bob's Game - N64", exe: "C:\\Games\\Bob's Game - N64\\game.exe" });
  assert.match(add, /New-NetFirewallRule -DisplayName 'Decomp Buddy - Play Without Internet - Bobs Game - N64' -Direction Outbound -Action Block -Program 'C:\\Games\\Bob''s Game - N64\\game.exe'/);
  assert.match(firewallScript(false, { folder: "C:\\G\\X" }), /^Remove-NetFirewallRule -DisplayName 'Decomp Buddy - Play Without Internet - X'/);
  assert.equal(ruleName("/a/b"), "Decomp Buddy - Play Without Internet - b");
  const a = elevatedArgs(add), b64 = a[3].match(/'-EncodedCommand','([^']+)'/)[1];
  assert.equal(Buffer.from(b64, "base64").toString("utf16le"), add);
  assert.match(a[3], /-Verb RunAs -Wait/);
});
