import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Alt text written into the renderer: empty (a picture beside its own words) or real words, never "Screenshot",
// "image", "icon 2" or a file name. scripts/smoke/a11y.sh checks the same on the running app.
const GENERIC = /\balt=\\?["']\s*(image|img|picture|photo|screenshot|screen shot|icon|logo|graphic|banner|thumbnail|cover|art|artwork)s?(\s*\d+)?\s*\\?["']/i;
const generic = (src) => src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => GENERIC.test(l)).map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`);

test("the generic-alt check catches what it should", () => {
  assert.equal(generic('<img src="x" alt="Screenshot">').length, 1);
  assert.equal(generic("`<img alt=\"icon 2\">`").length, 1);
  assert.equal(generic('<img src="x" alt="">').length, 0);
  assert.equal(generic('<img alt="Screenshot 1 of 3 from the Zelda project page">').length, 0);
});

test("no generic alt text anywhere in the renderer", () => {
  for (const f of ["index.html", ...fs.readdirSync("renderer").filter((n) => n.endsWith(".js"))]) {
    assert.deepEqual(generic(fs.readFileSync(`renderer/${f}`, "utf8")), [], `renderer/${f}`);
  }
});
