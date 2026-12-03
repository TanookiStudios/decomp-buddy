import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { repoKey, readRecompLauncher, readQuiver, readAny, findLaunchers, matchCatalog, launcherDirs } from "../src/importers.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "db-import-"));
const put = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x)); };

test("repoKey reads every way the launchers write a project", () => {
  assert.equal(repoKey("Zelda64Recomp/Zelda64Recomp"), "github.com/zelda64recomp/zelda64recomp");
  assert.equal(repoKey("gitlab:group/sub/project"), "gitlab.com/group/sub/project");
  assert.equal(repoKey("https://github.com/HarbourMasters/2ship2harkinian/"), "github.com/harbourmasters/2ship2harkinian");
  assert.equal(repoKey("https://gitlab.com/g/p.git"), "gitlab.com/g/p");
  assert.equal(repoKey("github:a/b"), "github.com/a/b");
  assert.equal(repoKey("g/p", { provider: "gitlab", host: "gitlab.example.org" }), "gitlab.example.org/g/p");
  assert.equal(repoKey("sourceforge:thing"), null);
  assert.equal(repoKey("justaname"), null);
  assert.equal(repoKey(null), null);
});

test("RecompLauncher: games, play time by day, favorites, hidden and renames", () => {
  const d = tmp(), start = Date.UTC(2026, 10, 30, 12) / 1000;
  put(path.join(d, "library.json"), { format: 4, installed: {
    zelda64recomp: { id: "zelda64recomp", name: "Zelda 64: Recompiled", repo: "Zelda64Recomp/Zelda64Recomp", tag: "v1.2.0", path: "C:\\Recomp Library\\zelda64recomp", exe: "bin\\Zelda64Recompiled.exe",
      played_secs: 7260, last_played: start + 7260, sessions: [[start, 7260], ["bad"]], args: " --fullscreen " },
    other: { id: "other", repo: "gitlab:g/p", path: "/games/other" } },
    settings: { ui: { favs: ["zelda64recomp"], hidden: ["other"], names: { other: "My Other" }, sgdb_key: "never-read" } } });
  const [z, o] = readRecompLauncher(d);
  assert.equal(z.repo, "github.com/zelda64recomp/zelda64recomp");
  assert.equal(z.exe, "Zelda64Recompiled.exe"); // a Windows path keeps only the program's name
  assert.equal(z.playMinutes, 121);
  assert.equal(Object.values(z.playByDay).reduce((a, b) => a + b, 0), 121);
  assert.equal(z.lastPlayed, new Date((start + 7260) * 1000).toISOString());
  assert.equal(z.favorite, true); assert.equal(z.launchArgs, "--fullscreen"); assert.equal(z.tag, "v1.2.0");
  assert.equal(o.hidden, true); assert.equal(o.displayName, "My Other"); assert.equal(o.repo, "gitlab.com/g/p");
  assert.ok(!JSON.stringify([z, o]).includes("never-read"), "settings secrets never come along");
});

test("Quiver 4: installed shelf items only, custom repos, the apps folder, version file, args after %command%", () => {
  const d = tmp(), apps = path.join(d, "MyApps");
  put(path.join(d, "apps-folder.json"), { path: apps });
  put(path.join(d, "library.json"), [
    { id: "k1", slug: "sm64-port", addedAt: 1 },
    { id: "github:Owner/Repo", custom: { provider: "github", repository: "Owner/Repo", name: "Custom" }, overrides: { name: "Renamed", tags: ["Couch", 5] } },
    { id: "gone", slug: "gone", removed: true },
    { id: "notinstalled", slug: "x" },
  ]);
  put(path.join(d, "installs.json"), {
    k1: { folder: "sm64-port", executables: ["sm64*.exe"], playTime: 5400, lastPlayed: 1764700000000, launch: { command: "gamemoderun %command% --skip-intro" } },
    "github:Owner/Repo": { dir: "/elsewhere/custom", version: "v2", launch: { executable: "Custom.exe" } },
    gone: { folder: "gone" },
  });
  put(path.join(d, "catalog.json"), { k1: { name: "Super Mario 64", slug: "sm64-port" } });
  put(path.join(apps, "sm64-port", ".quiver-version"), "v1.0.3\n");
  const [a, b, ...rest] = readQuiver(d);
  assert.equal(rest.length, 0, "removed and not-installed items are left out");
  assert.equal(a.folder, path.join(apps, "sm64-port")); assert.equal(a.tag, "v1.0.3"); assert.equal(a.repo, null); assert.equal(a.slug, "sm64-port");
  assert.equal(a.exe, null, "a wildcard pattern isn't a program name"); assert.equal(a.launchArgs, "--skip-intro"); assert.equal(a.playMinutes, 90); assert.equal(a.name, "Super Mario 64");
  assert.equal(b.repo, "github.com/owner/repo"); assert.equal(b.folder, "/elsewhere/custom"); assert.equal(b.exe, "Custom.exe"); assert.equal(b.displayName, "Renamed"); assert.deepEqual(b.tags, ["Couch"]);
});

