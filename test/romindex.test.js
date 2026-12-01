import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { scanLibrary, findInLibrary, readIndex, listRomFiles } from "../src/romindex.js";

test("scanLibrary: indexes rom-like files, rescans only what changed, drops what's gone", async () => {
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), "lib-")), idxFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "idx-")), "romindex.json");
  fs.mkdirSync(path.join(lib, "N64"));
  fs.writeFileSync(path.join(lib, "N64", "game.z64"), Buffer.alloc(0x100, 1));
  fs.writeFileSync(path.join(lib, "notes.txt"), "x");
  fs.writeFileSync(path.join(lib, "other.iso"), "iso");
  assert.equal(listRomFiles([lib]).length, 2);
  let calls = 0; const hash = async (p, algos) => { calls++; const b = fs.readFileSync(p); return { sha1: crypto.createHash("sha1").update(b).digest("hex"), md5: crypto.createHash("md5").update(b).digest("hex"), crc32: "00000000" }; };
  let r = await scanLibrary([lib], idxFile, { hash });
  assert.equal(r.total, 2); assert.equal(calls, 2);
  r = await scanLibrary([lib], idxFile, { hash }); assert.equal(calls, 2); // nothing changed, nothing re-hashed
  fs.rmSync(path.join(lib, "other.iso"));
  r = await scanLibrary([lib], idxFile, { hash }); assert.equal(r.total, 1);
  const idx = readIndex(idxFile);
  const sha1 = crypto.createHash("sha1").update(Buffer.alloc(0x100, 1)).digest("hex");
  assert.match(findInLibrary(idx, { expected_hashes: [{ algo: "sha1", value: sha1.toUpperCase() }] }).why, /published hash/);
  assert.equal(findInLibrary(idx, { expected_filename: "GAME.Z64" }).path, path.join(lib, "N64", "game.z64"));
  assert.equal(findInLibrary(idx, { label: "Majora's Mask ROM" }), null); // no confident evidence, no auto-fill
  assert.equal(findInLibrary(idx, { kind: "bios", expected_filename: "game.z64" }), null);
});

test("scanLibrary: a folder that isn't there right now (unplugged drive) keeps its files in the index", async () => {
  const usb = fs.mkdtempSync(path.join(os.tmpdir(), "usb-")), home = fs.mkdtempSync(path.join(os.tmpdir(), "home-"));
  const idxFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "idx-")), "romindex.json");
  fs.writeFileSync(path.join(usb, "a.z64"), "a"); fs.writeFileSync(path.join(home, "b.z64"), "b"); fs.writeFileSync(path.join(home, "c.z64"), "c");
  const hash = async () => ({ sha1: "x", md5: "x", crc32: "x" });
  assert.equal((await scanLibrary([usb, home], idxFile, { hash })).total, 3);
  const parked = `${usb}-parked`; fs.renameSync(usb, parked);          // the drive is unplugged
  fs.rmSync(path.join(home, "c.z64"));                                 // a file really deleted from a folder that is there
  const r = await scanLibrary([usb, home], idxFile, { hash });
  assert.deepEqual(Object.keys(readIndex(idxFile).files).map((p) => path.basename(p)).sort(), ["a.z64", "b.z64"]);
  assert.equal(r.total, 2);
  fs.renameSync(parked, usb);
});
