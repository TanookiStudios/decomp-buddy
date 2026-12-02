import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLook, lookFileProblem, seasonFor } from "../src/look.js";

test("look settings are clamped and file names can't be paths", () => {
  assert.deepEqual(cleanLook(), { accent: "", bgImage: "", bgDim: 0.6, music: "", musicVolume: 0.5, musicOn: false, layout: "grid", cardSize: 150, font: "", season: "", mascot: true, startSound: false, snow: true });
  const l = cleanLook({ accent: "#E0A53A", bgImage: "../settings.json", bgDim: 5, music: "music-1.mp3", musicVolume: -1, musicOn: 1, layout: "tower", cardSize: 999, font: "comic", season: "autumn", mascot: false, startSound: 1 });
  assert.deepEqual(l, { accent: "#e0a53a", bgImage: "", bgDim: 0.9, music: "music-1.mp3", musicVolume: 0, musicOn: true, layout: "grid", cardSize: 240, font: "", season: "", mascot: false, startSound: true, snow: true });
  assert.deepEqual([cleanLook({ font: "dyslexic" }).font, cleanLook({ season: "snowy" }).season], ["dyslexic", "snowy"]);
  assert.equal(cleanLook({ bgImage: "image-1.webp" }).bgImage, "image-1.webp");
  assert.equal(cleanLook({ bgImage: "image-1.mp3" }).bgImage, "");
  assert.equal(cleanLook({ accent: "red" }).accent, "");
});

test("only small enough pictures and music of the right kind are taken", () => {
  assert.equal(lookFileProblem("image", "a.PNG", 1000), "");
  assert.match(lookFileProblem("image", "a.gif", 1000), /PNG, JPG or WebP/);
  assert.match(lookFileProblem("image", "a.jpg", 11 * 1024 * 1024), /over 10 MB/);
  assert.equal(lookFileProblem("music", "a.m4a", 29 * 1024 * 1024), "");
  assert.match(lookFileProblem("music", "a.wav", 1), /MP3, OGG or M4A/);
});

test("seasonal looks are offered in season only, once per season", () => {
  const on = (y, m, d) => seasonFor(new Date(y, m - 1, d));
  assert.deepEqual(on(2026, 10, 1), { id: "spooky", key: "spooky-2026" });
  assert.deepEqual(on(2026, 10, 31), { id: "spooky", key: "spooky-2026" });
  assert.equal(on(2026, 11, 1), null);
  assert.deepEqual(on(2026, 12, 24), { id: "snowy", key: "snowy-2026" });
  assert.deepEqual(on(2027, 1, 15), { id: "snowy", key: "snowy-2026" }); // the same winter: not asked again
  assert.equal(on(2027, 1, 16), null);
  assert.deepEqual(on(2027, 2, 1), { id: "valentine", key: "valentine-2027" });
  assert.deepEqual(on(2027, 2, 14), { id: "valentine", key: "valentine-2027" });
  assert.equal(on(2027, 2, 15), null);
  assert.equal(on(2027, 3, 19), null); assert.deepEqual(on(2027, 3, 20), { id: "spring", key: "spring-2027" }); assert.deepEqual(on(2027, 4, 30), { id: "spring", key: "spring-2027" });
  assert.equal(on(2027, 6, 20), null); assert.deepEqual(on(2027, 7, 31), { id: "summer", key: "summer-2027" }); assert.equal(on(2027, 8, 1), null);
  assert.deepEqual(on(2026, 7, 4), { id: "summer", key: "summer-2026" }); assert.equal(on(2026, 9, 4), null);
});
