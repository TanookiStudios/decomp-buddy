#!/bin/zsh
# Keyboard and screen reader smoke: two fake games in a throwaway profile, then the hidden app checks every
# screen and panel (names, Tab reach, focus traps, Escape, alt text). Nothing is launched.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/a11y; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; mkdir -p "$T/lib" "$T/xfer" $P
for n in Alpha Bravo; do
  G="$T/lib/$n - N64"; mkdir -p "$G/$n.app/Contents/MacOS"; head -c 20000 /dev/urandom > "$G/$n.app/Contents/MacOS/x"; chmod +x "$G/$n.app/Contents/MacOS/x"
  cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","lastPlayed":"2026-11-2${#n}T00:00:00.000Z","playMinutes":40,"playByDay":{"2026-11-20":40},"target":"macos-arm64","repo":"x/$n","repoUrl":"https://github.com/x/$n","release":{"tag":"v1","url":"u","files":[]},"folder":"$n - N64","status":"ready","statusDetail":"","plan":{"game_title":"$n","console":"Nintendo 64","build":{"method":"source","executable":"$n.app","build_steps":["make"]},"mods":{"supported":true},"game_files":[],"notes":[]}}
JSON
done
V=$(node -p 'require("./package.json").version') # this version: no What's New window taking the focus
cat > $P/settings.json <<JSON
{"lastVersion":"$V","installDir":"$T/lib","transferDir":"$T/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
cp scripts/smoke/a11y.js $W/script.js
OUT=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-180000} scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT"
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
