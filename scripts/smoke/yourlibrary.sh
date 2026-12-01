#!/bin/zsh
# Wave 1 Library smoke: three fake games with play time, then the hidden app checks hours on cards and the game
# page, the Favorites heart, Show As Shelf and Sort. Throwaway profile and library; nothing is launched.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/yourlibrary; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; mkdir -p "$T/lib" "$T/xfer" $P
Y=$(date -v-1d +%Y-%m-%dT20:00:00.000Z)
game() { # name minutes lastPlayed tags
  local G="$T/lib/$1 - N64"; mkdir -p "$G/$1.app/Contents/MacOS"; head -c 20000 /dev/urandom > "$G/$1.app/Contents/MacOS/x"; chmod +x "$G/$1.app/Contents/MacOS/x"
  cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","lastPlayed":$3,"playMinutes":$2,"playByDay":{"2026-11-01":$2},"tags":$4,"target":"macos-arm64","repo":"x/$1","repoUrl":"https://github.com/x/$1","release":{"tag":"v1","url":"u","files":[]},"folder":"$1 - N64","status":"ready","statusDetail":"","plan":{"game_title":"$1","console":"Nintendo 64","build":{"method":"release","executable":"$1.app"},"game_files":[],"notes":[]}}
JSON
}
game Zelda 725 "\"$Y\"" '["Couch"]'
game Bravo 30 '"2026-11-02T10:00:00.000Z"' '[]'
game Charlie 2000 '"2026-10-01T10:00:00.000Z"' '[]'
game Delta 0 null '[]'
V=$(node -p 'require("./package.json").version') # this version: no What's New window taking the focus
cat > $P/settings.json <<JSON
{"lastVersion":"$V","installDir":"$T/lib","transferDir":"$T/xfer","sawLegal":true,"sawWhere":true,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
sed "s|__T__|$T|g" scripts/smoke/yourlibrary.js > $W/script.js
SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $P
