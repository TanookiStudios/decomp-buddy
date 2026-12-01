import { test } from "node:test";
import assert from "node:assert/strict";
import { featureMentions } from "../src/features.js";

test("finds the sentences that might claim a feature, one sentence each", () => {
  const f = featureMentions("# Port\nRuns at 60 FPS with widescreen support. Includes split-screen for two players.\n\nThe ROM is not included.");
  assert.deepEqual(Object.keys(f).sort(), ["coop", "fps60", "widescreen"]);
  assert.equal(f.fps60[0], "Runs at 60 FPS with widescreen support.");
  assert.deepEqual(featureMentions("Nothing special here. Just a decomp."), {});
});
test("a resolution multiplier is HD: \"up to 8× resolution\" (Xenogears: Ex Machina) and \"4x internal resolution\"", () => {
  assert.ok(featureMentions("- Up to 8× resolution at any window size.").hd);
  assert.ok(featureMentions("Renders at 4x internal resolution.").hd);
  assert.equal(featureMentions("Fixed a crash at 1.5x speed.").hd, undefined);
});
test("doesn't take a version number or a URL for a feature", () => {
  assert.deepEqual(Object.keys(featureMentions("Version 1.60 fixes crashes. See https://example.com/4k-guide for more.")), []);
});

import { underNotYetHeading } from "../src/features.js";
test("a feature under a Planned or Roadmap heading isn't a badge, unless the line says it's done", () => {
  const md = "# Banjo\n## Features\n* Widescreen support\n## Planned Features\n* Ray Tracing via RT64\n## Roadmap\n| High refresh rate | ✅ Done |\n";
  assert.equal(underNotYetHeading(md, "Ray Tracing via RT64"), true);
  assert.equal(underNotYetHeading(md, "Widescreen support"), false);
  assert.equal(underNotYetHeading(md, "High refresh rate"), false);
  assert.equal(underNotYetHeading("# Jet Set Radio Future\nRuns at 60 fps", "Runs at 60 fps"), false);
});

test("featureMentions: light guns, and looking for one feature only", () => {
  const readme = "Zapper light gun via mouse, point and click to shoot. Runs at 60 FPS.";
  assert.deepEqual(Object.keys(featureMentions(readme)).sort(), ["fps60", "lightgun"]);
  assert.deepEqual(Object.keys(featureMentions(readme, { keys: ["lightgun"] })), ["lightgun"]);
  assert.deepEqual(featureMentions("Supports a Sinden or GunCon gun.", { keys: ["lightgun"] }).lightgun.length, 1);
  assert.deepEqual(featureMentions("Pick up a shotgun and a machine gun.", { keys: ["lightgun"] }), {});
});

test("firstYouTube: the README's first YouTube link, as the video id only", async () => {
  const { firstYouTube } = await import("../src/features.js");
  assert.equal(firstYouTube("Trailer: https://www.youtube.com/watch?v=dQw4w9WgXcQ and https://youtu.be/aaaaaaaaaaa"), "dQw4w9WgXcQ");
  assert.equal(firstYouTube("[![video](https://img.youtube.com/vi/x/0.jpg)](https://youtu.be/AbC-123_xyz)"), "AbC-123_xyz");
  assert.equal(firstYouTube('<a href="https://www.youtube.com/watch?feature=shared&amp;v=AbC-123_xyz">'), "AbC-123_xyz");
  assert.equal(firstYouTube("https://www.youtube.com/embed/AbC-123_xyz?start=4"), "AbC-123_xyz");
  assert.equal(firstYouTube("https://youtube.com/shorts/AbC-123_xyz"), "AbC-123_xyz");
  assert.equal(firstYouTube("<!-- https://youtu.be/AbC-123_xyz --> no video, see https://www.youtube.com/@channel"), null);
  assert.equal(firstYouTube("https://youtu.be/tooshort"), null);
});

test("discordInvite: the first invite written in the README, normalized; nothing invented", async () => {
  const { discordInvite } = await import("../src/features.js");
  assert.equal(discordInvite("Join us: [Discord](https://discord.gg/AbC123) or https://discord.gg/other"), "https://discord.gg/AbC123");
  assert.equal(discordInvite("Chat at https://discord.com/invite/xyz-99!"), "https://discord.gg/xyz-99");
  assert.equal(discordInvite("old link https://discordapp.com/invite/Old1"), "https://discord.gg/Old1");
  assert.equal(discordInvite("<!-- https://discord.gg/hidden --> no invite here, see discord.gg"), null);
  assert.equal(discordInvite("https://discord.com/channels/123/456"), null);
  assert.equal(discordInvite(""), null);
});

test("randomizer: README sentences about a randomizer are candidates; a word that only looks like it isn't", async () => {
  const { featureMentions } = await import("../src/features.js");
  const said = featureMentions("# Ship\nShip of Harkinian includes a built-in randomizer with many settings.\nArchipelago multiworld support is included.\nThe RNG is randomised per frame.");
  assert.equal(said.randomizer.length, 2);
  assert.equal(featureMentions("Random seeds for the particle system.").randomizer, undefined);
});
