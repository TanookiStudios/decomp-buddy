import { test } from "node:test";
import assert from "node:assert/strict";
import { findMoved } from "../src/moved.js";

const fake = (answers) => async (url) => { const hit = Object.entries(answers).find(([k]) => url.includes(k)); return hit ? new Response(JSON.stringify(hit[1])) : new Response("{}", { status: 404 }); };
test("Moved Projects Finder: GitLab first, then Codeberg, only the same owner/name, else null", async () => {
  assert.deepEqual(await findMoved("rolandhazoto/hua3", fake({ "gitlab.com/api/v4/projects/rolandhazoto%2Fhua3": { path_with_namespace: "rolandhazoto/hua3" } })), { host: "gitlab", url: "https://gitlab.com/rolandhazoto/hua3" });
  assert.deepEqual(await findMoved("a/b", fake({ "codeberg.org/api/v1/repos/a/b": { full_name: "A/B" } })), { host: "codeberg", url: "https://codeberg.org/a/b" });
  assert.equal(await findMoved("a/b", fake({ "gitlab.com/api/v4/projects/a%2Fb": { path_with_namespace: "someone/else" } })), null);
  assert.equal(await findMoved("a/b", fake({})), null);
  assert.equal(await findMoved("nope"), null);
});
