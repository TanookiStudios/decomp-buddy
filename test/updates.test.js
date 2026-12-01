import test from "node:test";
import assert from "node:assert/strict";
import { updateFailed } from "../src/updates.js";

test("an update downloaded but still not installed after a restart counts as failed", () => {
  assert.equal(updateFailed("0.33.0", "0.32.4"), true);
  assert.equal(updateFailed("0.33.0", "0.33.0"), false);
  assert.equal(updateFailed("0.33.0", "0.34.0"), false);
  assert.equal(updateFailed(undefined, "0.33.0"), false);
});

test("pickNews: the empty news.json the site ships ({\"items\":[]}) shows nothing; the first item that applies shows", async () => {
  const { pickNews } = await import("../src/updates.js");
  assert.equal(pickNews({ items: [] }, { version: "0.34.5" }), null);
  assert.equal(pickNews(null, { version: "0.34.5" }), null);
  const doc = { items: [{ id: "old", text: "Gone", until: "2026-01-01" }, { id: "spot", text: "Developer Spotlight: meet the team", url: "https://decompbuddy.com/blog/x" }, { id: "b", text: "Later" }] };
  assert.deepEqual(pickNews(doc, { version: "0.34.5", now: Date.parse("2026-12-01") }), { id: "spot", text: "Developer Spotlight: meet the team", url: "https://decompbuddy.com/blog/x" });
  assert.equal(pickNews(doc, { version: "0.34.5", now: Date.parse("2026-12-01"), dismissed: ["spot"] }).id, "b");
});
