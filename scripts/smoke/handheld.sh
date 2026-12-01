#!/bin/zsh
# ROG Ally And Legion Go Mode smoke: a first run as a ROG Ally (Big Picture Mode at 125%) and as an ordinary PC
# (nothing changes). The BIOS model comes from DECOMP_HANDHELD_MODEL. Hidden window, throwaway profile.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/handheld
for CASE in "ROG Ally RC71L_RC71L:true" "OptiPlex 7090:false"; do
  rm -rf $W; mkdir -p $W/lib $W/xfer $W/p
  cat > $W/p/settings.json <<JSON
{"installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"lastVersion":"0.31.0","nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
  sed -e "s/SMOKE_WANT/${CASE##*:}/" scripts/smoke/handheld.js > $W/run.js
  OUT=$(DECOMP_HANDHELD_MODEL="${CASE%:*}" SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/run.js $W/p 2>&1 || true)
  R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
  print -r -- "$R" | grep -q '"ok": *true'
done
