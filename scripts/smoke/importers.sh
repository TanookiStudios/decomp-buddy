#!/bin/zsh
# Import From Another Launcher smoke: made-up RecompLauncher and Quiver Launcher libraries in a throwaway home folder.
# The Installed card offers RecompLauncher; Bring Them Over adopts its games in place with play time, favorites and
# version; a missing folder and an unlisted project are skipped with reasons; Quiver's catalog app is matched through
# its public app list; a second import adds nothing twice.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/importers; rm -rf "${W:?}"; mkdir -p $W/profile $W/lib $W/xfer
H=$W/home; RL="$H/Library/Application Support/com.recomplauncher.app"; Q="$H/Library/Application Support/com.quiverlauncher.app"
G="$H/Games/Recomp Library"; mkdir -p "$RL" "$Q" "$G/2ship" "$G/unlisted" "$H/QApps/drmario" "$H/QApps/z64"
printf 'x' > "$G/2ship/2ship.exe"; printf 'x' > "$H/QApps/drmario/DrMario.exe"; printf 'x' > "$H/QApps/z64/Zelda64Recompiled.exe"
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$W/lib\",\"transferDir\":\"$W/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false,\"nudgedAt\":[3,7,10,20,30,40,50,60,70,80,90,100]}" > $W/profile/settings.json
S=$(node -p 'Math.floor(Date.UTC(2026,10,30,12)/1000)')
cat > "$RL/library.json" <<JSON
{"format":4,"installed":{
 "2ship":{"id":"2ship","name":"2 Ship 2 Harkinian","repo":"HarbourMasters/2ship2harkinian","tag":"5.0.1","path":"$G/2ship","exe":"2ship.exe","played_secs":7200,"last_played":$((S+7200)),"sessions":[[$S,7200]],"args":"--fullscreen"},
 "gone":{"id":"gone","name":"Gone Game","repo":"HarbourMasters/2ship2harkinian","path":"$H/NotThere/gone"},
 "unlisted":{"id":"unlisted","name":"Unlisted Thing","repo":"nobody/not-a-real-project","path":"$G/unlisted"}},
 "settings":{"ui":{"favs":["2ship"]}}}
JSON
echo "{\"path\":\"$H/QApps\"}" > "$Q/apps-folder.json"
echo '[{"id":"q1","slug":"dr-mario-drmarionesrecomp"},{"id":"github:Zelda64Recomp/Zelda64Recomp","custom":{"provider":"github","repository":"Zelda64Recomp/Zelda64Recomp","name":"Z64"}}]' > "$Q/library.json"
echo '{"q1":{"folder":"drmario","version":"v1.3.1","playTime":600},"github:Zelda64Recomp/Zelda64Recomp":{"folder":"z64","version":"v1.2.0"}}' > "$Q/installs.json"
cat > $W/script.js <<JS
const out = {};
for (let i = 0; i < 150 && !(catalog?.games?.length > 1000); i++) await wait(200);
showView("library"); await renderLibrary(); await wait(800);
const card = \$("importBanner"); out.card = card.hidden ? null : card.textContent.replace(/\\s+/g, " ").trim();
card.querySelector('[data-ib="go"]').click();
for (let i = 0; i < 100 && !/Brought over|No games|Couldn't/.test(\$("importBannerState").textContent); i++) await wait(200);
out.rlResult = \$("importBannerState").textContent;
const q = await window.buddy.importRun({ key: "quiver" }); out.quiver = q.imported.map((x) => x.title); out.quiverSkipped = q.skipped;
const again = await window.buddy.importRun({ key: "recomplauncher" }); out.againImported = again.imported.length;
const lib = await window.buddy.libraryList(); const ship = lib.find((g) => /2ship2harkinian/i.test(g.repo || ""));
out.ship = ship && { tag: ship.tag, playMinutes: ship.playMinutes, days: Object.keys(ship.playByDay || {}).length, tags: ship.tags, launchArgs: ship.launchArgs, folder: ship.folder, exe: !!ship.exe, adopted: ship.adopted };
out.libCount = lib.length; out.found = await window.buddy.importFind();
const ok = /Found 3 games in RecompLauncher/.test(out.card || "") && /Brought over 1 game from RecompLauncher/.test(out.rlResult)
  && /Gone Game \\(Its folder isn't there/.test(out.rlResult) && /Unlisted Thing \\(Decomp Buddy doesn't list this one\\)/.test(out.rlResult)
  && out.ship?.tag === "5.0.1" && out.ship.playMinutes === 120 && out.ship.days === 1 && out.ship.tags.includes("Favorites") && out.ship.launchArgs === "--fullscreen"
  && out.ship.folder === "$G/2ship" && out.ship.exe && out.ship.adopted
  && out.quiver.length === 2 && out.quiver.some((t) => /Dr\\. Mario/.test(t)) && out.againImported === 0 && out.libCount === 3;
return { ok, ...out };
JS
OUT=$(HOME=$H SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
[[ -f "$G/2ship/decomp-buddy.json" && ! -f "$G/unlisted/decomp-buddy.json" ]] || { echo "FAIL: manifest files on disk"; exit 1; }
echo "PASS"
