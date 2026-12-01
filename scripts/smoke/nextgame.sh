#!/bin/zsh
# Wave 2 smoke (Finding Your Next Game): a made-up five-game catalog, a fake Steam library with DOOM, and published steps
# with scan records. The hidden app checks Search By Feature, the Genre filter, Uses A Game You Have Installed, Surprise
# Me, Today's Pick, the ports table, the Scan Report, the screenshot viewer, the Deck badge and the gameplay video - and
# the network log proves nothing was asked of YouTube before Play was pressed. Throwaway profile; nothing launched.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/nextgame; rm -rf $W; mkdir -p $W/p $W/lib $W/xfer $W/data
F="$W/home/Library/Application Support/Steam/steamapps"; mkdir -p "$F/common/DOOM/base"
print -r -- '"AppState" { "appid" "2280" "name" "DOOM" "installdir" "DOOM" }' > "$F/appmanifest_2280.acf"
NOW=2026-11-20T00:00:00.000Z; SHA=$(printf 'doom' | shasum -a 256 | cut -c1-64)
game() { # id title console facts genres
  print -r -- "{\"id\":\"github:smoke/$1\",\"owner\":\"smoke\",\"repo\":\"$1\",\"repoHost\":\"github\",\"repoUrl\":\"https://github.com/smoke/$1\",\"slug\":\"$1\",\"title\":\"$2\",\"project\":\"$1\",\"console\":\"$3\",\"platforms\":[\"Windows\",\"macOS\"],\"version\":\"v1\",\"status\":\"latest\",\"updatedAt\":\"$NOW\",\"sources\":[\"finds\"],\"scan\":{\"at\":\"$NOW\",\"engine\":\"ClamAV 1.5.4/28181/Thu Nov 12 01:24:00 2026\",\"files\":1},\"facts\":$4,\"genres\":$5}"
}
Q='"completeness_quote":"You can play the whole game from start to finish."'
cat > $W/data/app-catalog.json <<JSON
{"schema":1,"generatedAt":"$NOW","sources":{},"games":[
$(game doom-port Doom "PC (Windows)" "{\"completeness\":\"playable\",$Q,\"video\":\"dQw4w9WgXcQ\",\"features\":{\"fps60\":\"Runs at 60 FPS or higher now.\"}}" '["Shooter"]'),
$(game doom-other "Doom (Other Port)" "PC (Windows)" "{\"completeness\":\"mostly\",$Q}" '["Shooter"]'),
$(game mk64 "Mario Kart 64" "Nintendo 64" "{\"completeness\":\"playable\",$Q,\"features\":{\"fps60\":\"Smooth 60 FPS racing on every track.\"}}" '["Racing","Party"]'),
$(game zelda "Zelda" "Nintendo 64" "{\"completeness\":\"playable\",$Q}" '["Adventure"]'),
$(game sf64 "Star Fox 64" "Nintendo 64" "{\"completeness\":\"playable\",$Q,\"features\":{\"widescreen\":\"Widescreen at any aspect ratio.\"}}" null)]}
JSON
node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1]));for(const g of d.games)g.iconUrl="https://example.invalid/"+g.repo+".png";require("fs").writeFileSync(process.argv[1],JSON.stringify(d))' $W/data/app-catalog.json
B="\"build\":{\"method\":\"release\",\"release_tag\":\"v1\",\"release_asset\":\"doom-mac.zip\",\"scanned\":{\"sha256\":\"$SHA\",\"size\":12345678,\"at\":\"$NOW\",\"engine\":\"ClamAV 1.5.4/28181/Thu Nov 12 01:24:00 2026\"}}"
print -r -- "{\"plans\":{\"github:smoke/doom-port\":{\"targets\":{\"macos-arm64\":{\"games\":[{\"game_title\":\"Doom\",$B}]},\"windows\":{\"games\":[{\"game_title\":\"Doom\",$B}]}}}}}" > $W/data/plans.json
print -r -- '{"games":[]}' > $W/data/finds.json
V=$(node -p 'require("./package.json").version')
cat > $W/p/settings.json <<JSON
{"lastVersion":"$V","findsFile":"$W/data/finds.json","installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
sed "s|__SHA__|$SHA|g" scripts/smoke/nextgame.js > $W/script.js
OUT=$(HOME=$W/home SMOKE_NETLOG=$W/net.log SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/script.js $W/p 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p'); print -r -- "${R:-RESULT-ERROR no result: $(print -r -- "$OUT" | tail -3)}"
# The network check: no YouTube (or Google video) request before Play, and the player asked for after it.
CLICK=$(print -r -- "$R" | sed -n 's/.*"clickAt": *\([0-9]*\).*/\1/p' | head -1)
YT='youtube|ytimg|googlevideo|doubleclick|google\.com'
BEFORE=$(awk -v t="${CLICK:-0}" '$1 < t' $W/net.log | grep -cE "$YT" || true); AFTER=$(awk -v t="${CLICK:-0}" '$1 >= t' $W/net.log | grep -cE 'youtube-nocookie\.com/embed/dQw4w9WgXcQ' || true)
print -r -- "network: ${BEFORE} YouTube request(s) before Play, ${AFTER} after; hosts seen before Play: $(awk -v t="${CLICK:-0}" '$1 < t {print $2}' $W/net.log | sed -E 's|^([a-z]+://[^/]*).*|\1|' | sort -u | tr '\n' ' ')"
[[ -n "$CLICK" && $BEFORE -eq 0 && $AFTER -ge 1 ]] && print -r -- "$R" | grep -q '"ok": *true'
