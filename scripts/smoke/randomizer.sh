#!/bin/zsh
# Randomizer smoke: a fabricated game with a randomizer quote; its page and the Browse filter. Hidden window.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/randomizer; rm -rf $W; mkdir -p $W/lib $W/xfer $W/p
cat > $W/p/settings.json <<JSON
{"installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"lastVersion":"0.31.0","nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
cp scripts/smoke/randomizer.js $W/run.js
OUT=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/run.js $W/p 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
print -r -- "$R" | grep -q '"ok": *true'
