// Companion Files (3 Dec 2026, Maddie's spec): an add-on offers where to get a Companion File row's file (direct
// https links or BitTorrent); Decomp Buddy owns the transfer, the folder it lands in and the checks. Only for rows
// whose kind is "companion" - freely shared extras a project asks for, never the game, BIOS, updates or DLC.
// Add-ons hand over source information only: they never see or choose a path on disk.
import fs from "node:fs";
import path from "node:path";
import { fetchAllowed } from "./addons.js";
import { download } from "./setup.js";

export const MAX_SOURCES = 10;
// Only an add-on installed from Maddie's Official Add-On List (checked, scanned, pinned to one file) may offer
// downloads; one added from a GitHub link or a folder may not. The test harness's fixture is the one exception.
export const mayOffer = (installedFrom, { test = false } = {}) => installedFrom === "list" || test;
const MAGNET = /^magnet:\?(.*&)?xt=urn:bt(ih|mh):[0-9a-z]+/i;

// Where staged files live (set once by the main process). Prepare Games always moves these into place.
let stagingDir = null;
export const setStagingDir = (d) => { stagingDir = d ? path.resolve(d) : null; };
export const stagingRoot = () => stagingDir;
export const isStaged = (p) => !!stagingDir && !!p && path.resolve(p).startsWith(stagingDir + path.sep);

// An add-on's offered sources -> the ones Decomp Buddy will use, each { type: "https" | "torrent", url, name, size,
// sha256 }, best first; plus why any were dropped. The add-on's own host permissions decide which https addresses
// (and .torrent files) are allowed. testHttp: the test harness's local server (http://127.0.0.1 only).
export function checkSources(manifest, sources, { testHttp = false } = {}) {
  const ok = [], dropped = [];
  for (const [i, s] of (Array.isArray(sources) ? sources : []).slice(0, MAX_SOURCES).entries()) {
    const url = String(s?.url || "").trim(), why = (w) => dropped.push(`source ${i + 1}: ${w}`);
    const sha256 = s?.sha256 && /^[0-9a-f]{64}$/i.test(String(s.sha256)) ? String(s.sha256).toLowerCase() : null;
    const size = Number.isSafeInteger(Number(s?.size)) && Number(s.size) > 0 ? Number(s.size) : null;
    const name = s?.name ? String(s.name).split(/[\\/]/).pop().slice(0, 200) : null;
    const local = testHttp && /^http:\/\/127\.0\.0\.1:\d+\//.test(url);
    if (MAGNET.test(url)) ok.push({ type: "torrent", url, name, size, sha256 });
    else if (/^https?:/i.test(url)) {
      if (!local && !fetchAllowed(manifest, url)) { why("its website isn't one this add-on is allowed to use"); continue; }
      ok.push({ type: /\.torrent(\?|$)/i.test(new URL(url).pathname) ? "torrent" : "https", url, name, size, sha256 });
    } else why("only https:// links and magnet: links work");
  }
  if (Array.isArray(sources) && sources.length > MAX_SOURCES) dropped.push(`only the first ${MAX_SOURCES} sources are used`);
  return { sources: rankSources(ok), dropped };
}
// Best first: ones with a checksum (they can be checked byte for byte), then direct downloads (no peers needed);
// otherwise the add-on's own order.
export function rankSources(list) {
  const score = (s) => (s.sha256 ? 2 : 0) + (s.type === "https" ? 1 : 0);
  return list.map((s, i) => ({ s, i })).sort((a, b) => score(b.s) - score(a.s) || a.i - b.i).map(({ s }) => s);
}

// Which file of a torrent fills the row: its expected name, else one in an accepted format, else the biggest.
export function pickTorrentFile(files, row = {}) {
  const want = String(row.expected_filename || "").toLowerCase(), fmts = (row.accepted_formats || []).map((f) => String(f).toLowerCase());
  const base = (f) => String(f.name || f.path || "").split(/[\\/]/).pop().toLowerCase();
  return (want && files.find((f) => base(f) === want))
    || (fmts.length && files.filter((f) => fmts.some((x) => base(f).endsWith(x.startsWith(".") ? x : `.${x}`))).sort((a, b) => b.length - a.length)[0])
    || files.slice().sort((a, b) => b.length - a.length)[0] || null;
}
export const safePart = (s) => String(s || "file").replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(0, 80) || "file";

async function sha256Of(file) {
  const { createHash } = await import("node:crypto"), h = createHash("sha256");
  for await (const c of fs.createReadStream(file)) h.update(c);
  return h.digest("hex");
}

