import test from "node:test";
import assert from "node:assert/strict";
import { handheldOf, readModel } from "../src/handheld.js";

test("handheldOf knows the ROG Ally, Ally X, Legion Go, Legion Go S and MSI Claw", () => {
  assert.equal(handheldOf("ROG Ally RC71L_RC71L"), "ROG Ally");
  assert.equal(handheldOf("ROG Ally X RC72LA_RC72LA"), "ROG Ally X");
  assert.equal(handheldOf("ROG Xbox Ally RC73YA"), "ROG Ally");
  assert.equal(handheldOf("Legion Go 83E1 Legion Go 8APU1"), "Legion Go");
  assert.equal(handheldOf("83E1"), "Legion Go");
  assert.equal(handheldOf("Legion Go S 83L3 Legion Go S 8APU1"), "Legion Go S");
  assert.equal(handheldOf("Claw A1M"), "MSI Claw");
});

test("handheldOf says null for ordinary PCs and laptops", () => {
  for (const m of ["", null, "ROG Strix G614JV", "Legion 5 Pro 82JQ", "ThinkPad X1 Carbon 21HM", "OptiPlex 7090", "83E10"]) assert.equal(handheldOf(m), null, String(m));
});

test("readModel joins the BIOS family, product and version; only on Windows", async () => {
  const out = "\r\nHKEY_LOCAL_MACHINE\\HARDWARE\\DESCRIPTION\\System\\BIOS\r\n    SystemFamily    REG_SZ    Legion Go\r\n    SystemProductName    REG_SZ    83E1\r\n    SystemVersion    REG_SZ    Legion Go 8APU1\r\n";
  assert.equal(await readModel({ platform: "win32", env: {}, run: async () => ({ stdout: out }) }), "Legion Go 83E1 Legion Go 8APU1");
  assert.equal(await readModel({ platform: "darwin", env: {}, run: async () => { throw new Error("never"); } }), "");
  assert.equal(await readModel({ platform: "win32", env: {}, run: async () => { throw new Error("denied"); } }), "");
});
