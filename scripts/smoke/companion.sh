#!/bin/zsh
# Companion Files smoke (Maddie's spec, 3 Dec 2026): an add-on offers sources for a Companion File row; one press on
# Decomp Buddy's own button downloads it, a dead source falls through to the next, a wrong file is refused (the row
# stays empty and Try Another Source appears), BitTorrent brings the right one, and it passes the Choose… checks.
# Offering for a game row, or from a website the add-on may not use, is refused.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/companion; rm -rf "${W:?}"; mkdir -p $W/profile $W/lib $W/xfer
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$W/lib\",\"transferDir\":\"$W/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false,\"nudgedAt\":[3,7,10,20,30,40,50,60,70,80,90,100]}" > $W/profile/settings.json
node scripts/smoke/companion-serve.mjs $W/serve.json & SERVE=$!
trap 'kill $SERVE 2>/dev/null' EXIT
for i in {1..50}; do [[ -s $W/serve.json ]] && break; sleep 0.2; done
eval "$(node -e 'const s=require(process.argv[1]);for(const[k,v]of Object.entries(s))console.log(`${k.toUpperCase()}=${JSON.stringify(v)}`)' $W/serve.json)"
cat > $W/script.js <<JS
const out = { sawProgress: false };
await window.buddy.addonsDevAdd("$PWD/scripts/smoke/addon-fixtures/companion-test"); await loadAddons();
const pack = { label: "HD Texture Pack", description: "The free HD textures the project links to.", kind: "companion", accepted_formats: [".zip"], expected_region: "any", required_version: null,
  expected_hashes: [{ algo: "sha1", value: "$SHA1" }], expected_size: null, expected_serial: null, expected_filename: null, how_provided: "folder", drop_into: "Mods" };
const game = { ...pack, label: "Your Game File", kind: "game", expected_hashes: [], drop_into: "." };
games = [{ id: "g1", url: "https://github.com/x/alpha", ok: true, game_title: "Alpha", console: "Nintendo 64", method: "release", game_files: [pack, game] }];
showView("setup"); renderGames(); await wait(2000);
const step = async (n, row, sources) => {
  await window.buddy.addonsStorageSet("companion-test", "go", { step: n, gameId: "g1", row, sources });
  for (let i = 0; i < 60; i++) { const r = await window.buddy.addonsStorageGet("companion-test", "res" + n); if (r) return r; await wait(150); }
  return "no answer";
};
const rowEl = () => document.querySelector('#games .file[data-i="0"]');
const btn = (act) => rowEl()?.querySelector('[data-act="' + act + '"]');
const untilIdle = async () => { for (let i = 0; i < 300; i++) { if (rowEl()?.querySelector(".cfProgress") || companion.get("g1:0")?.progress?.received > 0) out.sawProgress = true; if (!btn("cfstop") && !companion.get("g1:0")?.busy) return; await wait(100); } };
out.gameRow = await step(1, 1, [{ url: "$BASE/good.zip" }]);
out.offered = await step(2, 0, [{ url: "https://evil.example.net/p.zip" }, { url: "$BASE/missing.zip" }, { url: "$BASE/wrong.zip", name: "wrong.zip" }, { url: "$MAGNET" }]);
await wait(300);
out.button = btn("cfget")?.textContent.trim() || null;
out.gameRowHasButton = !!document.querySelector('#games .file[data-i="1"] [data-act="cfget"]');
btn("cfget").click(); await wait(200); await untilIdle();
out.afterWrong = { filled: !!picks.get("g1")?.[0], error: rowEl().querySelector('[role="alert"]')?.textContent.trim() || null, retry: btn("cfget")?.textContent.trim() || null };
btn("cfget").click(); await wait(200); await untilIdle(); await wait(500);
const v = verifications.get("g1:0") || {};
out.afterTorrent = { filled: picks.get("g1")?.[0] || null, check: v.status, summary: v.summary, button: btn("cfget")?.textContent.trim() || null };
const ok = /Companion File row/.test(out.gameRow.error || "") && out.offered.ok?.sources === 3 && out.offered.ok.dropped.length === 1
  && out.button === "Get It From Pack Finder" && !out.gameRowHasButton && out.sawProgress
  && !out.afterWrong.filled && /isn't the right one/.test(out.afterWrong.error || "") && out.afterWrong.retry === "Try Another Source"
  && /companion-files/.test(out.afterTorrent.filled || "") && /good\.zip$/.test(out.afterTorrent.filled || "") && out.afterTorrent.check === "match" && !out.afterTorrent.button;
return { ok, ...out };
JS
OUT=$(DECOMP_TEST_COMPANION=1 DECOMP_TEST_TORRENT_PEER=$PEER SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
echo "PASS"
