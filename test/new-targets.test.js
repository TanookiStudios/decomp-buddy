// The install targets added 30 Nov 2026: iPhone/iPad and Vision Pro (.ipa, sideloaded), Pico headsets (.apk over
// adb), PSVR, PS5, PS1, N64, GBA, PortMaster handhelds, 3DO, Atari ST, UEFI, Commander X16, NumWorks - and browser ports.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { consoleOfAsset, consoleNamedIn, assetMismatch, TARGETS, CONSOLES, PLATFORM_OF_TARGET, an } from "../src/targets.js";
import { platformsOfAsset, findsToGames } from "../src/sources/finds.js";
import { classifyProps } from "../src/adb.js";
import { TARGET_OF_PLATFORM } from "../src/plans.js";
import { setupGame } from "../src/setup.js";
import { Plan } from "../src/plan.js";

test("a console-only file type settles the new targets", () => {
  const cases = { "OpenLara.gba": "gba", "Celeste64-n64.z64": "n64", "game.v64": "n64", "nwagyu.nwa": "numworks", "BOOTX64.EFI": "uefi", "OpenTyrian.msa": "atarist", "Game.st": "atarist",
    "2s2h-iOS.ipa": "ios", "OpenTTD.ipa": "ios", "Game-visionOS.ipa": "visionpro", "Game_xrOS.ipa": "visionpro" };
  for (const [name, want] of Object.entries(cases)) assert.equal(consoleOfAsset(name), want, name);
  // Shared or ambiguous file types prove nothing: a PS1 .bin/.cue/.exe, a PS5 .elf or .pkg, a PortMaster .zip.
  for (const name of ["game.bin", "game.cue", "game.chd", "Game-PS5.elf", "Game-PS5.pkg", "Game.PortMaster.zip", "readme.1st", "Game.prg"]) assert.equal(consoleOfAsset(name), null, name);
});

test("names are only hints, and they don't steal from each other or from computer builds", () => {
  const hints = { "Game-PS1.zip": "ps1", "Game-PSX-v1.zip": "ps1", "Game-PS2.zip": "ps2", "Game-PS5-etaHEN.zip": "ps5", "Game-PSVR.pkg": "psvr", "Game-PS4.pkg": "ps4",
    "Game.PortMaster.zip": "portmaster", "game-miyoo-mini.zip": "portmaster", "Game-3DO.iso": "3do", "Game-AtariST.zip": "atarist", "Game-x16.zip": "x16", "Game-Commander-X16.zip": "x16",
    "Game-iPhone.zip": "ios", "Game-N64.zip": "n64", "Game-uefi.zip": "uefi" };
  for (const [name, want] of Object.entries(hints)) assert.equal(consoleNamedIn(name), want, name);
  // A PowerShell script isn't a PS1 game; bios isn't iOS; a recomp of an N64 game is still a Windows download.
  for (const name of ["install.ps1", "setup-windows.ps1", "scph1001-bios.zip", "sm64-windows.zip", "Zelda64Recompiled-1.2.0-Windows.zip", "Game-x64.zip", "Game-v164.zip"]) assert.equal(consoleNamedIn(name), null, name);
  for (const name of ["sm64-windows.zip", "SM64-N64-Recomp-windows.zip", "Zelda64Recompiled-1.2.0-Windows.zip", "Game-PS1-Recomp-win64.zip"]) {
    assert.deepEqual(platformsOfAsset(name), ["Windows"], name);
    assert.equal(assetMismatch(name, "windows"), null, name);
  }
});

test("each new target takes its own files and refuses the others", () => {
  assert.equal(assetMismatch("2s2h-iOS.ipa", "ios"), null);
  assert.equal(assetMismatch("Game-visionOS.ipa", "ios"), "an Apple Vision Pro build");
  assert.equal(assetMismatch("2s2h-iOS.ipa", "visionpro"), "an iPhone Or iPad build");
  assert.equal(assetMismatch("Game-macOS.dmg", "ios"), "not an .ipa (Apple devices only sideload an .ipa)");
  assert.equal(assetMismatch("CaveStory-win64.zip", "visionpro"), "not an .ipa (Apple devices only sideload an .ipa)");
  assert.equal(assetMismatch("UnleashedRecomp.nro", "ios"), "a Nintendo Switch build");
  assert.equal(assetMismatch("2s2h-iOS.ipa", "macos-arm64"), "an iPhone Or iPad build");
  assert.equal(assetMismatch("OpenLara.gba", "gba"), null);
  assert.equal(assetMismatch("OpenLara.nds", "gba"), "a Nintendo DS build");
  assert.equal(assetMismatch("Celeste64-n64.z64", "windows"), "a Nintendo 64 build");
  assert.equal(assetMismatch("Game.PortMaster.zip", "portmaster"), null);
  assert.equal(assetMismatch("Game.PortMaster.zip", "switch"), "a Retro Handheld (PortMaster) build");
  assert.equal(assetMismatch("Game-PS5.elf", "ps5"), null);
  assert.equal(assetMismatch("Game-PS4.pkg", "ps5"), "a PlayStation 4 build");
  assert.equal(assetMismatch("Game-PS2.zip", "ps1"), "a PlayStation 2 build");
  assert.equal(assetMismatch("BOOTX64.EFI", "uefi"), null);
  assert.equal(assetMismatch("BOOTX64.EFI", "linux"), "a UEFI (Boots From USB) build");
  assert.equal(assetMismatch("Game-setup.exe", "numworks"), "a computer or phone build");
  assert.equal(an("UEFI"), "a UEFI"); assert.equal(an("iPhone"), "an iPhone"); assert.equal(an("Xbox"), "an Xbox"); assert.equal(an("Nintendo 64"), "a Nintendo 64");
});

