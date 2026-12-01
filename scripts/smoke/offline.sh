#!/bin/zsh
# Play Without Internet smoke (Mac): the real check (a program that tries the internet fails wrapped, works plain),
# then the More switch on a fake game, with Play as a dry run. Hidden window, throwaway folders, nothing is launched.
set -eu
cd "$(dirname "$0")/../.."
node scripts/smoke/offline-net.mjs
W=~/.decomp-buddy-smoke/offline; rm -rf $W; mkdir -p $W/lib $W/xfer $W/p
G="$W/lib/Alpha - N64"; mkdir -p "$G/Alpha.app/Contents/MacOS"; head -c 20000 /dev/urandom > "$G/Alpha.app/Contents/MacOS/x"; chmod +x "$G/Alpha.app/Contents/MacOS/x"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","target":"macos-arm64","repo":"x/alpha","repoUrl":"u","release":{"tag":"v1","url":"u","files":[]},"folder":"Alpha - N64","status":"ready","statusDetail":"","plan":{"game_title":"Alpha","console":"Nintendo 64","build":{"method":"release","executable":"Alpha.app"},"game_files":[],"notes":[]}}
JSON
cat > $W/p/settings.json <<JSON
{"installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"lastVersion":"0.31.0","nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
OUT=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh scripts/smoke/offline.js $W/p 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
print -r -- "$R" | grep -q '"ok": *true'