// One source into dir; resolves to the file's path. onProgress({ received, total }) a few times a second.
async function fromHttps(src, dir, row, { onProgress, ctrl }) {
  const name = safePart(row.expected_filename || src.name || decodeURIComponent(new URL(src.url).pathname.split("/").pop()) || "download");
  const dest = path.join(dir, name);
  await download(src.url, dest, () => {}, { digest: src.sha256 ? `sha256:${src.sha256}` : null, ctrl, retries: 2, onProgress: (p) => p.stage === "downloading" && onProgress?.({ received: p.received, total: p.total }) });
  return dest;
}

// BitTorrent, plain only (TCP, DHT, trackers, web seeds; no WebRTC). webtorrent can't reliably fetch one file of a
// torrent (its "deselect" leaves the download stuck), so the whole torrent comes down, the row's file is kept and the
// rest is deleted at once. Sharing stops as soon as it's done; it gives up when nothing arrives for a while.
async function fromTorrent(src, dir, row, { onProgress, ctrl, testPeer = null, metadataMs = 90000, stallMs = 180000 }) {
  const { default: WebTorrent } = await import("./vendor/webtorrent.mjs"); // bundled: scripts/build-webtorrent.sh
  const client = new WebTorrent(testPeer ? { dht: false, tracker: false, lsd: false, utp: false, natUpnp: false, natPmp: false } : { utp: false });
  try {
    return await new Promise((resolve, reject) => {
      let file = null, last = Date.now(), lastGot = 0;
      const fail = (m) => { clearInterval(watch); reject(new Error(m)); };
      const t = client.add(src.url, { path: dir }, () => {});
      client.on("error", (e) => fail(`BitTorrent: ${e.message || e}`));
      t.on("error", (e) => fail(`BitTorrent: ${e.message || e}`));
      if (testPeer) t.on("infoHash", () => t.addPeer(testPeer));
      const started = Date.now();
      const watch = setInterval(() => {
        if (ctrl?.cancelled) return fail("Cancelled.");
        if (!t.metadata && Date.now() - started > metadataMs) return fail("No one is sharing this torrent right now.");
        if (!file) return;
        const got = t.downloaded; // the whole torrent comes down (see above)
        if (got > lastGot) { lastGot = got; last = Date.now(); onProgress?.({ received: Math.min(got, t.length), total: t.length }); }
        else if (Date.now() - last > stallMs) return fail("The torrent stopped sending data.");
      }, 500);
      t.on("metadata", () => {
        file = pickTorrentFile(t.files, row);
        if (!file) return fail("The torrent has no files.");
        if (src.size && file.length !== src.size) return fail(`The torrent's file is ${file.length} bytes, not the ${src.size} the add-on said.`);
        last = Date.now();
      });
      t.on("done", () => {
        if (!file) return; clearInterval(watch); onProgress?.({ received: t.length, total: t.length });
        const keep = path.join(dir, file.path);
        resolve(keep);
      });
    });
  } finally { await new Promise((r) => client.destroy(() => r())); }
}
// Everything under dir except the one file (the rest of a multi-file torrent).
function pruneExcept(dir, keep) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (p === keep) continue;
    if (e.isDirectory() && (keep + path.sep).startsWith(p + path.sep)) { pruneExcept(p, keep); continue; }
    fs.rmSync(p, { recursive: true, force: true });
  }
}

// Try each source in turn from `start`; the first that arrives whole (and matches its checksum, if it gave one) wins.
// Resolves { path, index, source }; rejects with every source's reason when none worked.
export async function fetchCompanion(sources, { dir, row = {}, start = 0, onProgress, onSource, ctrl, testPeer, torrentMetadataMs } = {}) {
  const reasons = [];
  for (let i = start; i < sources.length; i++) {
    const src = sources[i], into = path.join(dir, `source-${i + 1}`);
    if (ctrl?.cancelled) throw new Error("Cancelled.");
    fs.rmSync(into, { recursive: true, force: true }); fs.mkdirSync(into, { recursive: true });
    onSource?.({ index: i, count: sources.length, type: src.type });
    try {
      const got = src.type === "torrent" ? await fromTorrent(src, into, row, { onProgress, ctrl, testPeer, ...(torrentMetadataMs ? { metadataMs: torrentMetadataMs } : {}) }) : await fromHttps(src, into, row, { onProgress, ctrl });
      if (src.type === "torrent") pruneExcept(into, got);
      if (src.sha256 && (await sha256Of(got)) !== src.sha256) throw new Error("it doesn't match the checksum the add-on gave");
      return { path: got, index: i, source: src };
    } catch (err) {
      fs.rmSync(into, { recursive: true, force: true });
      if (/^Cancelled/.test(err.message)) throw err;
      reasons.push(`source ${i + 1} (${src.type === "torrent" ? "BitTorrent" : "direct download"}): ${err.message.replace(/^.*Error: /, "").slice(0, 160)}`);
    }
  }
  throw Object.assign(new Error(reasons.length ? `No source worked. ${reasons.join("; ")}` : "No sources left to try."), { reasons });
}
