import { test } from "node:test";
import assert from "node:assert/strict";
import { pickPings } from "../src/pings.js";

test("pickPings: catalog repos only, oldest first, once each, capped; stale and unknown ones are dropped", () => {
  const now = 10 * 864e5, keys = ["github:a/one", "github:b/two", "github:c/three", "github:old/game", "gitlab:g/lab"];
  const rows = [
    { repo: "B/Two", pinged_at: now - 5000 }, { repo: "a/one", pinged_at: now - 9000 }, { repo: "a/one", pinged_at: now - 1000 },
    { repo: "new/project", pinged_at: now - 8000 }, { repo: "old/game", pinged_at: now - 2 * 864e5 }, { repo: "c/three", pinged_at: now - 100 },
    { repo: "g/lab", host: "gitlab", pinged_at: now - 50 }, { repo: "../../etc", pinged_at: now }];
  assert.deepEqual(pickPings(rows, keys, { now, max: 2 }), { run: ["a/one", "b/two"], drop: ["old/game", "new/project"] });
  assert.deepEqual(pickPings(rows, keys, { now }).run, ["a/one", "b/two", "c/three", "g/lab"]);
  assert.deepEqual(pickPings([], keys, { now }), { run: [], drop: [] });
});
