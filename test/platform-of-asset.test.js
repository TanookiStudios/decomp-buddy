import test from "node:test";
import assert from "node:assert/strict";
import { platformsOfAsset } from "../src/sources/finds.js";

test("release file names map to the platform they're for", () => {
  const cases = {
    "Game-Windows-x64.zip": ["Windows"], "game.exe": ["Windows"], "Game-macOS-arm64.dmg": ["macOS"], "game-darwin.zip": ["macOS"],
    "Game-Linux-x86_64.AppImage": ["Linux"], "game_amd64.deb": ["Linux"], "Game-linux.tar.gz": ["Linux"],
    "Game-Linux-aarch64.AppImage": ["Linux (ARM)"], "game_arm64.deb": ["Linux (ARM)"], "Game-Linux-ARM64.tar.gz": ["Linux (ARM)"],
    "Game-macOS-arm64.zip": ["macOS"], "Game-Windows-arm64.zip": ["Windows"], "game.apk": ["Android"], "game-quest.apk": ["Meta Quest"],
    "game.nro": ["Switch"], "game-ps3.pkg": [], "source.zip": [],
  };
  for (const [name, want] of Object.entries(cases)) assert.deepEqual(platformsOfAsset(name), want, name);
});

test("a darwin file is never mistaken for Windows (\"darwin.\" contains \"win.\")", async () => {
  const { assetMismatch } = await import("../src/targets.js");
  assert.equal(assetMismatch("game-darwin.zip", "windows"), "a Mac/Linux build");
  assert.equal(assetMismatch("Game-Linux-aarch64.AppImage", "linux"), "an ARM build");
});
