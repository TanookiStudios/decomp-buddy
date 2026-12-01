#!/bin/zsh
# Scan My Game Files smoke: a made-up three-game catalog with published steps, and a folder of dummy game files that
# matches one game fully and half of a two-disc game. Run 1 (fresh profile): the first-run offer -> pick the folder in
# the app's own file browser -> scan -> "1 game right now" -> Ready With Your Files + Almost Ready -> Set Up fills the
# file in. Then disc 2 is added to the folder and run 2 starts the app again: the quiet rescan at start moves the
# two-disc game to Ready by itself. Hidden window, throwaway profile, nothing downloaded or launched.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/romscan; rm -rf $W; mkdir -p $W/p $W/lib $W/xfer $W/data "$W/My Games/N64" "$W/My Games/PS1"
NOW=2026-11-20T00:00:00.000Z; SHA=$(printf 'smoke' | shasum -a 256 | cut -c1-64)
head -c 4096 /dev/urandom > "$W/My Games/N64/mk64.us.z64"; head -c 4096 /dev/urandom > "$W/My Games/PS1/twodisc-1.cue"; echo notes > "$W/My Games/readme.txt"
game() { print -r -- "{\"id\":\"github:smoke/$1\",\"owner\":\"smoke\",\"repo\":\"$1\",\"repoHost\":\"github\",\"repoUrl\":\"https://github.com/smoke/$1\",\"slug\":\"$1\",\"title\":\"$2\",\"project\":\"$1\",\"console\":\"$3\",\"platforms\":[\"Windows\",\"macOS\",\"Linux\"],\"version\":\"v1\",\"status\":\"latest\",\"updatedAt\":\"$NOW\",\"sources\":[\"finds\"],\"facts\":{\"completeness\":\"playable\"}}"; }
cat > $W/data/app-catalog.json <<JSON
{"schema":1,"generatedAt":"$NOW","sources":{},"games":[$(game mk64 "Mario Kart 64" "Nintendo 64"),$(game twodisc "Two Disc Game" "PlayStation"),$(game nofile "Not Yours" "Nintendo 64")]}
JSON
file() { print -r -- "{\"label\":\"$1\",\"kind\":\"game\",\"expected_filename\":\"$2\",\"accepted_formats\":[\".${2##*.}\"]}"; }
plan() { # repo title console files...
  local g="{\"game_title\":\"$2\",\"console\":\"$3\",\"build\":{\"method\":\"release\",\"release_tag\":\"v1\",\"release_asset\":\"$1.zip\",\"executable\":\"$1\",\"scanned\":{\"sha256\":\"$SHA\",\"size\":1000,\"at\":\"$NOW\"}},\"game_files\":[$4],\"notes\":[]}"
  print -r -- "\"github:smoke/$1\":{\"tag\":\"v1\",\"targets\":{\"macos-arm64\":{\"games\":[$g]},\"windows\":{\"games\":[$g]},\"linux\":{\"games\":[$g]}}}"
}
print -r -- "{\"plans\":{$(plan mk64 "Mario Kart 64" "Nintendo 64" "$(file "Mario Kart 64 ROM (US)" mk64.us.z64)"),$(plan twodisc "Two Disc Game" PlayStation "$(file "Disc 1" twodisc-1.cue),$(file "Disc 2" twodisc-2.cue)"),$(plan nofile "Not Yours" "Nintendo 64" "$(file "Its ROM" nofile.z64)")}}" > $W/data/plans.json
print -r -- '{"games":[]}' > $W/data/finds.json
V=$(node -p 'require("./package.json").version')
cat > $W/p/settings.json <<JSON
{"lastVersion":"$V","findsFile":"$W/data/finds.json","installDir":"$W/lib","transferDir":"$W/xfer","sawLegal":true,"sawWhere":true,"countSetups":false,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
run() { # script -> prints the RESULT block; exit status = ok
  sed "s|__GAMES__|$W/My Games|g" scripts/smoke/$1 > $W/script.js
  local OUT R; OUT=$(DECOMP_NETLOG=$W/net.log SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/script.js $W/p 2>&1 || true)
  R=$(print -r -- "$OUT" | sed -n '/^RESULT/,$p'); print -r -- "${R:-RESULT-ERROR no result: $(print -r -- "$OUT" | tail -3)}"
  print -r -- "$R" | grep -q '"ok": *true'
}
ok=0
echo "== run 1: first-run offer, pick a folder, scan, shelves, Set Up"; run romscan.js || ok=1
head -c 4096 /dev/urandom > "$W/My Games/PS1/twodisc-2.cue"   # the player adds the missing disc
echo "== run 2: the app starts again and rescans by itself"; run romscan-start.js || ok=1
# Privacy: no address the app asked for names a game file or the folder they're in.
leak=$(grep -ciE 'mk64\.us|twodisc-|My(%20| )Games' $W/net.log 2>/dev/null || true)
echo "network: ${leak:-0} request(s) naming the player's files"; [[ ${leak:-0} -eq 0 ]] || ok=1
exit $ok
