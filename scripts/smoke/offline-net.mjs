// Play Without Internet, the real check: a tiny program that tries to reach the internet is started the way Decomp
// Buddy starts a game - once wrapped by src/sandbox.js, once not. Wrapped it must fail; plain it must succeed.
// Mac and Linux. Run by scripts/smoke/offline.sh (needs an internet connection for the plain run).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { offlineSpec, probeOffline } from "../../src/sandbox.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "db-offline-"));
const prog = path.join(dir, "Net.app", "Contents", "MacOS", "net");
fs.mkdirSync(path.dirname(prog), { recursive: true });
fs.writeFileSync(prog, "#!/bin/sh\nexec curl -sS -m 10 -o /dev/null https://example.com\n", { mode: 0o755 });
const exe = process.platform === "darwin" ? path.join(dir, "Net.app") : prog;
const ok = (c, a) => { try { execFileSync(c, a, { stdio: "ignore", timeout: 8000 }); return true; } catch { return false; } };
const { tool, why } = probeOffline({ ok });
if (!tool) { console.log(JSON.stringify({ ok: false, why })); process.exit(1); }
const plain = { cmd: prog, argv: [], opts: { cwd: dir } }; // what launchSpec gives, minus `open -a` (it would hand the start to macOS)
const wrapped = offlineSpec(process.platform === "darwin" ? { cmd: "open", argv: ["-W", "-a", exe], opts: {} } : plain, { tool, exe });
const runIt = (s) => spawnSync(s.cmd, s.argv, { ...s.opts, encoding: "utf8", timeout: 20000 });
const off = runIt(wrapped), on = runIt(plain);
fs.rmSync(dir, { recursive: true, force: true });
const out = { tool, wrapped: [wrapped.cmd, ...wrapped.argv.filter((a) => !a.startsWith("(version"))].join(" "), withoutInternet: { code: off.status, said: off.stderr.trim() }, withInternet: { code: on.status, said: on.stderr.trim() } };
out.ok = off.status !== 0 && on.status === 0;
console.log(JSON.stringify(out, null, 1));
process.exit(out.ok ? 0 : 1);
