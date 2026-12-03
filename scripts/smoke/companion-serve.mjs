// Test helper for scripts/smoke/companion.sh: a local web server (/good.zip, /wrong.zip; anything else is 404) and a
// local BitTorrent peer sharing a folder with good.zip in it. Writes { base, peer, magnet, sha1 } to the file named
// on the command line, then keeps serving until it's killed.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import http from "node:http"; import crypto from "node:crypto";
const out = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), "db-cf-serve-"));
const { default: AdmZip } = await import(path.resolve("node_modules/adm-zip/adm-zip.js"));
const zipOf = (name, bytes) => { const z = new AdmZip(); z.addFile(name, bytes); return z.toBuffer(); };
const good = zipOf("textures/hd.png", crypto.randomBytes(400 * 1024)), wrong = zipOf("other.png", crypto.randomBytes(1000));
fs.mkdirSync(path.join(dir, "HD Pack")); fs.writeFileSync(path.join(dir, "HD Pack", "good.zip"), good); fs.writeFileSync(path.join(dir, "HD Pack", "readme.txt"), "extra file in the torrent");
const routes = { "/good.zip": good, "/wrong.zip": wrong };
const srv = http.createServer((q, r) => { const b = routes[q.url]; if (!b) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Length": b.length }); r.end(b); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const { default: WebTorrent } = await import(path.resolve("src/vendor/webtorrent.mjs"));
const seeder = new WebTorrent({ dht: false, tracker: false, lsd: false, utp: false, natUpnp: false, natPmp: false });
const t = await new Promise((r) => seeder.seed(path.join(dir, "HD Pack"), { announce: [] }, r));
await new Promise((r) => (seeder.listening ? r() : seeder.once("listening", r)));
fs.writeFileSync(out, JSON.stringify({ base: `http://127.0.0.1:${srv.address().port}`, peer: `127.0.0.1:${seeder.address().port}`, magnet: t.magnetURI, sha1: crypto.createHash("sha1").update(good).digest("hex") }));
