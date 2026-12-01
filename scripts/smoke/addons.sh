#!/bin/zsh
# Add-ons smoke: the sample add-on installed from its folder, a wall-testing add-on loaded as a developer folder, a
# program-carrying add-on refused, screens and a game-page panel working through the SDK, switch off and forget.
# Needs the internet once (Wall Test fetches decompbuddy.com/robots.txt through the app, the one site it names).
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/addons; rm -rf $W; mkdir -p $W/profile $W/lib $W/xfer
V=$(node -p 'require("./package.json").version')
cat > $W/profile/settings.json <<JSON
{"lastVersion":"$V","installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
sed "s|__ROOT__|$PWD|g" scripts/smoke/addons.js > $W/script.js
OUT=$(SMOKE_SHOT=$W/screen.png SMOKE_OPENED=$W/opened.txt SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
[[ -s $W/opened.txt ]] && { echo "FAIL: something was opened in the browser: $(cat $W/opened.txt)"; exit 1; }
[[ -f $W/profile/addons/play-log/addon.json ]] || { echo "FAIL: Play Log isn't in the profile's add-ons folder"; exit 1; }
echo "PASS"
