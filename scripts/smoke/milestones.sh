#!/bin/zsh
# Milestones smoke: four fake games with fabricated play history (N64 over its 10 minutes, Genesis under it, a
# PlayStation game played this year only), a Dreamcast stamp kept from a game that's gone, the day pinned to
# 30 November 2026. The hidden app shows three challenges, the stamps, the year card ("Since ..."), and saves the
# card as a PNG through the app's own Save window. SMOKE_SHOT keeps a picture of the screen.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/milestones; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; mkdir -p "$T/lib" "$T/xfer" $P
game() { # name console playByDay
  local G="$T/lib/$1"; mkdir -p "$G/$1.app/Contents/MacOS"; head -c 20000 /dev/urandom > "$G/$1.app/Contents/MacOS/x"; chmod +x "$G/$1.app/Contents/MacOS/x"
  cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-03-01T00:00:00.000Z","lastPlayed":"2026-11-20T10:00:00.000Z","playByDay":$3,"target":"macos-arm64","repo":"x/$1","repoUrl":"https://github.com/x/$1","release":{"tag":"v1","url":"u","files":[]},"folder":"$1","status":"ready","statusDetail":"","plan":{"game_title":"$1","console":"$2","build":{"method":"release","executable":"$1.app"},"game_files":[],"notes":[]}}
JSON
}
game "Harkinian" "Nintendo 64" '{"2026-03-14":4,"2026-03-15":8,"2026-11-02":95,"2026-11-20":40}'
game "Perfect" "Nintendo 64" '{"2026-11-05":30}'
game "Mania" "Sega Genesis" '{"2026-06-01":7}'
game "Spyro" "PlayStation" '{"2026-08-09":200,"2026-11-21":25}'
V=$(node -p 'require("./package.json").version')
cat > $P/settings.json <<JSON
{"lastVersion":"$V","installDir":"$T/lib","transferDir":"$T/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100],"stamps":{"Dreamcast":"2025-02-02"}}
JSON
sed "s|__W__|$W|g" scripts/smoke/milestones.js > $W/script.js
OUT=$(DECOMP_TODAY=2026-11-30 SMOKE_SHOT=$W/screen.png SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
[[ "$(file -b $W/year.png)" == PNG\ image\ data* ]] || { echo "FAIL: no year card PNG"; exit 1; }
echo "year card: $(file -b $W/year.png)"
node -e 'const s=require(process.argv[1]); if(!s.stamps["Nintendo 64"]||!s.stamps.PlayStation||!s.stamps.Dreamcast||s.stamps["Sega Genesis"]) {console.log("FAIL: stamps not kept", s.stamps); process.exit(1)} console.log("stamps kept in settings:", JSON.stringify(s.stamps))' $P/settings.json
echo "screen: $W/screen.png"
