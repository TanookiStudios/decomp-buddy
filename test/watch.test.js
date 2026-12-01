import { test } from "node:test";
import assert from "node:assert/strict";
import { soonKey, gameKey, newlyPlayable } from "../src/watch.js";

test("a Coming Soon entry and its catalog game share one key", () => {
  assert.equal(soonKey({ repo: "Toyz/Piney_Apples" }), gameKey({ owner: "toyz", repo: "piney_apples" }));
  assert.equal(soonKey({ repo: "a/b", host: "gitlab" }), "gitlab:a/b");
  assert.notEqual(soonKey({ repo: "a/b", host: "gitlab" }), gameKey({ owner: "a", repo: "b" }));
});

test("only watched projects that reached the catalog, once each", () => {
  const watch = { "github:toyz/piney_apples": { title: ".hack" }, "github:x/y": { title: "Not Yet" } };
  const games = [{ id: "1", title: ".hack Infection", owner: "Toyz", repo: "piney_apples" }, { id: "2", title: ".hack Mutation", owner: "Toyz", repo: "piney_apples" }, { id: "3", title: "Other", owner: "z", repo: "z" }];
  assert.deepEqual(newlyPlayable(watch, games), [{ key: "github:toyz/piney_apples", title: ".hack", id: "1" }]);
  assert.deepEqual(newlyPlayable({}, games), []);
});

test("wishlist news: becomes playable, gets this computer's version, updates - and never twice", async () => {
  const { wishlistNews } = await import("../src/watch.js");
  const games = [
    { id: "a", title: "Alpha", version: "v2", platforms: ["Windows", "macOS"], facts: { completeness: "playable" } },
    { id: "b", title: "Bravo", version: "v1", platforms: ["Windows"], facts: { completeness: "wip" } },
  ];
  const wish = { a: { sawVersion: "v1", sawPlatforms: ["Windows"], sawDone: "partial" }, b: { sawVersion: "v1", sawPlatforms: ["Windows"], sawDone: "wip" }, gone: { sawVersion: "x" } };
  const first = wishlistNews(wish, games, { platform: "macOS" });
  assert.deepEqual(first.map((f) => [f.id, f.news]), [["a", ["is now playable start to finish", "now has a macOS version", "has a new version (v2)"]]]);
  // What's stored after showing it: the same check finds nothing new.
  const after = { ...wish, a: first[0].seen };
  assert.deepEqual(wishlistNews(after, games, { platform: "macOS" }), []);
  // Another computer's platform isn't news here.
  assert.deepEqual(wishlistNews({ b: { sawVersion: "v1", sawPlatforms: [], sawDone: "wip" } }, games, { platform: "Linux" }), []);
});

test("an older wishlist entry (no sawDone) records it quietly instead of announcing a playable game", async () => {
  const { wishlistNews } = await import("../src/watch.js");
  const r = wishlistNews({ a: { sawVersion: "v2", sawPlatforms: ["macOS"] } }, [{ id: "a", title: "Alpha", version: "v2", platforms: ["macOS"], facts: { completeness: "playable" } }], { platform: "macOS" });
  assert.equal(r.length, 1); assert.deepEqual(r[0].news, []); assert.equal(r[0].seen.sawDone, "playable");
});
