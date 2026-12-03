import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { checkSources, rankSources, pickTorrentFile, fetchCompanion, setStagingDir, isStaged, mayOffer } from "../src/companion.js";

const manifest = { id: "t", hosts: ["https://files.example.com", "https://*.cdn.example.org"] };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "db-companion-"));
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

test("sources: only https on the add-on's own hosts, .torrent files on them, and magnet links; best first", () => {
  const r = checkSources(manifest, [
    { url: "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=pack" },
    { url: "https://files.example.com/pack.zip" },
    { url: "https://evil.example.net/pack.zip" },
    { url: "http://files.example.com/pack.zip" },
    { url: "file:///etc/passwd" },
    { url: "https://a.cdn.example.org/pack.torrent" },
    { url: "https://files.example.com/checked.zip", sha256: "a".repeat(64) },
  ]);
  assert.deepEqual(r.sources.map((s) => [s.type, s.url.split("/").pop().slice(0, 20)]), [
    ["https", "checked.zip"], ["https", "pack.zip"], ["torrent", "magnet:?xt=urn:btih:"], ["torrent", "pack.torrent"],
  ]);
  assert.equal(r.dropped.length, 3);
  assert.match(r.dropped.join(" "), /isn't one this add-on is allowed/);
  assert.equal(checkSources(manifest, Array.from({ length: 15 }, (_, i) => ({ url: `https://files.example.com/${i}` }))).sources.length, 10);
  assert.equal(checkSources(manifest, [{ url: "http://127.0.0.1:9/x" }]).sources.length, 0, "local http only for the test harness");
  assert.equal(checkSources(manifest, [{ url: "http://127.0.0.1:9/x" }], { testHttp: true }).sources.length, 1);
});

test("rankSources keeps the add-on's order among equals", () => {
  const l = [{ type: "torrent", url: "a" }, { type: "https", url: "b" }, { type: "https", url: "c" }];
  assert.deepEqual(rankSources(l).map((s) => s.url), ["b", "c", "a"]);
});

test("the torrent file that fills the row: its name, else its format, else the biggest", () => {
  const files = [{ name: "readme.txt", length: 5 }, { name: "pack.zip", length: 900 }, { name: "HD Textures.zip", length: 500 }, { name: "big.bin", length: 9999 }];
  assert.equal(pickTorrentFile(files, { expected_filename: "hd textures.zip" }).name, "HD Textures.zip");
  assert.equal(pickTorrentFile(files, { accepted_formats: [".zip"] }).name, "pack.zip");
  assert.equal(pickTorrentFile(files, {}).name, "big.bin");
});

test("only files in Decomp Buddy's own staging folder count as staged", () => {
  const d = tmp(); setStagingDir(d);
  assert.equal(isStaged(path.join(d, "g", "row-0", "source-1", "x.zip")), true);
  assert.equal(isStaged(path.join(d + "-other", "x.zip")), false);
  assert.equal(isStaged(d), false);
  setStagingDir(null);
});

// A tiny local web server: /missing answers 404, /good and /wrong send their bytes.
async function server(routes) {
  const s = http.createServer((q, r) => { const b = routes[q.url]; if (!b) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Length": b.length }); r.end(b); });
  await new Promise((res) => s.listen(0, "127.0.0.1", res));
  return { s, base: `http://127.0.0.1:${s.address().port}` };
}

test("direct download: a dead source falls through to the next; a checksum mismatch is refused and the next tried", async () => {
  const good = Buffer.from("the companion pack ".repeat(5000)), wrong = Buffer.from("something else");
  const { s, base } = await server({ "/good": good, "/wrong": wrong });
  try {
    const dir = tmp(), seen = [];
    const r = await fetchCompanion([
      { type: "https", url: `${base}/missing` },
      { type: "https", url: `${base}/wrong`, sha256: sha(good) },
      { type: "https", url: `${base}/good`, name: "pack.zip" },
    ], { dir, row: {}, onSource: (x) => seen.push(x.index) });
    assert.equal(r.index, 2); assert.deepEqual(seen, [0, 1, 2]);
    assert.equal(path.basename(r.path), "pack.zip"); assert.deepEqual(fs.readFileSync(r.path), good);
    assert.ok(!fs.existsSync(path.join(dir, "source-1")) && !fs.existsSync(path.join(dir, "source-2")), "failed sources leave nothing behind");
    // Try Another Source: starting after the one that was used.
    await assert.rejects(fetchCompanion([{ type: "https", url: `${base}/good` }], { dir, start: 1 }), /No sources left/);
    await assert.rejects(fetchCompanion([{ type: "https", url: `${base}/missing` }], { dir }), /No source worked\. source 1 \(direct download\)/);
  } finally { s.close(); }
});

test("BitTorrent: keeps just the row's file from a peer's torrent, picked by the row's name", async () => {
  const { default: WebTorrent } = await import("../src/vendor/webtorrent.mjs");
  const seedDir = tmp(), want = crypto.randomBytes(300 * 1024), other = crypto.randomBytes(200 * 1024);
  fs.mkdirSync(path.join(seedDir, "Pack")); fs.writeFileSync(path.join(seedDir, "Pack", "hd-textures.zip"), want); fs.writeFileSync(path.join(seedDir, "Pack", "extras.bin"), other);
  const seeder = new WebTorrent({ dht: false, tracker: false, lsd: false, utp: false, natUpnp: false, natPmp: false });
  try {
    const t = await new Promise((res, rej) => { seeder.on("error", rej); seeder.seed(path.join(seedDir, "Pack"), { announce: [] }, res); });
    await new Promise((r) => (seeder.listening ? r() : seeder.once("listening", r)));
    const dir = tmp(), progress = [];
    const r = await fetchCompanion([{ type: "torrent", url: t.magnetURI }], {
      dir, row: { expected_filename: "hd-textures.zip" }, testPeer: `127.0.0.1:${seeder.address().port}`, onProgress: (p) => progress.push(p.received),
    });
    assert.equal(path.basename(r.path), "hd-textures.zip");
    assert.deepEqual(fs.readFileSync(r.path), want);
    assert.ok(progress.length > 0 && progress.at(-1) === want.length + other.length, "progress reaches the whole torrent");
    assert.ok(!fs.existsSync(path.join(path.dirname(r.path), "extras.bin")), "the torrent's other file is deleted");
  } finally { await new Promise((r) => seeder.destroy(r)); }
});

test("BitTorrent with nobody sharing gives up and the next source still gets its turn", async () => {
  const body = Buffer.from("fallback");
  const { s, base } = await server({ "/f": body });
  try {
    const r = await fetchCompanion([{ type: "torrent", url: "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567" }, { type: "https", url: `${base}/f`, name: "f.bin" }], {
      dir: tmp(), testPeer: "127.0.0.1:9", torrentMetadataMs: 1500,
    }).catch((e) => e);
    assert.ok(!(r instanceof Error), r?.message); assert.equal(r.index, 1);
  } finally { s.close(); }
});

test("only add-ons from the Official Add-On List may offer downloads", () => {
  assert.equal(mayOffer("list"), true);
  assert.equal(mayOffer("https://github.com/someone/addon"), false, "added from a GitHub link");
  assert.equal(mayOffer(null), false, "added from a folder or .zip");
  assert.equal(mayOffer(undefined), false);
  assert.equal(mayOffer(null, { test: true }), true, "the test harness's fixture");
});
