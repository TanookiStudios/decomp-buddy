import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { repoUrlOf, libraryJson, catalogJson, jsonLine } from "../src/deckcli.js";

test("repoUrlOf turns a catalog id into the project's address, and refuses anything else", () => {
  assert.equal(repoUrlOf("github:HarbourMasters/Shipwright"), "https://github.com/HarbourMasters/Shipwright");
  assert.equal(repoUrlOf("gitlab:a/b"), "https://gitlab.com/a/b");
  for (const bad of ["", "nope", "github:a", "github:a/b; rm -rf /", "evil:a/b", "github:../x"]) assert.equal(repoUrlOf(bad), null, bad);
});

const plan = (files, scanned = { sha256: "s", at: "t", engine: "ClamAV" }) => ({ games: [{ game_title: "Ship", console: "Nintendo 64", build: { method: "release", release_asset: "a.zip", scanned }, game_files: files }] });
test("catalogJson: games for this computer that scanned clean; needsFile when the player brings a file", () => {
  const published = { plans: {
    "github:hm/ship": { targets: { linux: plan([{ kind: "game", label: "ROM" }]) } },
    "github:x/free": { targets: { linux: plan([]) } },
    "github:x/flagged": { targets: { linux: plan([], { flagged: true }) } },
    "github:x/winonly": { targets: { windows: plan([]) } },
  } };
  assert.deepEqual(catalogJson(published, "linux", new Set(["x/free"])).map((g) => [g.id, g.needsFile, g.installed]), [["github:hm/ship", true, false], ["github:x/free", false, true]]);
});

test("libraryJson: playable only when it's this computer's build, ready, and its program is there", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deck-"));
  fs.mkdirSync(path.join(dir, "Ship - N64")); fs.writeFileSync(path.join(dir, "Ship - N64", "soh.elf"), Buffer.alloc(20000)); fs.chmodSync(path.join(dir, "Ship - N64", "soh.elf"), 0o755);
  const ms = [
    { folder: "Ship - N64", target: "linux", status: "ready", repo: "HM/Ship", plan: { game_title: "Ship", console: "N64", build: { executable: "soh.elf" }, game_files: [{ placed: true }] } },
    { folder: "Win - N64", target: "windows", status: "files_needed", plan: { game_title: "Win", game_files: [{}] } },
  ];
  const r = libraryJson(ms, dir, "linux", "x64");
  assert.deepEqual(r.map((g) => [g.title, g.playable, g.filesNeeded, g.repo]), [["Ship", true, 0, "hm/ship"], ["Win", false, 1, null]]);
  assert.equal(jsonLine("log", { message: "hi" }), '{"type":"log","message":"hi"}');
});

test("cli.js --list-json and --install answer in JSON, errors included", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deckcli-"));
  const plans = path.join(dir, "plans.json"); fs.writeFileSync(plans, JSON.stringify({ plans: { "github:x/free": { targets: { linux: plan([]), windows: plan([]), "macos-arm64": plan([]) } } } }));
  const out = JSON.parse(execFileSync("node", ["cli.js", "--out", dir, "--list-json"], { env: { ...process.env, DECOMP_PLANS: plans }, encoding: "utf8" }));
  assert.deepEqual(out.installed, []); assert.deepEqual(out.catalog.map((g) => g.id), ["github:x/free"]);
  let err; try { execFileSync("node", ["cli.js", "--out", dir, "--install", "not-an-id"], { encoding: "utf8", stdio: "pipe" }); } catch (e) { err = e; }
  assert.equal(err.status, 1); assert.deepEqual(JSON.parse(err.stdout.trim().split("\n").pop()), { type: "error", message: "No catalog game called not-an-id." });
});
