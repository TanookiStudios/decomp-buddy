import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sdPlan, copyToCard, removableDrives } from "../src/sdcard.js";
import { CONSOLES } from "../src/targets.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sd-"));
const put = (root, rel, body = "x") => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), body); };
const game = (files) => { const g = tmp(); for (const [f, b] of Object.entries(files)) put(g, f, b); return g; };

test("every console says where games go on its SD card, or that it doesn't take one", () => {
  for (const [id, c] of Object.entries(CONSOLES)) assert.ok(c.sdLayout === null || /\{name\}/.test(c.sdLayout.dir), id);
  assert.ok(CONSOLES.switch.sdLayout && CONSOLES["3ds"].sdLayout && !CONSOLES.xbox360.sdLayout);
});

test("a Switch game goes in switch/<game>/ with its steps file; Decomp Buddy's own files stay behind", () => {
  const g = game({ "Game.nro": "nro", "data/level1.bin": "lvl", "HOW TO PUT IT ON YOUR NINTENDO SWITCH.txt": "steps", "decomp-buddy.json": "{}", "artwork.png": "png", "install.html": "<p>" });
  const plan = sdPlan(g, "switch", "Sonic: Mania?");
  assert.deepEqual(plan.items.map((x) => x.to).sort(), ["HOW TO PUT IT ON YOUR NINTENDO SWITCH.txt", "Game.nro", path.join("data", "level1.bin")].map((f) => path.join("switch", "Sonic Mania", f)).sort());
  assert.equal(plan.bytes, 3 + 3 + 5);
});

test("3DS: .3dsx in 3ds/<game>/, .cia in cias/; a release already laid out as a card goes over as it is", () => {
  const g = game({ "Game.3dsx": "a", "Game.cia": "b" });
  assert.deepEqual(sdPlan(g, "3ds", "Game").items.map((x) => x.to).sort(), [path.join("3ds", "Game", "Game.3dsx"), path.join("cias", "Game.cia")]);
  const laid = game({ "switch/mygame/mygame.nro": "n", "README.txt": "r" });
  assert.deepEqual(sdPlan(laid, "switch", "My Game").items.map((x) => x.to).sort(), [path.join("switch", "My Game", "README.txt"), path.join("switch", "mygame", "mygame.nro")]);
});

test("a console without SD cards is refused in plain words", () => {
  assert.throws(() => sdPlan(game({ "default.xex": "x" }), "xbox360", "G"), /don't go on an SD card/);
});

test("copyToCard copies into a fake card, checks room first, and skips what's already there", async () => {
  const g = game({ "EBOOT.PBP": "1234567890" }), card = tmp();
  const plan = sdPlan(g, "psp", "Cave Story");
  await assert.rejects(copyToCard(plan, card, { free: () => 5 }), /Not enough room/);
  assert.equal(fs.existsSync(path.join(card, "PSP")), false);
  const seen = [];
  const r = await copyToCard(plan, card, { progress: (d, t) => seen.push(`${d}/${t}`) });
  assert.equal(fs.readFileSync(path.join(card, "PSP", "GAME", "Cave Story", "EBOOT.PBP"), "utf8"), "1234567890");
  assert.deepEqual([r.copied, r.skipped, seen], [1, 0, ["1/1"]]);
  assert.equal(r.dest, path.join(card, "PSP", "GAME", "Cave Story"));
  const again = await copyToCard(plan, card); assert.deepEqual([again.copied, again.skipped], [0, 1]);
  await assert.rejects(copyToCard(plan, path.join(card, "gone")), /isn't there any more/);
});

test("removableDrives: the harness's fake drives, and Windows' removable disks from PowerShell", async () => {
  assert.deepEqual(await removableDrives({ env: { DECOMP_SD_ROOTS: ["/a/SDCARD", "/b/USB"].join(path.delimiter) } }), [{ path: "/a/SDCARD", label: "SDCARD" }, { path: "/b/USB", label: "USB" }]);
  const run = async () => ({ stdout: '{"DeviceID":"E:","VolumeName":"SWITCH SD"}' });
  assert.deepEqual(await removableDrives({ platform: "win32", env: {}, run }), [{ path: "E:\\", label: "SWITCH SD (E:)" }]);
  assert.deepEqual(await removableDrives({ platform: "win32", env: {}, run: async () => ({ stdout: "" }) }), []);
});
