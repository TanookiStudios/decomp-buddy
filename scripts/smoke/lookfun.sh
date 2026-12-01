#!/bin/zsh
# Wave 4 Make It Yours smoke: Dyslexia-Friendly Font, the Spooky / Snowy looks and their one-time card (the day is
# pinned to 15 October), Mascot Moments and the Retro Startup Sound (rendered silently, never played). Throwaway
# profile; nothing is launched and no sound comes out.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/lookfun; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; mkdir -p "$T/lib" "$T/xfer" $P
V=$(node -p 'require("./package.json").version')
cat > $P/settings.json <<JSON
{"lastVersion":"$V","installDir":"$T/lib","transferDir":"$T/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
cp scripts/smoke/lookfun.js $W/script.js
OUT=$(DECOMP_TODAY=2026-10-15 SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
