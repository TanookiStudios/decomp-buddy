#!/bin/zsh
# Game Setup add-on panel smoke: a setupPanel add-on shows above the file rows, sees the rows, and offers a file for a
# row. Nothing is attached until the player says yes; then it is checked exactly like Choose… (same verify, same badge).
# A made-up ref, another add-on's ref and a "no" all leave the row alone.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/setupattach; rm -rf "${W:?}"; mkdir -p $W/profile $W/lib $W/xfer $W/files
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$W/lib\",\"transferDir\":\"$W/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false,\"nudgedAt\":[3,7,10,20,30,40,50,60,70,80,90,100]}" > $W/profile/settings.json
printf 'the right game file' > $W/files/good.bin; printf 'some other file' > $W/files/other.bin
SHA=$(shasum -a 1 $W/files/good.bin | cut -c1-40)
cat > $W/script.js <<JS
const out = {};
await window.buddy.addonsDevAdd("$PWD/scripts/smoke/addon-fixtures/setup-test"); await window.buddy.addonsDevAdd("$PWD/scripts/smoke/addon-fixtures/wall-test");
await loadAddons();
const file = { label: "Your Game File", description: "The game.", kind: "game", accepted_formats: [".bin"], expected_region: "any", required_version: null,
  expected_hashes: [{ algo: "sha1", value: "$SHA" }], expected_size: null, expected_serial: null, expected_filename: null, how_provided: "folder", drop_into: "." };
games = [{ id: "g1", url: "https://github.com/x/alpha", ok: true, game_title: "Alpha", console: "Nintendo 64", method: "release", game_files: [file] }];
showView("setup"); renderGames(); await wait(2500);
const panel = document.querySelector("#setupAddons .addonPanel");
out.panelTitle = panel?.querySelector("h3")?.textContent.trim();
out.panelAboveRows = !!panel && !!(panel.compareDocumentPosition(document.querySelector("#games .file")) & Node.DOCUMENT_POSITION_FOLLOWING);
out.first = await window.buddy.addonsStorageGet("setup-test", "first");
const good = await window.buddy.addonsTestRef("setup-test", "$W/files/good.bin"), other = await window.buddy.addonsTestRef("setup-test", "$W/files/other.bin");
const wallRef = await window.buddy.addonsTestRef("wall-test", "$W/files/good.bin");
const step = async (n, gameId, row, fileRef, answer) => {
  await window.buddy.addonsStorageSet("setup-test", "go", { step: n, gameId, row, file: fileRef });
  for (let i = 0; i < 60; i++) { if (answer && \$("addonAttach").open) { out["asked" + n] = \$("addonAttachWhat").textContent; \$(answer === "yes" ? "addonAttachYes" : "addonAttachNo").click(); answer = null; }
    const r = await window.buddy.addonsStorageGet("setup-test", "res" + n); if (r) return r; await wait(200); }
  return "no answer";
};
out.forged = await step(1, "g1", 0, "0".repeat(32));
out.othersRef = await step(2, "g1", 0, wallRef);
out.noRow = await step(3, "g1", 5, good);
out.saidNo = await step(4, "g1", 0, good, "no");
out.pickAfterNo = picks.get("g1")?.[0] || null;
out.saidYes = await step(5, "g1", 0, good, "yes");
out.pickAfterYes = picks.get("g1")?.[0] || null;
out.badge = document.querySelector('#games .file[data-i="0"] .verify')?.textContent.trim();
// Choose… for the other file, the player's own way: the same check gives the same kind of answer.
await usePick(games[0], 0, "$W/files/other.bin"); out.chooseOther = verifications.get("g1:0")?.status;
out.attachOther = await step(6, "g1", 0, other, "yes");
await wait(500); out.changed = await window.buddy.addonsStorageGet("setup-test", "changed");
const ok = out.panelTitle?.startsWith("Setup Helper") && out.panelAboveRows && out.first?.[0]?.rows?.[0]?.label === "Your Game File"
  && /isn't a file this add-on/.test(out.forged.error || "") && /isn't a file this add-on/.test(out.othersRef.error || "") && /no such row/.test(out.noRow.error || "")
  && out.saidNo.ok === null && out.pickAfterNo === null && /Setup Test.*good\.bin.*Your Game File.*Alpha/.test(out.asked4 || "")
  && out.saidYes.ok?.check === "match" && out.pickAfterYes === "$W/files/good.bin" && /✓/.test(out.badge || "")
  && out.chooseOther === "mismatch" && out.attachOther.ok?.check === out.chooseOther && out.changed?.[0]?.rows?.[0]?.filled === true;
return { ok, ...out, first: !!out.first, changed: !!out.changed };
JS
OUT=$(DECOMP_TEST_FILE_REFS=1 SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
echo "PASS"
