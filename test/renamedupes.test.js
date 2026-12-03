import { test } from "node:test";
import assert from "node:assert/strict";
import { collapseRenamed, carrySlugs } from "../src/renamedupes.js";

const g = (full, extra = {}) => { const [owner, repo] = full.split("/"); return { id: `github:${full}`, owner, repo, sources: ["a"], platforms: ["Windows"], ...extra }; };

test("a project listed under its old and new name becomes one card: the current name, when both can be installed", () => {
  const games = [g("aikatore/recvx-enhanced-recomp", { sources: ["finds"], platforms: ["Linux"] }), g("aikatore/recvx-enhanced-port"), g("other/thing")];
  const r = collapseRenamed(games, { "aikatore/recvx-enhanced-recomp": "aikatore/recvx-enhanced-port" }, () => true);
  assert.deepEqual(r.games.map((x) => x.repo), ["recvx-enhanced-port", "thing"]);
  assert.deepEqual(r.folded, [{ from: "github:aikatore/recvx-enhanced-recomp", to: "github:aikatore/recvx-enhanced-port" }]);
  assert.deepEqual(r.games[0].sources.sort(), ["a", "finds"]); assert.deepEqual(r.games[0].platforms.sort(), ["Linux", "Windows"]);
});

test("three names, one project; the card with install steps wins over the newer name; case never matters", () => {
  const games = [g("tetrisgm/RidgeRacerType4Modernized"), g("tetrisgm/RidgeRacerType4Recomp", { plan: 1 }), g("RidgeRacerForever/RidgeRacerType4Modernized")];
  const renamed = { "tetrisgm/ridgeracertype4modernized": "RidgeRacerForever/RidgeRacerType4Modernized", "tetrisgm/ridgeracertype4recomp": "RidgeRacerForever/RidgeRacerType4Modernized" };
  const r = collapseRenamed(games, renamed, (x) => !!x.plan);
  assert.deepEqual(r.games.map((x) => x.id), ["github:tetrisgm/RidgeRacerType4Recomp"]);
  assert.equal(r.folded.length, 2);
});

test("a rename with only one listing, GitLab projects and nothing renamed are left alone", () => {
  const games = [g("old/name"), { id: "gitlab:g/p", owner: "g", repo: "p", repoHost: "gitlab" }, g("x/y")];
  const r = collapseRenamed(games, { "old/name": "new/name", "g/p": "x/y" }, () => true);
  assert.equal(r.games.length, 3); assert.equal(r.folded.length, 0);
});

test("the old page addresses of folded and kept cards forward to the kept card; one still in use is left alone", () => {
  const out = [{ id: "github:a/new", slug: "game-ps2-a" }, { id: "github:a/new#Two", slug: "game-two-ps2" }, { id: "github:z/z", slug: "game-ps2-a-recomp" }];
  const prev = [
    { id: "github:a/old", slug: "game-ps2-a-recomp" }, // now another game's address: not forwarded
    { id: "github:a/old#Two", slug: "game-two-ps2-a-old" },
    { id: "github:a/new", slug: "game-ps2-a-port" },
    { id: "github:a/old-x", slug: "unrelated" }, // shares the start of the name only
  ];
  carrySlugs(out, prev, [{ from: "github:a/old", to: "github:a/new" }]);
  assert.deepEqual(out[0].formerSlugs, ["game-ps2-a-port"]);
  assert.deepEqual(out[1].formerSlugs, ["game-two-ps2-a-old"]);
  assert.equal(out[2].formerSlugs, undefined);
});
