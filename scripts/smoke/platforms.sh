#!/bin/zsh
# New install targets smoke: iPhone (.ipa + sideloading steps), a new console (N64 how-to file) and a browser port
# (Play In Your Browser -> shell.openExternal, recorded, never opened). Hidden window, throwaway folders, no network.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/platforms; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; mkdir -p "$T/games/Console Games" "$T/xfer" $P
node scripts/smoke/platforms-prep.mjs "$T/games/Console Games"
cat > $P/settings.json <<JSON
{"installDir":"$T/games","transferDir":"$T/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"setupCount":0,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
sed "s|__T__|$T|g" scripts/smoke/platforms.js > $W/script.js
OUT=$(SMOKE_OPENED=$W/opened.txt SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $P 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
IPA="$T/games/Console Games/Pocket Cave - PC/PocketCave-iOS.ipa"; HOW="$T/games/Console Games/Pocket Cave - PC/HOW TO PUT IT ON YOUR IPHONE OR IPAD.txt"
N64="$T/games/Console Games/Cart Cave - PC/HOW TO PUT IT ON YOUR NINTENDO 64.txt"
print -r -- "OPENED: $(cat $W/opened.txt 2>/dev/null)"
print -r -- "$R" | grep -q '"ok": *true'
[[ "$(cat "$IPA")" == FAKE ]] && grep -q AltStore "$HOW" && grep -q SideStore "$HOW" && grep -q "flash cart" "$N64"
[[ "$(cat $W/opened.txt)" == "https://smoke.example.org/play/" ]]
echo "PLATFORMS SMOKE OK"
