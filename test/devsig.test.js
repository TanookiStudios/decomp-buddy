import test from "node:test";
import assert from "node:assert/strict";
import { checksumAssets, signatureFor, parseSums, compareSums, devBadge } from "../src/devsig.js";

const A = "a".repeat(64), B = "b".repeat(64);
test("finds the checksum lists and their signatures in a release", () => {
  const assets = [{ name: "Game-win.zip", size: 9e7 }, { name: "SHA256SUMS", size: 300 }, { name: "SHA256SUMS.asc", size: 800 }, { name: "game.zip.sha256", size: 90 }, { name: "checksums.txt", size: 200 }, { name: "huge-sha256", size: 5e6 }, { name: "notes.txt", size: 10 }];
  assert.deepEqual(checksumAssets(assets).map((a) => a.name), ["SHA256SUMS", "game.zip.sha256", "checksums.txt"]);
  assert.equal(signatureFor("SHA256SUMS", assets).name, "SHA256SUMS.asc");
  assert.equal(signatureFor("checksums.txt", assets), undefined);
});
test("reads the usual checksum formats", () => {
  const s = parseSums(`${A}  Game-win.zip\n${B} *dist/Game-mac.zip\nSHA256 (Game-linux.tar.gz) = ${A.toUpperCase()}\nnot a line`);
  assert.deepEqual([...s], [["Game-win.zip", A], ["Game-mac.zip", B], ["Game-linux.tar.gz", A]]);
  assert.deepEqual([...parseSums(`${B}\n`, "Game.AppImage.sha256")], [["Game.AppImage", B]]);
  assert.equal(parseSums(`${B}\n`, "SHA256SUMS").size, 0, "a bare hash in a list for many files names nothing");
});
test("match, mismatch, or not named; only a match is a badge", () => {
  const s = parseSums(`${A}  Game-win.zip`);
  assert.equal(compareSums(s, "Game-win.zip", A), "match");
  assert.equal(compareSums(s, "Game-win.zip", B), "mismatch");
  assert.equal(compareSums(s, "Other.zip", A), null);
  assert.equal(compareSums(s, "game-win.zip", A), "match", "capitals don't matter; the fingerprint does");
  assert.deepEqual(devBadge({ checksum: "match", signed: "verified" }), { checksum: true, signed: true });
  assert.deepEqual(devBadge({ checksum: "match", signed: "bad" }), { checksum: true });
  assert.equal(devBadge({ checksum: "mismatch", signed: "verified" }), null);
  assert.equal(devBadge(null), null);
});
