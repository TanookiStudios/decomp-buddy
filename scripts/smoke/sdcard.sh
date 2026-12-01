#!/bin/zsh
# Copy To SD Card smoke: a fake Switch game and a fake SD card (a folder, via DECOMP_SD_ROOTS); checks what landed on
# the card afterwards. Hidden window, throwaway folders.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/sdcard; rm -rf $W; mkdir -p "$W/lib/Console Games" $W/xfer $W/p $W/SWITCHSD
G="$W/lib/Console Games/Cave Story - Switch"; mkdir -p "$G/data"
printf 'NRO0' > "$G/CaveStory.nro"; printf 'map' > "$G/data/map.bin"; printf 'steps' > "$G/HOW TO PUT IT ON YOUR NINTENDO SWITCH.txt"; printf 'png' > "$G/artwork.png"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","target":"switch","repo":"x/cave","repoUrl":"u","release":{"tag":"v1","url":"u","files":[]},"folder":"Cave Story - Switch","status":"console","statusDetail":"","plan":{"game_title":"Cave Story","console":"Nintendo Switch","build":{"method":"release"},"game_files":[],"notes":[]}}
JSON
A="$W/lib/Alpha - N64"; mkdir -p "$A/Alpha.app/Contents/MacOS"; head -c 20000 /dev/urandom > "$A/Alpha.app/Contents/MacOS/x"; chmod +x "$A/Alpha.app/Contents/MacOS/x"
cat > "$A/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","target":"macos-arm64","repo":"x/alpha","repoUrl":"u","release":{"tag":"v1","url":"u","files":[]},"folder":"Alpha - N64","status":"ready","statusDetail":"","plan":{"game_title":"Alpha","console":"Nintendo 64","build":{"method":"release","executable":"Alpha.app"},"game_files":[],"notes":[]}}
JSON
cat > $W/p/settings.json <<JSON
{"installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"lastVersion":"0.31.0","nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
OUT=$(DECOMP_SD_ROOTS=$W/SWITCHSD SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh scripts/smoke/sdcard.js $W/p 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
ON=$(cd $W/SWITCHSD && find . -type f | sort | tr '\n' ' '); print -r -- "ON THE CARD: $ON"
print -r -- "$R" | grep -q '"ok": *true'
[[ "$ON" == "./switch/Cave Story/CaveStory.nro ./switch/Cave Story/HOW TO PUT IT ON YOUR NINTENDO SWITCH.txt ./switch/Cave Story/data/map.bin " ]]
