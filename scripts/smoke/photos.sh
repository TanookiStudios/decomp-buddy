#!/bin/zsh
# Photo Mode Folder smoke. 1) The app's own afterPlay on a fake game whose folder has an old texture, a texture pack
# and two new screenshots, plus a new screenshot in its user folder (HOME is a throwaway): the three new ones must be
# copied to the (throwaway) Pictures folder, the originals left in place. 2) The hidden app: the game page's Photos
# button opens that folder, the switch in Settings is on to start. Nothing is launched; no real folder is touched.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/photos; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; H=$W/home; PICS=$W/Pictures; mkdir -p "$T/lib" "$T/xfer" $P $H $PICS
G="$T/lib/Zqx Photo Game - N64"; mkdir -p "$G/Zqx.app/Contents/MacOS" "$G/screens" "$G/mods/hd" "$G/assets"
head -c 20000 /dev/urandom > "$G/Zqx.app/Contents/MacOS/x"; chmod +x "$G/Zqx.app/Contents/MacOS/x"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","target":"macos-arm64","repo":"x/zqxphotogame","repoUrl":"https://github.com/x/zqxphotogame","release":{"tag":"v1","url":"u","files":[]},"folder":"Zqx Photo Game - N64","status":"ready","statusDetail":"","plan":{"game_title":"Zqx Photo Game","console":"Nintendo 64","build":{"method":"release","executable":"Zqx.app"},"game_files":[],"notes":[]}}
JSON
head -c 3000 /dev/urandom > "$G/assets/title.png"; touch -t 202001010000 "$G/assets/title.png"   # the game's own, old
SINCE=$(( $(date +%s) * 1000 - 5000 ))
head -c 4000 /dev/urandom > "$G/mods/hd/link.png"                                                 # a texture pack
head -c 5000 /dev/urandom > "$G/screens/shot-001.png"; head -c 6000 /dev/urandom > "$G/photo.jpg"  # taken while playing
mkdir -p "$H/Library/Application Support/ZqxPhotoGame/Screenshots"; head -c 7000 /dev/urandom > "$H/Library/Application Support/ZqxPhotoGame/Screenshots/photo-mode.png"
V=$(node -p 'require("./package.json").version')
cat > $P/settings.json <<JSON
{"lastVersion":"$V","installDir":"$T/lib","transferDir":"$T/xfer","sawLegal":true,"sawWhere":true,"syncAsked":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
export DECOMP_HEADLESS=1 DECOMP_NO_LAUNCH=1 DECOMP_PICTURES_DIR=$PICS
OUT=$(HOME=$H npx electron scripts/smoke/photos-main.mjs $P "$G" $SINCE 2>&1 | grep '^RESULT' || true); print -r -- "$OUT"
D="$PICS/Decomp Buddy/Zqx Photo Game"
GOT=$(ls "$D" 2>/dev/null | sort | tr '\n' ' '); echo "copied: $GOT"
[[ "$GOT" == "photo-mode.png photo.jpg shot-001.png " ]] || { echo "FAIL: expected the three new pictures"; exit 1; }
for f in "$G/photo.jpg" "$G/screens/shot-001.png" "$H/Library/Application Support/ZqxPhotoGame/Screenshots/photo-mode.png"; do [[ -f $f ]] || { echo "FAIL: original moved: $f"; exit 1; }; done
cmp -s "$G/photo.jpg" "$D/photo.jpg" || { echo "FAIL: copy differs"; exit 1; }
grep -q '"photos": 3' "$G/decomp-buddy.json" || { echo "FAIL: manifest has no photo count"; exit 1; }
echo "afterPlay copied 3, originals in place, manifest counts them"
cp scripts/smoke/photos.js $W/script.js
OUT=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
