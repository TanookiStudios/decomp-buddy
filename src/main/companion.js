// Companion Files, main-process half (src/companion.js has the rules): checks an add-on's offered sources against
// that add-on's own host permissions, runs the transfer into Decomp Buddy's own folder, reports progress to the
// window, and tries the next source when one fails. Add-ons never get a path; the renderer only gets the staged
// file's path to put through the same checks as Choose….
import { app, ipcMain } from "electron";
import fs from "node:fs";
import path from "node:path";
import { checkSources, fetchCompanion, setStagingDir, safePart, mayOffer } from "../companion.js";
import { freeBytes } from "../setup.js";
import { allAddons, installedFrom } from "./addons.js";
import { logTo, safeSend } from "./core.js";

const TEST = !!process.env.DECOMP_HEADLESS && !!process.env.DECOMP_TEST_COMPANION; // test harness: local http and a local torrent peer
const dirOf = () => path.join(app.getPath("userData"), "companion-files");
app.whenReady().then(() => setStagingDir(dirOf()));
const running = new Map(); // "<gameId>:<row>" -> { cancelled }

function sourcesFor(addonId, offered) {
  const a = allAddons().find((x) => x.id === addonId && !x.error && x.on);
  if (!a) throw new Error("That add-on isn't installed and switched on.");
  if (!mayOffer(installedFrom(a.id), { test: TEST })) throw new Error("Only add-ons from the Official Add-On List can offer downloads.");
  return { addon: a, ...checkSources(a, offered, { testHttp: TEST }) };
}

// What the Setup row would use: the offer as Decomp Buddy sees it (how many sources survive, and why others didn't).
ipcMain.handle("companion:check", (_e, { addonId, sources }) => { const r = sourcesFor(String(addonId), sources); return { count: r.sources.length, types: r.sources.map((s) => s.type), dropped: r.dropped }; });

// The player pressed the row's button: that press is the go-ahead for this one row.
ipcMain.handle("companion:get", async (e, { addonId, sources, gameId, row, file = {}, start = 0 }) => {
  const key = `${gameId}:${row}`;
  if (running.has(key)) throw new Error("That file is already on its way.");
  const { addon, sources: list, dropped } = sourcesFor(String(addonId), sources);
  if (!list.length) throw new Error(`${addon.name} offered no source Decomp Buddy can use${dropped.length ? ` (${dropped.join("; ")})` : ""}.`);
  const dir = path.join(dirOf(), safePart(gameId), `row-${Number(row)}`);
  fs.mkdirSync(dir, { recursive: true });
  const need = Math.max(0, ...list.map((s) => s.size || 0));
  if (need && freeBytes(dir) < need * 1.05) throw new Error(`Not enough free space: the file needs ${Math.ceil(need / 1048576)} MB.`);
  const ctrl = { cancelled: false, inflight: new Set(), waitIfPaused: async () => {} };
  running.set(key, ctrl);
  const send = (p) => safeSend(e.sender, "companion:progress", { key, ...p });
  try {
    const r = await fetchCompanion(list, {
      dir, start: Number(start) || 0, ctrl, testPeer: TEST ? process.env.DECOMP_TEST_TORRENT_PEER || null : null,
      row: { expected_filename: file.expected_filename || null, accepted_formats: file.accepted_formats || [] },
      onSource: (s) => send({ stage: "source", ...s }),
      onProgress: (p) => send({ stage: "downloading", ...p }),
    });
    logTo(e.sender, `Companion file for row ${Number(row) + 1}: ${path.basename(r.path)} from ${addon.name} (${r.source.type === "torrent" ? "BitTorrent" : "direct download"}, source ${r.index + 1} of ${list.length}).`);
    return { path: r.path, index: r.index, count: list.length, type: r.source.type };
  } finally { running.delete(key); }
});
ipcMain.handle("companion:cancel", (_e, { gameId, row }) => { const c = running.get(`${gameId}:${row}`); if (c) { c.cancelled = true; for (const ac of c.inflight) ac.abort(); } return !!c; });
// A staged file the player cleared or that failed the checks: Decomp Buddy's own folder, so it can tidy it.
ipcMain.handle("companion:discard", (_e, { file }) => {
  const parts = path.relative(dirOf(), path.resolve(String(file || ""))).split(path.sep);
  if (parts.length >= 4 && !parts.includes("..") && /^source-\d+$/.test(parts[2])) fs.rmSync(path.join(dirOf(), ...parts.slice(0, 3)), { recursive: true, force: true });
  return true;
});