test("platforms a release file stands for: iOS, Vision Pro, Pico, the new consoles, and PS5/PSVR .pkg isn't a Mac file", () => {
  const cases = { "2s2h-iOS.ipa": ["iOS"], "Game-visionOS.ipa": ["Vision Pro"], "OpenLara.gba": ["GBA"], "Celeste64-n64.z64": ["N64"], "nwagyu.nwa": ["NumWorks"], "BOOTX64.EFI": ["UEFI"],
    "game-pico.apk": ["Pico"], "Game-Pico4-OpenXR.apk": ["Pico"], "game-quest.apk": ["Meta Quest"], "game-openxr.apk": ["Meta Quest"], "game.apk": ["Android"],
    "Game-PS5.pkg": [], "Game-PSVR.pkg": [], "Game-mac.pkg": ["macOS"] };
  for (const [name, want] of Object.entries(cases)) assert.deepEqual(platformsOfAsset(name), want, name);
});

test("Pico headsets: a device target like the Quest, found by adb, and each refuses the other's build", () => {
  assert.equal(TARGETS.pico.kind, "device"); assert.equal(PLATFORM_OF_TARGET.pico, "Pico"); assert.deepEqual(TARGET_OF_PLATFORM.Pico, ["pico"]);
  assert.equal(classifyProps("Pico\nA8110\narm64-v8a").kind, "pico");
  assert.equal(classifyProps("PICO\nPICO 4 Ultra\narm64-v8a").kind, "pico");
  assert.equal(classifyProps("samsung\nSM-A546B\narm64-v8a").kind, "android");
  assert.equal(classifyProps("Oculus\nQuest 3\narm64-v8a").kind, "quest");
  assert.equal(assetMismatch("game-pico.apk", "pico"), null);
  assert.equal(assetMismatch("game-openxr.apk", "pico"), null);
  assert.equal(assetMismatch("game-quest.apk", "pico"), "a Meta Quest build");
  assert.equal(assetMismatch("game-pico.apk", "quest"), "a Pico build");
  assert.equal(assetMismatch("game-pico.apk", "android"), "a VR headset build");
  assert.equal(assetMismatch("game-windows.zip", "pico"), "a computer build (a device needs an .apk)");
});

test("every new console row is complete: a from-zero how, a plan target, and an SD layout only where a card is used", () => {
  for (const id of ["ios", "visionpro", "psvr", "ps5", "ps1", "n64", "gba", "portmaster", "3do", "atarist", "uefi", "x16", "numworks"]) {
    const c = CONSOLES[id]; assert.ok(c && c.label && c.platform && c.how.length > 20, id);
    assert.deepEqual(TARGET_OF_PLATFORM[c.platform], [id], id); assert.equal(TARGETS[id].kind, "console", id);
  }
  assert.equal(CONSOLES.portmaster.sdLayout.dir, "ports/{name}");
  assert.ok(CONSOLES.ios.steps.some((s) => /AltStore/.test(s)) && CONSOLES.ios.steps.some((s) => /SideStore/.test(s)));
  assert.ok(CONSOLES.visionpro.steps.length >= 3);
});

test("a browser port's address reaches the catalog only when it's https", () => {
  const [a, b] = findsToGames({ games: [{ repo: "x/web", title: "Web", platforms: ["Browser"], playUrl: "https://x.github.io/web/" }, { repo: "x/bad", title: "Bad", playUrl: "javascript:alert(1)" }] });
  assert.equal(a.playUrl, "https://x.github.io/web/"); assert.equal("playUrl" in b, false);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "db-newtargets-"));
const planFor = (asset, steps = []) => Plan.parse({ game_title: "Cave Story", console: "PC", build: { method: "release", release_asset: asset, release_tag: "v1", build_steps: steps, required_tools: [], executable: null, package_id: null },
  game_files: [], first_run: [], notes: [], confidence: "high", unsure: [], artwork_url: null, mods_method: "none", mods_folder: null, mods_formats: [], mods_notes: "" });