test("Quiver 3: PascalCase apps.json with a byte-order mark, version.txt, 0.0.0 means unknown", () => {
  const d = tmp();
  put(path.join(d, "apps.json"), "\uFEFF" + JSON.stringify([{ Name: "Thing", Repository: "o/r", RepositorySource: "GitHub", FolderName: "thing" }, { Name: "Lab", Repository: "g/p", RepositorySource: "GitLab", InstallPath: path.join(d, "lab") }]));
  put(path.join(d, "Apps", "thing", "version.txt"), "1.4");
  put(path.join(d, "lab", "version.txt"), "0.0.0");
  const [t, l] = readQuiver(d);
  assert.equal(t.folder, path.join(d, "Apps", "thing")); assert.equal(t.tag, "1.4"); assert.equal(t.repo, "github.com/o/r");
  assert.equal(l.repo, "gitlab.com/g/p"); assert.equal(l.tag, null);
});

test("readAny tells the launchers apart, including a portable copy's data folder; junk is nobody's", () => {
  const rl = tmp(); put(path.join(rl, "data", "library.json"), { format: 4, installed: { a: { repo: "o/r", path: "/x" } } });
  assert.equal(readAny(rl).launcher, "RecompLauncher");
  const q = tmp(); put(path.join(q, "library.json"), []); put(path.join(q, "installs.json"), {});
  assert.equal(readAny(q).launcher, "Quiver Launcher");
  const junk = tmp(); put(path.join(junk, "library.json"), "{not json");
  assert.equal(readAny(junk), null);
});

test("findLaunchers looks in each computer's usual place and skips launchers with no games", () => {
  const home = tmp();
  put(path.join(home, "Library", "Application Support", "com.recomplauncher.app", "library.json"), { format: 4, installed: { a: { repo: "o/r", path: "/x" } } });
  put(path.join(home, "Library", "Application Support", "com.quiverlauncher.app", "library.json"), []);
  put(path.join(home, "Library", "Application Support", "com.quiverlauncher.app", "installs.json"), {});
  const f = findLaunchers({ platform: "darwin", home, env: {} });
  assert.deepEqual(f.map((x) => [x.key, x.games.length]), [["recomplauncher", 1]]);
  assert.ok(launcherDirs({ platform: "win32", home: "C:\\Users\\m", env: { APPDATA: "C:\\R", LOCALAPPDATA: "C:\\L" } }).quiver.some((p) => p.includes("QuiverLauncher")));
  assert.ok(launcherDirs({ platform: "linux", home: "/h", env: {} }).recomplauncher.some((p) => p.includes(".var/app/com.recomplauncher.RecompLauncher")));
});

test("matchCatalog matches by project, and picks the right game of a collection by name", () => {
  const cat = [
    { id: "1", title: "Banjo-Kazooie", repoUrl: "https://github.com/x/collection" },
    { id: "2", title: "Banjo-Tooie", repoUrl: "https://github.com/x/collection" },
    { id: "3", title: "Solo", repoUrl: "https://gitlab.com/g/p" },
  ];
  assert.equal(matchCatalog({ repo: "github.com/x/collection", name: "Banjo Tooie Recompiled" }, cat).id, "2");
  assert.equal(matchCatalog({ repo: "gitlab.com/g/p", name: "?" }, cat).id, "3");
  assert.equal(matchCatalog({ repo: "github.com/no/such", name: "?" }, cat), null);
  assert.equal(matchCatalog({ repo: null, name: "Solo" }, cat), null);
});
