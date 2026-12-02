// The Official Add-On List: one entry from an approved add-on's zip. Pure (no network, no scanner), so it can be
// tested: the zip must hold a valid addon.json (at the top or inside one folder) and only web files (src/addons.js).
import AdmZip from "adm-zip";
import crypto from "node:crypto";
import { parseManifest, checkFiles } from "./addons.js";

export function listEntry(buf, { zipUrl, source, scannedAt, engine }) {
  const zip = new AdmZip(buf), entries = zip.getEntries().filter((e) => !e.isDirectory && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.entryName));
  const top = entries.some((e) => e.entryName === "addon.json") ? "" : (entries.find((e) => /^[^/]+\/addon\.json$/.test(e.entryName))?.entryName.split("/")[0] ?? null);
  if (top === null) throw new Error("no addon.json at the top or in one folder");
  const pre = top ? `${top}/` : "", files = entries.filter((e) => e.entryName.startsWith(pre)).map((e) => ({ path: e.entryName.slice(pre.length), size: e.header.size }));
  checkFiles(files);
  const m = parseManifest(zip.getEntry(`${pre}addon.json`).getData().toString("utf8"));
  return { id: m.id, name: m.name, version: m.version, description: m.description, author: m.author, homepage: m.homepage || null, hosts: m.hosts,
    ...(m.screen ? { screen: m.screen } : {}), ...(m.gamePanel ? { gamePanel: m.gamePanel } : {}), ...(m.setupPanel ? { setupPanel: m.setupPanel } : {}), ...(m.background ? { background: true } : {}),
    source, zipUrl, sha256: crypto.createHash("sha256").update(buf).digest("hex"), size: buf.length, scannedAt, engine };
}