async function served(fn) {
  const server = http.createServer((_q, r) => { r.writeHead(200, { "content-length": 4 }); r.end("FILE"); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}

test("an iPhone game: the .ipa is downloaded and kept as it is, with the sideloading steps beside it", () => served(async (base) => {
  const out = tmp();
  const ctx = { fullName: "x/cave", url: "https://github.com/x/cave", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [{ name: "CaveStory-iOS.ipa", size: 4, url: `${base}/a.ipa` }, { name: "CaveStory-win64.zip", size: 4, url: `${base}/b.zip` }] }] };
  const m = await setupGame({ plan: planFor("CaveStory-iOS.ipa"), ctx, outDir: out, target: "ios" });
  const dir = path.join(out, m.folder);
  assert.equal(m.status, "console");
  assert.equal(fs.readFileSync(path.join(dir, "CaveStory-iOS.ipa"), "utf8"), "FILE");
  const howTo = fs.readFileSync(path.join(dir, "HOW TO PUT IT ON YOUR IPHONE OR IPAD.txt"), "utf8");
  assert.match(howTo, /AltStore/); assert.match(howTo, /SideStore/); assert.match(howTo, /step by step:\n1\. /);
  assert.doesNotMatch(howTo, /doesn't spell out/);
  // A computer build named as the iPhone download is refused, not installed.
  const wrong = planFor("CaveStory-win64.zip"); wrong.game_title = "Wrong";
  assert.equal((await setupGame({ plan: wrong, ctx, outDir: out, target: "ios" })).status, "unsupported");
}));

test("a new console (N64 flash cart): the ROM is kept and the how-to file names the console and the project's steps", () => served(async (base) => {
  const out = tmp();
  const ctx = { fullName: "x/cave", url: "https://github.com/x/cave", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [{ name: "CaveStory-n64.z64", size: 4, url: `${base}/a.z64` }] }] };
  const m = await setupGame({ plan: planFor("CaveStory-n64.z64", ["Copy CaveStory-n64.z64 to your EverDrive's SD card."]), ctx, outDir: out, target: "n64" });
  const dir = path.join(out, m.folder);
  assert.equal(m.status, "console"); assert.ok(fs.existsSync(path.join(dir, "CaveStory-n64.z64")));
  const howTo = fs.readFileSync(path.join(dir, "HOW TO PUT IT ON YOUR NINTENDO 64.txt"), "utf8");
  assert.match(howTo, /flash cart/); assert.match(howTo, /1\. Copy CaveStory-n64\.z64 to your EverDrive's SD card\./);
  assert.match(howTo, /can't install onto your Nintendo 64 for you/);
  assert.doesNotMatch(howTo, /step by step/, "only the sideloaded devices get the fixed steps");
}));

test("the sorter: a browser port plays when its address is in the job text; .ipa and Pico downloads count", async () => {
  const { desktopOf, playUrlOf, problems } = await import("../scripts/triage.mjs");
  const c = { repo: "x/web", platforms: [], releases: [], website: "https://x.github.io/web/", readme: "Play it now at https://play.example.org/game - no install." };
  assert.equal(playUrlOf({ play_url: "https://x.github.io/web/" }, c), "https://x.github.io/web/");
  assert.equal(playUrlOf({ play_url: "https://play.example.org/game" }, c), "https://play.example.org/game");
  assert.equal(playUrlOf({ play_url: "https://evil.example.com/" }, c), null, "an address the job doesn't show");
  assert.equal(playUrlOf({ play_url: "http://x.github.io/web/" }, { ...c, website: "http://x.github.io/web/" }), null, "https only");
  assert.equal(playUrlOf({ play_url: "https://github.com/x/web" }, { ...c, website: "https://github.com/x/web" }), null, "the repository isn't where it plays");
  assert.deepEqual(desktopOf({ verdict: "play", play_url: "https://x.github.io/web/" }, c), ["Browser"]);
  assert.deepEqual(desktopOf({ verdict: "play" }, c), []);
  const ok = { results: [{ repo: "x/web", verdict: "play", title: "Web", console: "PC (Windows)", reason: "browser port", play_url: "https://x.github.io/web/" }] };
  assert.deepEqual(problems(ok, ["x/web"], () => c), []);
  const bad = { results: [{ ...ok.results[0], play_url: "https://evil.example.com/" }] };
  assert.match(problems(bad, ["x/web"], () => c).join(" "), /play_url .* must be an https address/);
  assert.deepEqual(desktopOf({ verdict: "play" }, { platforms: ["iOS", "Pico"], releases: [{ files: ["g.ipa", "g-pico.apk"] }], readme: "" }), ["iOS", "Pico"]);
});
