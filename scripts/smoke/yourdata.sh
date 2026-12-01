#!/bin/zsh
# Wave 1 Settings smoke: Library Folders (free space, default, a bad folder refused, Where Should This Go?), Free Up
# Space, Collect Crash Report, and Back Up Everything -> wipe -> Restore From Backup. Two hidden runs on one throwaway
# profile; a throwaway Trash folder. Nothing is launched and nothing touches the real Trash, Downloads or saves.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/yourdata; rm -rf $W; mkdir -p $W
T=$W/fx; P=$W/profile; mkdir -p "$T/lib" "$T/lib2" "$T/xfer" "$T/site" $P/cache/Cache_Data $P/cache/detail
game() { # name
  local G="$T/lib/$1 - N64"; mkdir -p "$G/$1.app/Contents/MacOS" "$G/saves/deep" "$G/Saves Backup" "$G/Versions/v0"
  head -c 20000 /dev/urandom > "$G/$1.app/Contents/MacOS/x"; chmod +x "$G/$1.app/Contents/MacOS/x"
  head -c 3000 /dev/urandom > "$G/saves/slot1.sav"; echo "deep $1" > "$G/saves/deep/slot2.sav"
  for d in 01 02 03 04 05; do echo zip > "$G/Saves Backup/2026-10-${d}T00-00-00 sync.zip"; done
  head -c 50000 /dev/urandom > "$G/Versions/v0/old.bin"; echo '{"tag":"v0","files":["old.bin"],"keptAt":"2026-10-01T00:00:00Z"}' > "$G/Versions/v0/.version.json"
  echo "Decomp Buddy started /Users/someone/Games/$1.app\nSegmentation fault" > "$G/decomp-buddy-launch.log"; echo "older try" > "$G/decomp-buddy-launch.1.log"
  cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-09-01T00:00:00.000Z","lastPlayed":"2026-11-20T00:00:00.000Z","playMinutes":90,"tags":["Couch"],"learnedSaves":[{"platform":"any","path":"./saves"}],"target":"macos-arm64","repo":"x/$1","repoUrl":"https://github.com/x/$1","release":{"tag":"v1","url":"u","files":[]},"folder":"$1 - N64","status":"ready","statusDetail":"","plan":{"game_title":"$1","console":"Nintendo 64","build":{"method":"release","executable":"$1.app"},"game_files":[],"notes":[]}}
JSON
}
game Zelda; game Bravo
echo '{"games":[]}' > $T/site/finds.json; echo '{"plans":{}}' > $T/site/plans.json
echo old > $P/decomp-buddy.1.log; echo live > $P/cache/Cache_Data/index; echo '{}' > $P/cache/detail/x.json
V=$(node -p 'require("./package.json").version')
cat > $P/settings.json <<JSON
{"lastVersion":"$V","installDir":"$T/lib","transferDir":"$T/xfer","libraryFolders":["$T/lib2"],"findsFile":"$T/site/finds.json","wishlist":{"w1":{"sawVersion":"v1"}},"sawLegal":true,"sawWhere":true,"nudgedAt":[3,7,10,20,30,40,50,60,70,80,90,100]}
JSON
export DECOMP_TRASH_DIR=$W/trash DECOMP_BACKUP_TO=$W/backup.zip DECOMP_RESTORE_FROM=$W/backup.zip
SAVES_BEFORE=$(cd "$T/lib/Zelda - N64/saves" && find . -type f | sort | xargs shasum)
BRAVO_BEFORE=$(cd "$T/lib/Bravo - N64/saves" && find . -type f | sort | xargs shasum)
sed "s|__T__|$T|g; s|__PHASE__|1|" scripts/smoke/yourdata.js > $W/one.js
R1=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/one.js $P 2>&1 | grep '^RESULT' -A200 || true); echo "$R1"
# Between the runs: this "computer" loses Zelda's saves, tags and play time, and Bravo isn't set up any more.
rm -rf "$T/lib/Zelda - N64/saves" "$T/lib/Bravo - N64"
node -e 'const f=process.argv[1],m=JSON.parse(require("fs").readFileSync(f));delete m.tags;delete m.playMinutes;require("fs").writeFileSync(f,JSON.stringify(m))' "$T/lib/Zelda - N64/decomp-buddy.json"
node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f));delete s.wishlist;require("fs").writeFileSync(f,JSON.stringify(s))' $P/settings.json
sed "s|__T__|$T|g; s|__PHASE__|2|" scripts/smoke/yourdata.js > $W/two.js
R2=$(SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-120000} scripts/smoke.sh $W/two.js $P 2>&1 | grep '^RESULT' -A200 || true); echo "$R2"
SAVES_AFTER=$(cd "$T/lib/Zelda - N64/saves" 2>/dev/null && find . -type f | sort | xargs shasum || echo none)
fail=0; check() { if eval "$2"; then echo "PASS $1"; else echo "FAIL $1"; fail=1; fi; }
check "run 1 ok" '[[ "$R1" == *"\"ok\": true"* ]]'
check "run 2 ok" '[[ "$R2" == *"\"ok\": true"* ]]'
check "restored saves are byte for byte the same" '[[ "$SAVES_BEFORE" == "$SAVES_AFTER" ]]'
check "Bravo's saves wait in pending-saves" '[[ -f "$(ls -d $P/pending-saves/*bravo*)/saves.zip" ]]'
check "Bravo's pending saves are the same saves" '[[ "$(mkdir -p $W/b && cd $W/b && unzip -qo "$(ls -d $P/pending-saves/*bravo*)/saves.zip" && cd 0/saves && find . -type f | sort | xargs shasum)" == "$BRAVO_BEFORE" ]]'
check "Chromium's own cache never moved" '[[ -f $P/cache/Cache_Data/index ]]'
check "live launch log never moved" '[[ -f "$T/lib/Zelda - N64/decomp-buddy-launch.log" && -f "$T/lib/Zelda - N64/decomp-buddy.json" ]]'
check "ticked items went to the throwaway Trash" '[[ $(ls $W/trash | grep -c "Versions\|v0\|detail") -ge 1 && ! -d "$T/lib/Zelda - N64/Versions/v0" ]]'
check "unticked item stayed" '[[ -f $P/decomp-buddy.1.log ]]'
check "crash report zip, scrubbed" '[[ -n "$(ls $P/crash-reports/*.zip)" ]] && ! unzip -p "$(ls $P/crash-reports/*.zip | head -1)" | grep -q "/Users/someone"'
[[ $fail == 0 ]] && echo "SMOKE OK" || { echo "SMOKE FAILED"; exit 1; }
