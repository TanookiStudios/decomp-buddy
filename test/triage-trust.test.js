import { test } from "node:test";
import assert from "node:assert/strict";
import { trustGuessOnly } from "../scripts/triage.mjs";

// Real reasons from the sorter (30 Nov 2026). Stars and who the author is never count; real problems still do.
test("a hide that's only stars or the author is refused", () => {
  for (const r of [
    "held for safety: 0 stars, and the README says the Windows alpha is a tester preview, not a way to play the game through.",
    "Held for safety: a near-empty repo ships a large ready-made program with nothing vouching for it.",
    "held for safety: 1 star, no known author, and a tiny repo that ships a ready-made program.",
    "Zero-star account shipping two setup.exe files; can't verify.",
    "Unfamiliar account with an AI-made site and four installer variants; can't verify.",
  ]) assert.equal(trustGuessOnly(r, { hasDownload: true }), true, r);
  // A thin README only counts against a project with nothing to download.
  assert.equal(trustGuessOnly("Held for safety: tiny repo with a placeholder README ships a large ready-made program, 2 stars.", { hasDownload: true }), true);
  assert.equal(trustGuessOnly("Held for safety: tiny repo with a placeholder README ships a large ready-made program, 2 stars."), false);
});

test("real problems still hide, even when they also mention stars or accounts", () => {
  for (const r of [
    "Same name as a project already listed, random account, README pushing a download link.",
    "Looks like malware bait: random account, README pushes a zip download link, no releases.",
    "A fork sharing its name with a project Decomp Buddy already lists under another account.",
    "held for safety: small account, bare q3.exe, and the README says it ships the original Quake III taunt sound files.",
    "Near-identical twin account; possible bait.",
    "Empty repo with no README and 0 stars.",
  ]) assert.equal(trustGuessOnly(r, { hasDownload: true }), false, r);
});
