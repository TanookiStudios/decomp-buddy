import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listFolder, extsOf, pickerRoots, checkPicked } from "../src/picker.js";

const dir = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pick-"));
  for (const f of ["b.json", "a.JSON", "notes.txt", ".hidden", "game10.z64", "game9.z64"]) fs.writeFileSync(path.join(d, f), "x");
  for (const f of ["Zelda", "mods", ".git"]) fs.mkdirSync(path.join(d, f));
  return d;
};

test("listFolder: folders first, natural order, hidden skipped, files filtered by type", () => {
  const d = dir();
  const all = listFolder(d);
  assert.deepEqual(all.entries.map((e) => e.name), ["mods", "Zelda", "a.JSON", "b.json", "game9.z64", "game10.z64", "notes.txt"]);
  assert.equal(all.parent, path.dirname(d)); assert.equal(all.dir, d);
  assert.deepEqual(listFolder(d, { exts: ["json"] }).entries.map((e) => e.name), ["mods", "Zelda", "a.JSON", "b.json"]);
  assert.deepEqual(listFolder(d, { foldersOnly: true }).entries.map((e) => e.name), ["mods", "Zelda"]);
  assert.equal(listFolder(path.parse(d).root).parent, null);
});

test("extsOf: a filter's types, or null when any file is fine", () => {
  assert.deepEqual([...extsOf([{ name: "JSON", extensions: ["json", "XML"] }])], ["json", "xml"]);
  assert.equal(extsOf([{ name: "DAT", extensions: ["dat"] }, { name: "All Files", extensions: ["*"] }]), null);
  assert.equal(extsOf(undefined), null);
});

test("pickerRoots: home, the usual folders that exist, every Windows drive, plugged-in cards", () => {
  const have = new Set(["/h/Downloads", "C:\\", "E:\\"]);
  assert.deepEqual(pickerRoots({ platform: "linux", home: "/h", drives: [{ label: "SD", path: "/run/media/deck/SD" }], exists: (p) => have.has(p) }).map((r) => r.label), ["Home", "Downloads", "Whole Computer", "SD"]);
  assert.deepEqual(pickerRoots({ platform: "win32", home: "/h", drives: [{ label: "SWITCH (E:)", path: "E:\\" }], exists: (p) => have.has(p) }).map((r) => r.label), ["Home", "Downloads", "Drive C:", "Drive E:"]);
});

test("checkPicked shapes the page's answer like Electron's and turns anything wrong into a cancel", () => {
  const d = dir(), f = path.join(d, "b.json");
  assert.deepEqual(checkPicked("open", ["openFile"], [f]), { canceled: false, filePaths: [f] });
  assert.deepEqual(checkPicked("open", ["openDirectory"], [d]), { canceled: false, filePaths: [d] });
  assert.deepEqual(checkPicked("open", ["openDirectory"], [f]), { canceled: true, filePaths: [] }, "a file where a folder was asked for");
  assert.deepEqual(checkPicked("open", ["openFile"], ["relative.json"]), { canceled: true, filePaths: [] });
  assert.deepEqual(checkPicked("open", ["openFile"], null), { canceled: true, filePaths: [] });
  assert.deepEqual(checkPicked("open", ["openFile", "multiSelections"], [f, path.join(d, "notes.txt")]).filePaths.length, 2);
  assert.deepEqual(checkPicked("open", ["openFile"], [f, path.join(d, "notes.txt")]).filePaths, [f]);
  assert.deepEqual(checkPicked("save", [], [path.join(d, "new.json")]), { canceled: false, filePath: path.join(d, "new.json") });
  assert.equal(checkPicked("save", [], [path.join(d, "nope", "new.json")]).canceled, true);
  assert.equal(checkPicked("save", [], [d]).canceled, true, "a folder isn't a file to save to");
});
