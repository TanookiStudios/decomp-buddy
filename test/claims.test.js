import { test } from "node:test";
import assert from "node:assert/strict";
import { validateClaim, claimArt, applyClaims, applyWinners } from "../src/claims.js";

const R = "Dev/Game";
const ok = (o) => validateClaim(JSON.stringify(o), R);

test("a valid claim is accepted and its links normalized", () => {
  const r = ok({ title: "Super Game 64", description: "A native PC port.\nRuns at 60 FPS.", art: "assets/cover.png", install_notes: "Put your ROM next to the program.", discord: "https://discord.com/invite/abc123", video: "https://youtu.be/dQw4w9WgXcQ" });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.claim, { title: "Super Game 64", description: "A native PC port.\nRuns at 60 FPS.", art: "https://raw.githubusercontent.com/Dev/Game/HEAD/assets/cover.png",
    install_notes: "Put your ROM next to the program.", discord: "https://discord.gg/abc123", video: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
});

test("HTML, Markdown, a remote image, an over-long description, http links and unknown fields are rejected", () => {
  assert.equal(ok({ description: "Nice <script>alert(1)</script>" }).ok, false);
  assert.equal(ok({ description: "Click [here](https://evil.example)" }).ok, false);
  assert.equal(ok({ title: "Two\nlines" }).ok, false);
  assert.equal(ok({ art: "https://evil.example/cover.png" }).ok, false);
  assert.equal(ok({ art: "https://raw.githubusercontent.com/Other/Game/main/cover.png" }).ok, false);
  assert.equal(ok({ art: "../../etc/cover.png" }).ok, false);
  assert.equal(ok({ art: "cover.svg" }).ok, false);
  assert.equal(ok({ description: "x".repeat(5000) }).ok, false);
  assert.equal(ok({ title: "y".repeat(81) }).ok, false);
  assert.equal(ok({ discord: "http://discord.gg/abc123" }).ok, false);
  assert.equal(ok({ discord: "https://discord.evil.example/abc" }).ok, false);
  assert.equal(ok({ video: "https://vimeo.com/123" }).ok, false);
  assert.equal(ok({ title: "Fine", website: "https://x" }).ok, false);
  assert.equal(ok({}).ok, false);
  assert.equal(validateClaim("{not json", R).ok, false);
  assert.equal(validateClaim(JSON.stringify({ description: "x" }) + " ".repeat(10_001), R).ok, false);
});

test("claimArt: same repo only", () => {
  assert.equal(claimArt("https://raw.githubusercontent.com/dev/game/main/a.jpg", R), "https://raw.githubusercontent.com/dev/game/main/a.jpg");
  assert.equal(claimArt("./art/my cover.webp", R), "https://raw.githubusercontent.com/Dev/Game/HEAD/art/my%20cover.webp");
  assert.equal(claimArt("/abs.png", R), null);
});

test("applyClaims verifies the game, keeps its old page address when the title changes; applyWinners marks months", () => {
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const games = [{ id: "github:dev/game", owner: "Dev", repo: "Game", title: "game", console: "Nintendo 64", iconUrl: "old.png" }, { id: "github:x/y", owner: "x", repo: "y", title: "Y", console: "PC" }];
  const n = applyClaims(games, { "dev/game": { title: "Super Game 64", description: "Hi", discord: "https://discord.gg/abc", art: "https://raw.githubusercontent.com/Dev/Game/HEAD/c.png" } }, slug);
  assert.equal(n, 1);
  assert.equal(games[0].verified, true); assert.equal(games[0].title, "Super Game 64"); assert.equal(games[0].iconUrl, "https://raw.githubusercontent.com/Dev/Game/HEAD/c.png");
  assert.deepEqual(games[0].formerSlugs, ["game-nintendo-64", "game-nintendo-64-dev"]);
  assert.deepEqual(games[0].claim, { description: "Hi", discord: "https://discord.gg/abc" });
  assert.equal(games[1].verified, undefined);
  applyWinners(games, { months: [{ month: "2026-10", game: "github:dev/game" }, { month: "2026-11", game: "GITHUB:dev/game" }, { month: "bad", game: "github:x/y" }] });
  assert.deepEqual(games[0].monthWinner, ["2026-11", "2026-10"]);
  assert.equal(games[1].monthWinner, undefined);
});

test("buildClaims keeps a claim's first date, and drops a reverted file version until it changes", async () => {
  const { buildClaims } = await import("../src/claims.js");
  const found = { "Dev/Game": { claim: { title: "A" }, sha: "s2" }, "x/y": { claim: { title: "B" }, sha: "s1" }, "q/r": { claim: { title: "C" }, sha: "s9" } };
  const out = buildClaims(found, { "x/y": { sha: "s1", at: "2026-11-01" }, "dev/game": { sha: "s1", at: "2026-10-01" } }, [{ repo: "Q/R", sha: "s9" }, { repo: "dev/game", sha: "s1" }], "NOW");
  assert.deepEqual(out, { "dev/game": { title: "A", sha: "s2", at: "NOW" }, "x/y": { title: "B", sha: "s1", at: "2026-11-01" } });
});
