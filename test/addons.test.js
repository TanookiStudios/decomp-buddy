import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseManifest, safeRel, checkFiles, addonCsp, fetchAllowed, cleanHeaders, githubRepo } from "../src/addons.js";

const ok = { id: "play-log", name: "Play Log", version: "1.0.0", description: "x", author: "me", screen: { title: "Play Log" } };

test("addon.json: the sample add-on is valid, and hosts are normalized", () => {
  const m = parseManifest(fs.readFileSync("addons/play-log/addon.json", "utf8"));
  assert.equal(m.id, "play-log"); assert.equal(m.entry, "index.html"); assert.deepEqual(m.hosts, []);
  assert.deepEqual(parseManifest({ ...ok, hosts: ["https://retroachievements.org/"] }).hosts, ["https://retroachievements.org"]);
});

test("addon.json: refuses what it can't trust, with a reason", () => {
  const bad = (over, why) => assert.throws(() => parseManifest({ ...ok, ...over }), why);
  bad({ id: "Bad Id" }, /id/);
  bad({ screen: undefined }, /screen, a gamePanel/);
  assert.equal(parseManifest({ ...ok, screen: undefined, background: true }).background, true); // background only is fine
  bad({ background: "yes" }, /background/);
  bad({ entry: "../outside.html" }, /entry/);
  bad({ entry: "main.js" }, /entry/);
  bad({ hosts: ["http://example.com"] }, /https/);
  bad({ hosts: ["https://example.com/api"] }, /https/);
  bad({ hosts: ["https://user:pw@example.com"] }, /https/);
  bad({ hosts: ["https://*.com"] }, /https/); bad({ hosts: ["https://*.example.com/path"] }, /https/); bad({ hosts: ["http://*.example.com"] }, /https/);
  assert.equal(parseManifest({ ...ok, hosts: Array.from({ length: 50 }, (_, i) => `https://h${i}.example.com`) }).hosts.length, 50);
  bad({ hosts: Array.from({ length: 51 }, (_, i) => `https://h${i}.example.com`) }, /50/);
  bad({ permissions: ["files"] }, /addon\.json/); // unknown keys are refused, not ignored
  assert.throws(() => parseManifest("{nope"), /valid JSON/);
});

test("paths: only inside the add-on, no hidden files", () => {
  for (const p of ["index.html", "img/a.png", "a/b/c.js"]) assert.equal(safeRel(p), true, p);
  for (const p of ["../x.js", "a/../../x", "/etc/passwd", "C:/x.js", "a\\b.js", ".git/config", "a/.env", "", "a//b"]) assert.equal(safeRel(p), false, p);
});

test("files: web files only, a size cap, and addon.json must be there", () => {
  const f = (path, size = 10) => ({ path, size });
  assert.equal(checkFiles([f("addon.json"), f("index.html"), f("a.png")]), true);
  assert.throws(() => checkFiles([f("index.html")]), /no addon\.json/);
  assert.throws(() => checkFiles([f("addon.json"), f("tool.exe")]), /web files/);
  assert.throws(() => checkFiles([f("addon.json"), f("run.sh")]), /web files/);
  assert.throws(() => checkFiles([f("addon.json"), f("../evil.js")]), /isn't allowed/);
  assert.throws(() => checkFiles([f("addon.json"), f("big.png", 201 * 1024 * 1024)]), /200 MB/);
});

test("a Game Setup panel is a place of its own, and alone is enough", () => {
  const m = parseManifest({ ...ok, screen: undefined, gamePanel: undefined, background: undefined, setupPanel: { title: "Dump Helper" } });
  assert.deepEqual(m.setupPanel, { title: "Dump Helper" });
  assert.throws(() => parseManifest({ ...ok, screen: undefined, gamePanel: undefined, background: undefined, setupPanel: { title: "" } }));
});

test("a *.example.com entry reaches its subdomains only, in fetch and in the page's walls", () => {
  const m = parseManifest({ ...ok, hosts: ["https://*.media.example.com"] });
  assert.ok(fetchAllowed(m, "https://cdn1.media.example.com/v.mp4"));
  assert.ok(fetchAllowed(m, "https://a.b.media.example.com/x"));
  for (const no of ["https://media.example.com/x", "https://evilmedia.example.com/x", "https://cdn.media.example.com.evil.net/x", "http://cdn.media.example.com/x", "https://cdn.media.example.com:8443/x"]) assert.equal(fetchAllowed(m, no), false, no);
  assert.match(addonCsp(m), /media-src [^;]*https:\/\/\*\.media\.example\.com/);
});

test("walls: no direct internet from the page; fetch only to the named websites", () => {
  const m = parseManifest({ ...ok, hosts: ["https://retroachievements.org"] });
  const csp = addonCsp(m);
  assert.match(csp, /connect-src 'none'/); assert.match(csp, /default-src 'none'/); assert.match(csp, /frame-src 'none'/);
  assert.match(csp, /script-src dbaddon:\/\/play-log(;|$)/); // no inline scripts, no other origins
  assert.match(csp, /img-src [^;]*https:\/\/retroachievements\.org/);
  assert.equal(fetchAllowed(m, "https://retroachievements.org/API/API_GetGame.php?i=1"), true);
  for (const u of ["http://retroachievements.org/x", "https://evil.com/", "https://retroachievements.org.evil.com/", "https://a:b@retroachievements.org/", "file:///etc/passwd", "nope"]) assert.equal(fetchAllowed(m, u), false, u);
  assert.equal(fetchAllowed(parseManifest(ok), "https://example.com"), false);
});

test("fetch headers: no cookies, no pretending to be another site", () => {
  assert.deepEqual(cleanHeaders({ Accept: "application/json", Cookie: "a=1", Host: "x", Origin: "y", "Sec-Fetch-Mode": "z", "X-Api-Key": "k", "Bad Header": "v", n: 1 }), { Accept: "application/json", "X-Api-Key": "k" });
  assert.deepEqual(cleanHeaders(null), {});
});

test("GitHub links", () => {
  assert.deepEqual(githubRepo("https://github.com/someone/my-addon"), { owner: "someone", repo: "my-addon" });
  assert.deepEqual(githubRepo("github.com/someone/my-addon.git"), { owner: "someone", repo: "my-addon" });
  assert.deepEqual(githubRepo("https://github.com/someone/my-addon/tree/main"), { owner: "someone", repo: "my-addon" });
  assert.equal(githubRepo("https://gitlab.com/a/b"), null);
  assert.equal(githubRepo("/Users/me/addon.zip"), null);
});
