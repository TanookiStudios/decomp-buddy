import { test } from "node:test";
import assert from "node:assert/strict";
import { scrub, reportBody, issueUrl } from "../src/bugreport.js";

test("the player's home folder never appears, on any system", () => {
  assert.equal(scrub("open /Users/maddie/Games/z64/baserom.z64 failed", "/Users/maddie"), "open ~/Games/z64/baserom.z64 failed");
  assert.equal(scrub("C:\\Users\\Maddie\\Games\\x.exe crashed", ""), "~\\Games\\x.exe crashed");
  assert.equal(scrub("/home/deck/.local/share/x: no such file"), "~/.local/share/x: no such file");
  assert.doesNotMatch(reportBody({ title: "Zelda", tail: "Loading /Users/maddie/a.z64\nboom", home: "/Users/maddie", platform: "darwin", appVersion: "0.31.0" }), /maddie/i);
});

test("the body says what a developer needs", () => {
  const b = reportBody({ title: "Zelda 64", tag: "v1.2", platform: "linux", arch: "x64", appVersion: "0.31.0", exit: "exit code 1", tail: "a\nb\nVK_ERROR" });
  for (const want of ["Zelda 64 (v1.2)", "Linux (x64)", "exit code 1", "VK_ERROR", "Decomp Buddy 0.31.0"]) assert.ok(b.includes(want), want);
});

test("new-issue pages on GitHub, Codeberg and GitLab", () => {
  assert.match(issueUrl("https://github.com/Zelda64Recomp/Zelda64Recomp", "T", "B"), /^https:\/\/github\.com\/Zelda64Recomp\/Zelda64Recomp\/issues\/new\?title=T&body=B$/);
  assert.match(issueUrl("https://codeberg.org/a/b.git", "T", "B"), /^https:\/\/codeberg\.org\/a\/b\/issues\/new\?/);
  assert.match(issueUrl("https://gitlab.com/a/b", "T", "B"), /^https:\/\/gitlab\.com\/a\/b\/-\/issues\/new\?issue%5Btitle%5D=T/);
  assert.equal(issueUrl("https://example.com/a/b", "T", "B"), null);
  assert.equal(issueUrl("not a url", "T", "B"), null);
});

test("crash report files: every file has the player's home folder taken out", async () => {
  const { crashFiles, crashZipName } = await import("../src/bugreport.js");
  const home = "/Users/maddie";
  const files = crashFiles({ title: "Zelda", tag: "v2", target: "macos-arm64", home, versions: { "Decomp Buddy": "0.35.0" }, computer: { os: "macOS 26", gpu: "Apple M4" },
    launchLogs: [{ name: "decomp-buddy-launch.log", text: "open /Users/maddie/Games/zelda.app failed" }, { name: "decomp-buddy-launch.1.log", text: "C:\\Users\\maddie\\AppData\\x.dll missing" }],
    appLog: "line\n2026 Play: /Users/maddie/Games/Zelda/zelda.app" });
  assert.deepEqual(files.map((f) => f.name), ["about.txt", "decomp-buddy-launch.log", "decomp-buddy-launch.1.log", "decomp-buddy-log-end.txt"]);
  for (const f of files) assert.ok(!/maddie/i.test(f.text), `${f.name} still names the player: ${f.text}`);
  assert.match(files[0].text, /Game: Zelda \(v2\)/); assert.match(files[0].text, /Computer gpu: Apple M4/); assert.match(files[0].text, /Decomp Buddy: 0\.35\.0/);
  assert.match(crashZipName("Zelda: A/B", new Date("2026-11-30T10:20:00Z")), /^Crash Report - Zelda A B - 2026-11-30-10-20\.zip$/);
});

test("the bug report says which crash report file to attach, only when there is one", async () => {
  const { reportBody } = await import("../src/bugreport.js");
  const base = { title: "Zelda", platform: "darwin", appVersion: "1", tail: "boom", home: "/Users/maddie" };
  assert.match(reportBody({ ...base, attach: "Crash Report - Zelda - 2026-11-30-10-20.zip" }), /drag Crash Report - Zelda - 2026-11-30-10-20\.zip from the folder/);
  assert.doesNotMatch(reportBody(base), /Crash report/);
});
