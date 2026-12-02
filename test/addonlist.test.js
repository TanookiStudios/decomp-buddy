import { test } from "node:test";
import assert from "node:assert/strict";
import AdmZip from "adm-zip";
import fs from "node:fs";
import { listEntry } from "../src/addonlist.js";

const zipOf = (files) => { const z = new AdmZip(); for (const [p, c] of Object.entries(files)) z.addFile(p, Buffer.from(c)); return z.toBuffer(); };
test("Official Add-On List: an entry from a zip (top or one folder deep), pinned by SHA-256; bad add-ons refused", () => {
  const manifest = fs.readFileSync(new URL("../addons/backlog/addon.json", import.meta.url), "utf8");
  const buf = zipOf({ "backlog-abc123/addon.json": manifest, "backlog-abc123/index.html": "<p>x</p>", "backlog-abc123/main.js": "1" });
  const e = listEntry(buf, { zipUrl: "https://codeload.github.com/x/backlog/zip/abc", source: "https://github.com/x/backlog", scannedAt: "2026-12-02", engine: "ClamAV 1" });
  assert.equal(e.id, "backlog"); assert.equal(e.version, "1.0.0"); assert.match(e.sha256, /^[0-9a-f]{64}$/); assert.equal(e.size, buf.length); assert.deepEqual(e.gamePanel, { title: "Backlog" });
  assert.throws(() => listEntry(zipOf({ "a/b/addon.json": manifest }), {}), /no addon\.json/);
  assert.throws(() => listEntry(zipOf({ "addon.json": manifest, "tool.exe": "MZ" }), {}), /web files/);
  assert.throws(() => listEntry(zipOf({ "addon.json": "{}" }), {}), /addon\.json/);
});
