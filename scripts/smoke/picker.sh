#!/bin/zsh
# Full Controller Setup smoke: the app's own file browser, driven like a controller would. Hidden window, throwaway
# folders; the harness never shows a system Open / Save window.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/picker; rm -rf $W; mkdir -p $W/lib $W/xfer $W/p $W/files/Zelda
printf x > $W/files/game.z64; printf x > $W/files/notes.txt
cat > $W/p/settings.json <<JSON
{"installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"lastVersion":"0.31.0","nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
sed "s|SMOKE_DIR|\"$W/files\"|g" scripts/smoke/picker.js > $W/run.js
OUT=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/run.js $W/p 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
print -r -- "$R" | grep -q '"ok": *true'
