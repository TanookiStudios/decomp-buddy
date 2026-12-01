#!/bin/zsh
# Texture Packs smoke: a fake Ship of Harkinian install, the hand-picked list from a local server, and GameBanana's
# Textures section (needs the internet). Hidden window, throwaway folders; nothing is downloaded.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/texturepacks; rm -rf $W; mkdir -p $W/lib $W/xfer $W/p $W/www
G="$W/lib/Ship - N64"; mkdir -p "$G/Ship.app/Contents/MacOS"; head -c 20000 /dev/urandom > "$G/Ship.app/Contents/MacOS/x"; chmod +x "$G/Ship.app/Contents/MacOS/x"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","target":"macos-arm64","repo":"HarbourMasters/Shipwright","repoUrl":"https://github.com/HarbourMasters/Shipwright","release":{"tag":"v1","url":"u","files":[]},"folder":"Ship - N64","status":"ready","statusDetail":"","plan":{"game_title":"Ship","console":"Nintendo 64","build":{"method":"release","executable":"Ship.app"},"game_files":[],"notes":[],"mods":{"supported":true,"method":"folder","folder":"mods"}}}
JSON
cat > $W/www/texturepacks.json <<JSON
{"harbourmasters/shipwright":[{"name":"HD Pack","page":"https://example.org/hd","url":"https://example.org/hd.o2r","by":"Someone"},{"name":"Page Only","page":"https://example.org/p"},{"name":"Not https","page":"http://example.org/x"}]}
JSON
cat > $W/p/settings.json <<JSON
{"installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"lastVersion":"0.34.5","phoneAdShown":true,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
PORT=$((20000 + RANDOM % 20000))
python3 -m http.server $PORT --bind 127.0.0.1 --directory $W/www >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1
OUT=$(DECOMP_TEXTUREPACKS_URL=http://127.0.0.1:$PORT/texturepacks.json SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh scripts/smoke/texturepacks.js $W/p 2>&1 || true)
R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p' | tr -d '\n'); print -r -- "${R:-RESULT-ERROR no result}"
print -r -- "$R" | grep -q '"ok": *true'
